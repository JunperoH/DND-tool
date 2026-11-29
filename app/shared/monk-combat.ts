import {grantMovementDash} from './movement-budget.js';
import {attackNatural} from './attack-d20.js';
import { foeSlayerChoiceSchema } from './foe-slayer-state.js';
import { favoredFoeChoiceSchema } from './favored-foe-state.js';
import { saveRerollShape, rerollOwnSave } from './saving-throws.js';
import { armorSpellIssue } from './armor-rules.js';
import { bindFormWeaponAttack } from './druid-weapon.js';
import { clericDamageChoiceSchema } from './cleric-domain-state.js';
import { bardWeaponContextSchema } from './bard-weapons.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { weaponOptionsSchema, type CombatState, type RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatProficiency, hasCombatFeature, isRaging } from './combat-character.js';
import { applyStunningStrike } from './stunning-strike.js';
export { kiSaveDC } from './stunning-strike.js';
import { isMonkWeapon, martialArtsAvailable, unarmedStrike, UNARMED_STRIKE } from './martial-arts.js';
import { resolveWeaponRoll } from './weapon-combat.js';
import type { EquipmentData } from '../src/engine/types.js';
import { attackContextSchema } from './effect-state.js';

export const monkSelectionSchemas = [
  z.object({ ability: z.literal('martial-arts'), afterAttack: z.literal(true) }),
  z.object({ ability: z.literal('flurry-of-blows'), afterAttack: z.literal(true) }),
  z.object({ ability: z.literal('patient-defense') }),
  z.object({ ability: z.literal('step-of-the-wind'), maneuver: z.enum(['dash', 'disengage']) }),
  z.object({ ability: z.literal('stunning-strike'), weaponId: z.string().min(1).max(160), hit: z.literal(true), meleeAttack: z.literal(true),
    target: z.string().trim().min(1).max(100), save: z.enum(['pending', 'passed', 'failed']) }),
  z.object({ ability: z.literal('diamond-soul'), ...saveRerollShape, save: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha', 'death']), failedSave: z.literal(true), roll: z.number().int().min(1).max(20).optional() }),
  z.object({ ability: z.literal('empty-body'), mode: z.enum(['invisible', 'astral']), castingTimeCompleted: z.boolean().default(false) }),
  z.object({ ability: z.literal('perfect-self'), initiativeRolled: z.literal(true) }),
  z.object({ ability: z.literal('monk-stun-save'), effectId: z.string().uuid(), save: z.enum(['roll', 'passed', 'failed']),
    mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'), bonus: z.number().int().min(-100).max(100).default(0) }),
  z.object({ ability: z.literal('monk-strike'), foeSlayer: foeSlayerChoiceSchema.optional(), favoredFoe: favoredFoeChoiceSchema.optional(), cleric: clericDamageChoiceSchema, sequenceId: z.string().uuid(), index: z.number().int().min(0).max(1), kind: z.enum(['attack', 'damage', 'miss']),
    divineStrikeCreature: z.boolean().default(false),
    context: attackContextSchema, bard: bardWeaponContextSchema,
    options: weaponOptionsSchema, hit: z.boolean().default(false), hostileTarget: z.boolean().default(true), enabledParts: z.array(z.string()).max(24).default([]),
    stunTarget: z.string().trim().min(1).max(100).optional(), stunSave: z.enum(['pending', 'passed', 'failed']).default('pending'),
    manual: z.array(z.number().int().min(-100000).max(100000)).max(24).optional() }),
] as const;
export const monkSelectionSchema = z.discriminatedUnion('ability', monkSelectionSchemas);
export type MonkSelection = z.input<typeof monkSelectionSchema>;
export const monkCombatProfiles = {
  'martial-arts': { classId: 'monk', level: 1, category: 'bonus', name: '武艺', nameEn: 'Martial Arts' },
  'flurry-of-blows': { classId: 'monk', level: 2, category: 'bonus', name: '疾风连击', nameEn: 'Flurry of Blows' },
  'patient-defense': { classId: 'monk', level: 2, category: 'bonus', name: '坚强防御', nameEn: 'Patient Defense' },
  'step-of-the-wind': { classId: 'monk', level: 2, category: 'bonus', name: '飞檐走壁', nameEn: 'Step of the Wind' },
  'stunning-strike': { classId: 'monk', level: 5, category: 'other', name: '震慑拳', nameEn: 'Stunning Strike' },
  'diamond-soul': { classId: 'monk', level: 14, category: 'other', name: '金刚魂', nameEn: 'Diamond Soul' },
  'empty-body': { classId: 'monk', level: 18, category: 'action', name: '空灵体', nameEn: 'Empty Body' },
  'perfect-self': { classId: 'monk', level: 20, category: 'other', name: '超凡入圣', nameEn: 'Perfect Self' },
} as const;
export type MonkAbility = keyof typeof monkCombatProfiles;
export const isMonkAbility = (key: string): key is MonkAbility => Object.hasOwn(monkCombatProfiles, key);
export function isMonkSelection(selection: { ability: string }): selection is MonkSelection {
  return ['monk-strike', 'monk-stun-save'].includes(selection.ability) || Object.hasOwn(monkCombatProfiles, selection.ability);
}

export function resolveMonkCombat(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  input: MonkSelection, requestId: string, die: (sides: number) => number, equipment?: (id: string) => EquipmentData | null) {
  const selection = monkSelectionSchema.parse(input);
  if (selection.ability === 'monk-strike' && selection.options.offhand) throw new CharacterRuntimeError('An unarmed strike is not two-weapon fighting');
  const monk = combat.classState.monk;
  let runtime = current;
  const feature = selection.ability === 'monk-strike' ? monk.sequence?.source ?? 'martial-arts' : selection.ability === 'monk-stun-save' ? 'stunning-strike' : selection.ability;
  const profile = monkCombatProfiles[feature];
  if (!hasCombatFeature(character, 'monk', profile.level, feature)) throw new CharacterRuntimeError('The character does not have this monk ability');
  let name: string = profile.name, nameEn: string = profile.nameEn, summary = '', summaryEn = '';
  const ki = (amount = 1) => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:monk:ki', amount }); };
  const ownTurn = () => { if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Use this ability on your own turn'); };
  const bonus = () => { ownTurn(); if (monk.bonusUsed || (combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.attacks.bonusUsed) throw new CharacterRuntimeError('A monk bonus action was already used this turn'); monk.bonusUsed = true; };
  switch (selection.ability) {
    case 'monk-stun-save': {
      const stun = monk.stuns.find((entry) => entry.id === selection.effectId);
      if (!stun || stun.save !== 'pending') throw new CharacterRuntimeError('This target save is not pending');
      let passed = selection.save === 'passed';
      if (selection.save === 'roll') {
        const {mode, bonus} = selection;
        const dice = Array.from({length: mode === 'normal' ? 1 : 2}, () => die(20));
        if (dice.some(value => !Number.isInteger(value) || value < 1 || value > 20)) throw new CharacterRuntimeError('Invalid d20 result');
        const total = (mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + bonus;
        passed = total >= stun.dc;
        const formula = `${mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1'} ${bonus >= 0 ? '+' : '−'} ${Math.abs(bonus)}`;
        const record: RollRecord = {id: requestId, at: new Date().toISOString(), sourceActionId: 'feature:stunning-strike',
          name: `震慑拳 · ${stun.target}`, nameEn: `Stunning Strike · ${stun.target}`, target: stun.target,
          kind: 'damage', purpose: 'save', formula, mode, total, manual: false, critical: false,
          rows: [{name: '目标体质豁免', nameEn: 'Target Constitution save', damageType: '', dice, bonus, total}]};
        combat.history = [record, ...combat.history].slice(0, 20);
        stun.roll = {id: requestId, dice, mode, bonus, total};
      }
      if (passed) monk.stuns = monk.stuns.filter((entry) => entry.id !== stun.id); else stun.save = 'failed';
      const result = stun.roll ? ` (${stun.roll.total} / DC ${stun.dc})` : '';
      summary = `${stun.target}：体质豁免${passed ? '成功' : '失败'}${result}，${passed ? '解除待结算' : '震慑至你的下一回合结束'}`;
      summaryEn = `${stun.target}: CON save ${passed ? 'passed' : 'failed'}${result}; ${passed ? 'not stunned' : 'stunned until the end of your next turn'}`;
      break;
    }
    case 'martial-arts':
    case 'flurry-of-blows': {
      const attacks = combat.classState.attacks;
      if (attacks.action && selection.ability === 'flurry-of-blows' && (attacks.action.expired || attacks.action.strikes.some((strike) => !strike.damageId))) throw new CharacterRuntimeError('Finish the Attack action before using Flurry of Blows');
      if (attacks.action && selection.ability === 'martial-arts' && !attacks.weaponsUsed.some((id) => id === UNARMED_STRIKE || (equipment?.(id) && isMonkWeapon(equipment(id)!)))) throw new CharacterRuntimeError('Use a monk weapon or unarmed strike during the Attack action first');
      if (selection.ability === 'martial-arts' && !martialArtsAvailable(character, equipment)) throw new CharacterRuntimeError('Martial Arts needs no armor or shield, and only monk weapons');
      bonus();
      const count = selection.ability === 'flurry-of-blows' ? 2 : 1;
      if (count === 2) ki();
      monk.sequence = { id: requestId, source: selection.ability, strikes: Array.from({ length: count }, () => ({ attackId: null, damageId: null, outcome: 'pending' as const })) };
      summary = `附赠动作：${count} 次独立徒手攻击${count === 2 ? '；已消耗 1 气' : ''}，本回合逐击结算`;
      summaryEn = `Bonus action: ${count} separate unarmed strike(s)${count === 2 ? '; spent 1 ki' : ''}; resolve each this turn`;
      break;
    }
    case 'monk-strike': {
      ownTurn();
      const sequence = monk.sequence;
      const strike = sequence?.strikes[selection.index];
      if (!sequence || sequence.id !== selection.sequenceId || !strike) throw new CharacterRuntimeError('This attack sequence is unavailable');
      if (strike.damageId || (selection.kind === 'attack' && strike.attackId)) throw new CharacterRuntimeError('This strike was already resolved');
      if (strike.outcome === 'critical' && (selection.kind === 'miss' || selection.kind === 'damage' && !selection.options.critical))
        throw new CharacterRuntimeError('A natural 20 is a critical hit');
      if (selection.kind === 'damage' && strike.outcome === 'miss') throw new CharacterRuntimeError('A natural 1 misses');
      name += ` · 第 ${selection.index + 1} 击`; nameEn += ` · Strike ${selection.index + 1}`;
      if (selection.kind === 'miss') {
        strike.damageId = requestId;
        strike.outcome = 'miss';
        combat.classState.attackedThisTurn = true;
        if (selection.hostileTarget && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
        summary = '未命中；该次攻击已结束'; summaryEn = 'Miss; this strike is finished';
      } else {
        if (selection.kind === 'damage' && !selection.hit) throw new CharacterRuntimeError('Confirm this unarmed strike hit');
        const result = resolveWeaponRoll(character, runtime, combat, unarmedStrike, { ...selection, context: bindFormWeaponAttack(combat, selection.context, strike.attackId), ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: selection.kind }, requestId, die, equipment, undefined, strike.attackId);
        runtime = result.runtime;
        result.record.name = result.record.target ? `${name} · ${result.record.target}`.slice(0, 180) : name; result.record.nameEn = result.record.target ? `${nameEn} · ${result.record.target}`.slice(0, 180) : nameEn;
        if (selection.kind === 'attack') {
          strike.attackId = requestId; strike.markAttack = result.record.markAttack;
          const kept = attackNatural(result.record);
          strike.outcome = kept === 20 ? 'critical' : kept === 1 ? 'miss' : 'pending';
        } else {
          strike.damageId = requestId;
          strike.outcome = selection.options.critical ? 'critical' : 'hit';
        }
        summary = `${selection.kind === 'attack' ? '命中' : '伤害'}：${result.record.total}`;
        summaryEn = `${selection.kind === 'attack' ? 'Attack' : 'Damage'}: ${result.record.total}`;
        if (result.bard.summary) { summary += `；${result.bard.summary}`; summaryEn += `; ${result.bard.summaryEn}`; }
        if (result.stun) { summary += `；${result.stun.summary}`; summaryEn += `; ${result.stun.summaryEn}`; }
      }
      break;
    }
    case 'patient-defense':
      bonus(); ki(); monk.dodge = true;
      summary = '消耗 1 气，以附赠动作闪避至下一回合开始：可见攻击者攻击具有劣势，敏捷豁免具有优势；失能或速度降至 0 时失效';
      summaryEn = 'Spent 1 ki to Dodge until your next turn: visible attackers have disadvantage and DEX saves have advantage; lost if incapacitated or speed becomes 0';
      break;
    case 'step-of-the-wind':
      bonus(); ki(); monk.step = selection.maneuver;
      if(selection.maneuver==='dash')grantMovementDash(combat,requestId);
      summary = `消耗 1 气，以附赠动作${selection.maneuver === 'dash' ? '疾走' : '撤离'}；本回合跳跃距离加倍`;
      summaryEn = `Spent 1 ki to ${selection.maneuver === 'dash' ? 'Dash' : 'Disengage'} as a bonus action; jump distance doubled this turn`;
      break;
    case 'stunning-strike': {
      const weapon = selection.weaponId === UNARMED_STRIKE ? unarmedStrike : equipment?.(selection.weaponId);
      if (!weapon || weapon.category !== 'weapon' || /ranged/i.test(weapon.subcategory ?? '') || (weapon.id !== UNARMED_STRIKE && !character.inventory.some((item) => item.equipment_id === weapon.id && item.quantity > 0))) throw new CharacterRuntimeError('Stunning Strike requires an owned melee weapon or unarmed strike');
      const result = applyStunningStrike(character, runtime, combat, requestId, selection.target, selection.save);
      runtime = result.runtime; summary = result.summary; summaryEn = result.summaryEn;
      break;
    }
    case 'diamond-soul': {
      ki();
      if (selection.save !== 'death') {
        const rerolled = rerollOwnSave(character, combat, selection.save, selection, requestId, die, name, nameEn);
        combat.history = [rerolled, ...combat.history].slice(0, 20);
        summary = `${selection.save.toUpperCase()}豁免重掷 ${rerolled.total}；消耗 1 气，必须采用新结果`;
        summaryEn = `${selection.save.toUpperCase()} save rerolled: ${rerolled.total}; spent 1 ki; use the new result`;
        break;
      }
      if (selection.sourceRollId || selection.dieIndex !== undefined || selection.saveMode !== 'normal' || selection.retainedRoll !== undefined) throw new CharacterRuntimeError('Resolve special death save modifiers at the table');
      const raw = selection.roll ?? die(20);
      if (!Number.isInteger(raw) || raw < 1 || raw > 20) throw new CharacterRuntimeError('Invalid d20 result');
      const modifier = combatProficiency(character);
      const total = raw + modifier;
      const record: RollRecord = { id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check', mode: 'normal', critical: false,
        manual: selection.roll !== undefined, formula: `1d20 ${modifier >= 0 ? '+' : '-'} ${Math.abs(modifier)}`, total,
        rows: [{ name, nameEn, damageType: '', dice: [raw], bonus: modifier, total }] };
      combat.history = [record, ...combat.history].slice(0, 20);
      if (selection.save === 'death') {
        if (current.currentHp !== 0 || current.lifeStatus !== 'dying') throw new CharacterRuntimeError('Death save rerolls require a dying character');
        runtime = applyCharacterRuntimeAction(runtime, { type: 'recordDeathSave', outcome: raw === 20 ? 'criticalSuccess' : raw === 1 ? 'criticalFailure' : total >= 10 ? 'success' : 'failure' });
      }
      summary = `死亡豁免重掷 ${total}；消耗 1 气，必须采用新结果${selection.save === 'death' ? '（原失败不得重复登记）' : ''}`;
      summaryEn = `${selection.save.toUpperCase()} save rerolled: ${total}; spent 1 ki; use the new result${selection.save === 'death' ? ' (do not also record the original failure)' : ''}`;
      break;
    }
    case 'empty-body':
      if (selection.mode === 'invisible') {
        ownTurn(); ki(4); monk.emptyBodyRounds = 10;
        summary = '消耗 4 气，隐形 1 分钟，并对力场以外的所有伤害具有抗性';
        summaryEn = 'Spent 4 ki: invisible for 1 minute, with resistance to all damage except force';
      } else {
        const armorIssue = armorSpellIssue(character); if (armorIssue) throw new CharacterRuntimeError(armorIssue);
        if (isRaging(character, combat) || !selection.castingTimeCompleted) throw new CharacterRuntimeError('Astral Projection requires completing its 1-hour casting time and cannot be cast while raging');
        ki(8);
        summary = '消耗 8 气施放星界投射，无需材料且只能选择自身；在场景中处理投射身体与返回';
        summaryEn = 'Spent 8 ki to cast Astral Projection without material components, self only; handle the astral body and return in the scene';
      }
      break;
    case 'perfect-self': {
      const resource = runtime.featureResources['rule:monk:ki'];
      if (!resource || resource.used !== resource.max) throw new CharacterRuntimeError('Perfect Self restores ki only when initiative is rolled with no ki remaining');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'returnFeatureResource', resourceId: 'rule:monk:ki', amount: 4 });
      summary = '掷先攻时没有剩余气，恢复 4 气'; summaryEn = 'Rolled initiative with no ki remaining; regained 4 ki';
      break;
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
