import {activeHaste,hasteLethargy} from './haste-state.js';
import {longstriderBonus} from './longstrider-state.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, DicePart, RollRecord } from './combat.js';
import { classLevel, hasCombatFeature, parseCombatJson } from './combat-character.js';
import { bardDie } from './bard-combat.js';
import { activeConditions } from './conditions.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';

export const BLADE_FLOURISH = 'swords--blade-flourish--lvl3';
export const PSYCHIC_BLADES = 'whispers--psychic-blades--lvl3';
export const MASTER_FLOURISH = 'swords--master-flourish--lvl14';
export const bardWeaponContextSchema = z.object({
  target: z.string().trim().max(100).default(''), attackAction: z.boolean().default(false),
  slashingTargets: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  move: z.boolean().default(false),
}).default(() => ({ target: '', attackAction: false, slashingTargets: [], move: false }));
export const bardWeaponProfiles = {
  'blade-flourish': { classId: 'bard', level: 3, category: 'other', name: '剑舞', nameEn: 'Blade Flourish' },
  'psychic-blades': { classId: 'bard', level: 3, category: 'other', name: '心灵之刃', nameEn: 'Psychic Blades' },
} as const;
export type BardWeaponAbility = keyof typeof bardWeaponProfiles;
export function psychicDice(character: CharacterRecord) { const level = classLevel(character, 'bard'); return level >= 15 ? 8 : level >= 10 ? 5 : level >= 5 ? 3 : 2; }
export function bardCombatStats(character: CharacterRecord, combat: CombatState) {
  const snapshot = character.derived?.snapshot ?? parseCombatJson<{ armorClass?: number; speed?: number }>(character.computed_snapshot_json, {});
  const overrides = parseCombatJson<{ armorClass?: number; speed?: number }>(character.custom_overrides_json, {});
  const baseAc = overrides.armorClass ?? snapshot.armorClass;
  const baseSpeed = overrides.speed ?? snapshot.speed;
  const conditions = activeConditions(character, combat);
  const stopped = hasteLethargy(combat) || (['grappled', 'restrained', 'paralyzed', 'petrified', 'stunned', 'unconscious'] as const).some((key) => conditions.has(key));
  return { armorClass: typeof baseAc !== 'number' ? null : baseAc + (activeHaste(combat)?2:0) + combat.classState.bard.flourishAc + ((combat.classState.sorcerer.surge?.shield?.seconds??0)>0?2:0),
    speed: stopped ? 0 : typeof baseSpeed !== 'number' ? null : (activeHaste(combat)?2:1)*Math.max(0, baseSpeed + longstriderBonus(combat) + (combat.classState.bard.flourishSpeed ? 10 : 0) + combat.classState.bard.creation.dance.filter((entry) => entry.self).reduce((sum, entry) => sum + entry.delta, 0)) };
}
type Options = { psychic?: boolean; flourish?: { kind: 'defensive' | 'slashing' | 'mobile'; master: boolean }; critical: boolean };
export function bardWeaponParts(character: CharacterRecord, options: Options, damageType: DicePart['damageType'], unarmed: boolean, missile: boolean): DicePart[] {
  const result: DicePart[] = [];
  const part = (id: string, name: string, nameEn: string, count: number, die: number, type: DicePart['damageType'], critical: boolean): DicePart =>
    ({ id, name, nameEn, count, die, damageType: type, critical, bonus: 0, ability: 'none', optional: false, enabled: true, condition: '' });
  if (options.psychic) {
    if (!hasCombatFeature(character, 'bard', 3, PSYCHIC_BLADES)) throw new CharacterRuntimeError('Psychic Blades requires its class feature');
    result.push(part('class:psychic-blades', '心灵之刃', 'Psychic Blades', psychicDice(character), 6, 'psychic', true));
  }
  if (options.flourish) {
    if (!hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH) || unarmed || missile) throw new CharacterRuntimeError('Blade Flourish requires its feature and a weapon in the Attack action');
    if (options.flourish.master && !hasCombatFeature(character, 'bard', 14, MASTER_FLOURISH)) throw new CharacterRuntimeError('Master’s Flourish requires bard level 14 and its feature');
    const sides = options.flourish.master ? 6 : bardDie(character);
    result.push(part('class:flourish', '剑舞（同时决定效果）', 'Flourish (also sets effect)', 1, sides, damageType, false));
    // A critical adds damage against the hit target, not AC, movement or
    // damage to a nearby creature that was not critically hit.
    if (options.critical) result.push(part('class:flourish-critical', '剑舞暴击附伤（仅主目标）', 'Flourish critical (primary target only)', 1, sides, damageType, false));
  }
  return result;
}
export function resolveBardWeaponEffects(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  input: { kind: 'attack' | 'damage'; options: Options; bard: z.infer<typeof bardWeaponContextSchema>; hit: boolean },
  parts: DicePart[], rows: RollRecord['rows'], requestId: string) {
  let runtime = current; let summary = ''; let summaryEn = '';
  const { options, bard } = input; const state = combat.classState.bard;
  if (bard.attackAction && hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH)) {
    if (!combat.classState.ownTurn) throw new CharacterRuntimeError('The Swords Attack action must be on your own turn');
    state.flourishSpeed = true;
  }
  if (input.kind !== 'damage' || (!options.flourish && !options.psychic)) return { runtime, summary, summaryEn };
  if (!combat.classState.ownTurn || !input.hit || !bard.target) throw new CharacterRuntimeError('Confirm a creature hit on your own turn and name the target');
  const spend = () => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:bard:bardic-inspiration' }); };
  if (options.psychic) {
    if (state.psychicUsed) throw new CharacterRuntimeError('Psychic Blades was already used this round');
    spend(); state.psychicUsed = true;
    summary = `${bard.target}：心灵之刃，消耗 1 次激励；本轮已使用`;
    summaryEn = `${bard.target}: Psychic Blades; spent 1 inspiration use, used this round`;
  }
  if (options.flourish) {
    if (!bard.attackAction) throw new CharacterRuntimeError('Blade Flourish must hit as part of the Attack action');
    if (combat.classState.usedThisTurn.includes('blade-flourish')) throw new CharacterRuntimeError('Blade Flourish was already used this turn');
    const index = parts.findIndex((part) => part.id === 'class:flourish');
    const rolled = rows[index]?.total; const sides = parts[index]?.die;
    if (!Number.isInteger(rolled) || rolled < 1 || rolled > sides) throw new CharacterRuntimeError('Enter the raw Flourish die separately from critical damage');
    const critIndex = parts.findIndex((part) => part.id === 'class:flourish-critical');
    if (critIndex >= 0 && (rows[critIndex].total < 1 || rows[critIndex].total > sides)) throw new CharacterRuntimeError('Invalid critical Flourish die');
    const kind = options.flourish.kind;
    const targets = bard.slashingTargets;
    if (kind !== 'slashing' && targets.length) throw new CharacterRuntimeError('Only Slashing Flourish affects nearby creatures');
    const keys = targets.map((target) => target.toLocaleLowerCase());
    if (new Set(keys).size !== keys.length || keys.includes(bard.target.toLocaleLowerCase())) throw new CharacterRuntimeError('Choose distinct nearby targets, excluding the primary target');
    if (bard.move && kind !== 'mobile') throw new CharacterRuntimeError('Only Mobile Flourish grants this reaction movement');
    if (bard.move && (combat.classState.reactionUsed || bardCombatStats(character, combat).speed === 0)) throw new CharacterRuntimeError('Mobile Flourish movement requires a reaction and movement available');
    if (!options.flourish.master) spend();
    combat.classState.usedThisTurn.push('blade-flourish');
    if (kind === 'defensive') state.flourishAc = rolled;
    if (bard.move) combat.classState.reactionUsed = true;
    state.lastFlourish = { id: requestId, kind, target: bard.target, roll: rolled, nearby: targets, moved: bard.move };
    const detail = kind === 'defensive' ? `AC +${rolled}，至自己下回合开始` : kind === 'mobile' ? `可推离最多 ${5 + rolled} 尺${bard.move ? '；已消耗反应移动' : ''}` : `其余 ${targets.length} 个可见且在自身 5 尺内的目标各受 ${rolled} 伤害`;
    const detailEn = kind === 'defensive' ? `AC +${rolled} until your next turn starts` : kind === 'mobile' ? `may push up to ${5 + rolled} ft${bard.move ? '; reaction spent to move' : ''}` : `${targets.length} other visible targets within 5 ft of you each take ${rolled} damage`;
    summary += `${summary ? '；' : ''}${bard.target}：剑舞，${options.flourish.master ? '大师 d6，不消耗激励' : '消耗 1 次激励'}；${detail}`;
    summaryEn += `${summaryEn ? '; ' : ''}${bard.target}: Flourish, ${options.flourish.master ? 'Master’s d6, no inspiration cost' : 'spent 1 inspiration use'}; ${detailEn}`;
  }
  return { runtime, summary, summaryEn };
}
