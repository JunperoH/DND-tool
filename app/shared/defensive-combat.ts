import {attackNatural} from './attack-d20.js';
import { bindFormWeaponAttack } from './druid-weapon.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { damageInputShape, resolveIncomingDamage } from './incoming-damage.js';
import { hasCombatFeature, parseCombatJson } from './combat-character.js';
import { resolveWeaponRoll, weaponRollSelectionSchema, type CombatWeapon } from './weapon-combat.js';
import type { EquipmentData } from '../src/engine/types.js';

export const defenseProfiles = {
  'deflect-missiles': { classId: 'monk', level: 3, category: 'reaction', name: '拨挡飞弹', nameEn: 'Deflect Missiles' },
  'slow-fall': { classId: 'monk', level: 4, category: 'reaction', name: '轻身坠', nameEn: 'Slow Fall' },
  'monk-evasion': { classId: 'monk', level: 7, category: 'other', name: '反射闪避', nameEn: 'Evasion' },
  'rogue-evasion': { classId: 'rogue', level: 7, category: 'other', name: '反射闪避', nameEn: 'Evasion' },
  'superior-hunters-defense-evasion': { classId: 'ranger', level: 15, category: 'other', name: '反射闪避', nameEn: 'Evasion' },
} as const;
export type DefenseAbility = keyof typeof defenseProfiles;
export const isDefenseAbility = (ability: string): ability is DefenseAbility => Object.hasOwn(defenseProfiles, ability);
const evasionShape = { ...damageInputShape, dexteritySaveForHalf: z.literal(true), save: z.enum(['passed', 'failed']) };
export const defenseSelectionSchemas = [
  z.object({ ability: z.literal('deflect-missiles'), ...damageInputShape, rangedWeaponHit: z.literal(true),
    roll: z.number().int().min(1).max(10).optional(), catchMissile: z.boolean().default(false) }),
  z.object({ ability: z.literal('slow-fall'), ...damageInputShape, falling: z.literal(true) }),
  z.object({ ability: z.literal('monk-evasion'), ...evasionShape }),
  z.object({ ability: z.literal('rogue-evasion'), ...evasionShape }),
  z.object({ ability: z.literal('superior-hunters-defense-evasion'), ...evasionShape }),
  weaponRollSelectionSchema.omit({ ability: true, kind: true, presetId: true, weaponId: true }).extend({
    ability: z.literal('return-missile'), missileId: z.string().uuid(), weaponId: z.string().max(160).optional(),
    distanceFeet: z.number().min(0).max(60).optional(),
    kind: z.enum(['attack', 'damage', 'miss', 'keep']),
  }),
] as const;
const selectionSchema = z.discriminatedUnion('ability', defenseSelectionSchemas);
export type DefenseSelection = z.input<typeof selectionSchema>;
export const isDefenseSelection = (selection: { ability: string }): selection is DefenseSelection => isDefenseAbility(selection.ability) || selection.ability === 'return-missile';

/** The firing weapon supplies an ammunition projectile's base damage. Never
 * return the bow/crossbow itself or require ownership of the attacker's weapon. */
export function returnedMissileWeapon(weapon: CombatWeapon): CombatWeapon {
  const properties = parseCombatJson<string[]>(weapon.properties_json, []);
  if (weapon.category !== 'weapon' || !weapon.damage_dice || (!properties.includes('thrown') && !properties.includes('ammunition'))) throw new CharacterRuntimeError('Choose the thrown weapon or ammunition source of the caught missile');
  return properties.includes('ammunition') ? { ...weapon, name_zh: `${weapon.name_zh || weapon.name_en}弹药`, name_en: `${weapon.name_en} ammunition`, properties_json: '[]' } : weapon;
}
export function resolveDefenseCombat(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  input: DefenseSelection, requestId: string, die: (sides: number) => number, equipment?: (id: string) => EquipmentData | null) {
  const selection = selectionSchema.parse(input);
  if (selection.ability !== 'return-missile') {
    return resolveIncomingDamage(character, current, combat, { ...selection, ability: 'receive-damage',
      ...(selection.ability === 'deflect-missiles' ? { mitigation: { kind: 'deflect-missiles' as const, rangedWeaponHit: true as const, roll: selection.roll, catchMissile: selection.catchMissile } }
        : selection.ability === 'slow-fall' ? { mitigation: { kind: 'slow-fall' as const, falling: true as const } }
          : { evasion: selection.save, dexteritySaveForHalf: selection.dexteritySaveForHalf }),
    }, requestId, die, equipment);
  }
  if (!hasCombatFeature(character, 'monk', 3, 'deflect-missiles')) throw new CharacterRuntimeError('Deflect Missiles is unavailable');
  const missile = combat.classState.monk.missile;
  if (!missile || missile.id !== selection.missileId) throw new CharacterRuntimeError('This caught missile is no longer available during the reaction');
  const name = '反射飞弹', nameEn = 'Return Missile';
  if (selection.kind === 'keep') {
    combat.classState.monk.missile = null;
    return { runtime: current, name, nameEn, summary: '结束本次反应，未追加气消耗', summaryEn: 'Finished this reaction; no additional ki spent' };
  }
  if (missile.damageId || (selection.kind === 'attack' && missile.attackId)) throw new CharacterRuntimeError('This returned attack was already resolved');
  const weapon = equipment?.(selection.weaponId ?? '');
  if (!weapon || (missile.weaponId && missile.weaponId !== weapon.id)) throw new CharacterRuntimeError('Choose the original caught missile');
  const returned = returnedMissileWeapon(weapon);
  if (selection.options.delivery === 'melee') throw new CharacterRuntimeError('Return the missile with a ranged attack');
  if (selection.kind === 'damage' && !selection.hit) throw new CharacterRuntimeError('Confirm this returned missile hit');
  if (missile.attackId && ((missile.outcome === 'miss' && selection.kind === 'damage') ||
    (missile.outcome === 'critical' && (selection.kind === 'miss' || !selection.options.critical)))) {
    throw new CharacterRuntimeError('A returned natural 1 misses and a natural 20 is critical');
  }
  let runtime = missile.weaponId ? current : applyCharacterRuntimeAction(current, { type: 'useFeatureResource', resourceId: 'rule:monk:ki', amount: 1 });
  const spent = !missile.weaponId;
  missile.weaponId = weapon.id;
  let summary: string, summaryEn: string;
  if (selection.kind === 'miss') {
    missile.damageId = requestId; missile.outcome = 'miss';
    if (combat.classState.ownTurn) combat.classState.attackedThisTurn = true;
    if (selection.hostileTarget && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
    summary = '反射未命中'; summaryEn = 'Returned missile missed';
  } else {
    const result = resolveWeaponRoll(character, runtime, combat, returned, { ...selection, context: bindFormWeaponAttack(combat, selection.context, missile.attackId), ability: 'weapon-roll', weaponId: weapon.id,
      kind: selection.kind, options: { ...selection.options, delivery: 'ranged' },
    }, requestId, die, equipment, selection.kind === 'attack' && (selection.distanceFeet ?? 0) > 20 ?
      'long-range-deflected-missile' : 'deflected-missile', missile.attackId);
    result.record.weaponSequence = {id: missile.id, source: 'missile', index: 0};
    if (selection.kind === 'damage' && missile.attackId) result.record.weaponDamageOf = missile.attackId;
    runtime = result.runtime;
    if (selection.kind === 'attack') {
      missile.attackId = requestId; missile.markAttack = result.record.markAttack;
      const kept = attackNatural(result.record);
      missile.outcome = kept === 20 ? 'critical' : kept === 1 ? 'miss' : 'pending';
    } else { missile.damageId = requestId; missile.outcome = selection.options.critical ? 'critical' : 'hit'; }
    summary = `${selection.kind === 'attack' ? '反射命中检定' : '反射伤害'} ${result.record.total}`;
    summaryEn = `Returned missile ${selection.kind === 'attack' ? 'attack' : 'damage'}: ${result.record.total}`;
    if (result.bard.summary) { summary += `；${result.bard.summary}`; summaryEn += `; ${result.bard.summaryEn}`; }
  }
  return { runtime, name, nameEn, summary: `${summary}；${spent ? '消耗 1 气；' : ''}射程 20／60 尺`,
    summaryEn: `${summaryEn}; ${spent ? 'spent 1 ki; ' : ''}range 20/60 ft` };
}
