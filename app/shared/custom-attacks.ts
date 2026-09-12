import {endSurgeInvisibility} from './wild-surge-state.js';
import {tranceMinimum} from './trance-order-state.js';
import {consumeTides} from './tides-chaos.js';
import { applyGraveDamage, spendDestructiveWrath, thunderOrLightning } from './cleric-domain-effects.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import type { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, DicePreset, RollRecord, DicePart } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { combatAbilityModifier, combatProficiency } from './combat-character.js';
import { activeConditions, attackConditionMode, cannotAct } from './conditions.js';
import { isSurprised } from './initiative.js';
import { captureMarkAttack, markAttackParts } from './mark-attack.js';
import { claimGlimmerAttack, settleGlimmerDamage, requireGlimmerDamageConfirmed, declineGlimmerBonus, confirmGlimmerBonusApplied } from './infiltrator-glimmer.js';
import { GLIMMER_PART } from './infiltrator-glimmer-state.js';
import { defensiveFieldBonusUsed } from './defensive-field.js';
import { customAttackRecordSchema, customAttackPartSchema, customAttackSelections, type CustomAttackRecord } from './custom-attack-state.js';

export const customAttacks = (combat: CombatState) => combat.classState.customAttacks ?? [];
export const pendingCustomAttack = (combat: CombatState, presetId: string) => customAttacks(combat).find(r => r.presetId === presetId && !r.damage);
export function customAttackIssue(character: CharacterRecord, combat: CombatState, preset: DicePreset, source = 'normal', noActionRequired = false) {
  if(combat.classState.polymorph)return 'The sheep form has no effective attacks';
  if (preset.sourceType !== 'custom' || !preset.attack) return 'Choose an attack-enabled custom preset';
  if (cannotAct(character, combat) || isSurprised(combat)) return 'You cannot make this attack';
  if (pendingCustomAttack(combat, preset.id)) return 'Resolve the pending attack from this preset first';
  if (source === 'surge' && preset.category !== 'action') return 'Action Surge only pays an action';
  if (['action', 'bonus'].includes(preset.category) && !combat.classState.ownTurn) return 'Use this action on your own turn';
  if (preset.category === 'action' && (source === 'surge' ? !combat.classState.attacks.surgeAvailable : combat.classState.attacks.normalUsed)) return 'This action is already spent';
  if (preset.category === 'bonus' && defensiveFieldBonusUsed(combat)) return 'Your bonus action is already spent';
  if (preset.category === 'reaction' && combat.classState.reactionUsed) return 'Your reaction is already spent';
  if (preset.category === 'other' && !noActionRequired) return 'Confirm the table rule granting this attack without an action';
  return null;
}
export function resetCustomAttackCosts(combat: CombatState, includeReaction: boolean) {
  for (const r of customAttacks(combat)) if (includeReaction || r.category !== 'reaction') r.costActive = false;
}
/** General sheet edits may change a preset, but cannot rewrite its recorded attacks or refund their costs. */
export function preserveCustomAttacks(before: CombatState, edited: CombatState) {
  edited.classState.customAttacks = structuredClone(before.classState.customAttacks);
  for (const r of customAttacks(before)) if (r.costActive) {
    if (r.category === 'reaction') edited.classState.reactionUsed = true;
    if (r.category === 'bonus') edited.classState.attacks.bonusUsed = true;
    if (r.category === 'action' && r.source === 'normal') edited.classState.attacks.normalUsed = true;
    if (r.category === 'action' && r.source === 'surge') edited.classState.attacks.surgeAvailable = false;
  }
  edited.history = edited.history.flatMap(record => {
    const original = before.history.find(r => r.id === record.id);
    if (original?.customAttackId) return [structuredClone(original)];
    record.customAttackId = undefined;
    return [record];
  });
}
export function customDamageParts(combat: CombatState, r: CustomAttackRecord, enabled: string[]): DicePart[] {
  if (new Set(enabled).size !== enabled.length || enabled.some(id => !r.parts.some(p => p.optional && p.id === id))) throw new CharacterRuntimeError('Choose optional groups from the original attack preset');
  const parts = r.parts.filter(p => !p.optional || enabled.includes(p.id));
  // A free-form preset has no verified weapon source. Hex and glimmer apply to any attack;
  // weapon-only riders continue through weapon presets and their rule-backed resolver.
  const riders = markAttackParts(r.markAttack, false, parts[0]?.damageType ?? 'force', combat, r.attackId);
  if (new Set([...parts, ...riders].map(p => p.id)).size !== parts.length + riders.length) throw new CharacterRuntimeError('A preset group duplicates an automatic attack rider');
  return [...parts, ...riders];
}
export function resolveCustomAttack(character: CharacterRecord, combat: CombatState, input: z.input<typeof customAttackSelections[0]>, id: string, die: (sides: number) => number) {
  const choice = customAttackSelections[0].parse(input), preset = combat.presets.find(p => p.id === choice.presetId);
  if (!preset) throw new CharacterRuntimeError('The custom preset is unavailable');
  const issue = customAttackIssue(character, combat, preset, choice.source, choice.noActionRequired);
  if (issue) throw new CharacterRuntimeError(issue);
  requireGlimmerDamageConfirmed(combat);
  if (activeConditions(character, combat).has('charmed') && !choice.targetNotCharmer) throw new CharacterRuntimeError('Confirm the target is not your charmer');
  if (preset.parts.some(p => p.id === GLIMMER_PART || p.id.startsWith('mark:'))) throw new CharacterRuntimeError('Automatic rider group IDs cannot be entered in a custom preset');
  const mode = attackConditionMode(character, combat, choice.mode, false, { ...choice, attribute: preset.attackAbility, attackTarget: choice }).mode;
  const dice = choice.rolls ?? Array.from({ length: mode === 'normal' ? 1 : 2 }, () => die(20));
  if (dice.length !== (mode === 'normal' ? 1 : 2) || dice.some(n => !Number.isInteger(n) || n < 1 || n > 20)) throw new CharacterRuntimeError('Supply the required raw attack dice');
  const minimum=tranceMinimum(character,combat),kept=Math.max(minimum,mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice));
  const attackBonus = preset.attackBonus + (preset.attackAbility === 'none' ? 0 : combatAbilityModifier(character, preset.attackAbility)) + (preset.attackProficiency ? combatProficiency(character) : 0);
  const r = customAttackRecordSchema.parse({ d20Minimum:minimum>1?minimum:undefined, attackId: id, presetId: preset.id, name: preset.name, at: new Date().toISOString(), turn: combat.classState.turn,
    category: preset.category, source: choice.source, costActive: preset.category !== 'other', target: choice.target, creature: choice.creature,
    parts: preset.parts.map(p => customAttackPartSchema.parse({ ...p, bonus: p.bonus + (p.ability === 'none' ? 0 : combatAbilityModifier(character, p.ability)), ability: 'none' })),
    markAttack: captureMarkAttack(character, combat, choice.target, choice.creature), dice, mode, attackBonus, total: kept + attackBonus,
    outcome: kept === 20 ? 'critical' : kept === 1 ? 'miss' : 'pending' });
  const retained = customAttacks(combat).filter(old => old.costActive || !old.damage || !old.damage.applied);
  if (retained.length >= 40) throw new CharacterRuntimeError('Finish pending custom attack results and target receipts first');
  const history: RollRecord = { d20Minimum:r.d20Minimum, id, customAttackId: id, sourceActionId: `preset:${preset.id}`, name: preset.name, nameEn: preset.name, at: r.at, target: r.target,
    kind: 'attack', markAttack: r.markAttack, mode, critical: kept === 20, manual: !!choice.rolls, formula: `${minimum>1?`max(${minimum}, `:''}${mode==='normal'?'1d20':mode==='advantage'?'2d20kh1':'2d20kl1'}${minimum>1?')':''} ${attackBonus >= 0 ? '+' : '-'} ${Math.abs(attackBonus)}`, total: r.total,
    rows: [{ name: '自定义攻击命中', nameEn: 'Custom attack roll', damageType: '', dice, bonus: attackBonus, total: r.total }] };
  claimGlimmerAttack(combat, history);
  if (preset.category === 'action') { if (choice.source === 'surge') combat.classState.attacks.surgeAvailable = false; else combat.classState.attacks.normalUsed = true; }
  if (preset.category === 'bonus') combat.classState.attacks.bonusUsed = true;
  if (preset.category === 'reaction') combat.classState.reactionUsed = true;
  combat.classState.customAttacks = [r, ...retained, ...customAttacks(combat).filter(old => !retained.includes(old))].slice(0, 40);
  consumeTides(character,combat,'attack',id);
      endSurgeInvisibility(combat,'attack');
  combat.history = [history, ...combat.history].slice(0, 20);
  if (combat.classState.ownTurn) combat.classState.attackedThisTurn = true;
  if (choice.hostile && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
  return r;
}
export function resolveCustomAttackResult(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState, input: z.input<typeof customAttackSelections[1]>, id: string, die: (sides: number) => number) {
  const choice = customAttackSelections[1].parse(input), r = customAttacks(combat).find(r => r.attackId === choice.attackId);
  if (!r || r.damage) throw new CharacterRuntimeError('Choose a pending custom attack');
  const natural = Math.max(r.d20Minimum??1,r.mode === 'disadvantage' ? Math.min(...r.dice) : Math.max(...r.dice));
  if (natural === 1 && choice.outcome !== 'miss' || natural === 20 && choice.outcome !== 'critical') throw new CharacterRuntimeError('Keep the natural miss or critical result');
  const critical = choice.outcome === 'critical';
  if (choice.outcome === 'miss' && (choice.cleric.maximize || choice.cleric.graveId)) throw new CharacterRuntimeError('A missed attack cannot use damage effects');
  if (choice.cleric.attackId && choice.cleric.attackId !== r.attackId) throw new CharacterRuntimeError('Keep this attack identity');
  if (choice.cleric.graveId && combat.classState.cleric.domains.graves.find(g => g.id === choice.cleric.graveId)?.target !== r.target) throw new CharacterRuntimeError('Choose the curse on this attack target');
  const parts = choice.outcome === 'miss' ? [] : customDamageParts(combat, r, choice.enabled);
  if (choice.rolls && choice.rolls.length !== parts.length) throw new CharacterRuntimeError('Enter raw dice for each damage group');
  const rows = parts.map((p, i) => {
    const count = p.count * (critical && p.critical && p.damageType !== 'healing' ? 2 : 1), maximized = choice.cleric.maximize && thunderOrLightning(p) && count > 0;
    if (maximized && choice.rolls?.[i].length) throw new CharacterRuntimeError('Maximized groups use automatic maximum dice');
    const dice = maximized ? Array<number>(count).fill(p.die) : choice.rolls?.[i] ?? Array.from({length: count}, () => die(p.die));
    if (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > p.die)) throw new CharacterRuntimeError('The raw dice do not match this damage group');
    return { id: p.id, name: p.name, nameEn: p.nameEn, type: p.damageType, dice, bonus: p.bonus, total: Math.max(0, dice.reduce((a, b) => a + b, p.bonus)) };
  });
  if (choice.cleric.maximize) runtime = spendDestructiveWrath(character, runtime, combat, parts);
  const glimmer = rows.find(p => p.id === GLIMMER_PART);
  if (glimmer) settleGlimmerDamage(combat, r.markAttack, r.attackId, id, glimmer.total, critical);
  if (choice.outcome === 'miss' && r.markAttack.glimmerId) declineGlimmerBonus(combat, r.markAttack.glimmerId, r.attackId, id);
  r.outcome = choice.outcome;
  r.damage = { id, total: rows.filter(p => p.type !== 'healing').reduce((a, p) => a + p.total, 0), healing: rows.filter(p => p.type === 'healing').reduce((a, p) => a + p.total, 0), parts: rows, applied: choice.outcome === 'miss' };
  const history = (healing: boolean): RollRecord => ({ id: healing ? crypto.randomUUID() : id, customAttackId: r.attackId, sourceActionId: `preset:${r.presetId}`, name: r.name, nameEn: r.name, target: r.target, at: new Date().toISOString(),
    kind: 'damage', ...(healing ? { purpose: 'healing' as const } : { markAttack: r.markAttack }), mode: 'normal', critical: critical && !healing, manual: !!choice.rolls,
    formula: rows.filter(p => (p.type === 'healing') === healing).map(p => `${p.dice.length}d${parts.find(part => part.id === p.id)!.die}${p.bonus >= 0 ? '+' : ''}${p.bonus}`).join(' + ') || '0',
    total: healing ? r.damage!.healing : r.damage!.total, rows: rows.filter(p => (p.type === 'healing') === healing).map(p => ({ name: p.name, nameEn: p.nameEn, damageType: p.type, dice: p.dice, bonus: p.bonus, total: p.total })) });
  const damageRecord = history(false);
  applyGraveDamage(combat, damageRecord, { ...choice.cleric, attackId: r.attackId }, choice.outcome !== 'miss');
  r.damage.targetDamage = damageRecord.targetDamage;
  r.damage.total = damageRecord.total;
  if (choice.cleric.maximize) for (const row of damageRecord.rows) if (thunderOrLightning(row) && row.dice.length) row.maximized = true;
  combat.history = [damageRecord, ...(rows.some(p => p.type === 'healing') ? [history(true)] : []), ...combat.history].slice(0, 20);
  return { record: r, runtime };
}
export function applyCustomAttackResult(combat: CombatState, input: z.input<typeof customAttackSelections[2]>) {
  const choice = customAttackSelections[2].parse(input), r = customAttacks(combat).find(r => r.attackId === choice.attackId);
  if (!r?.damage || r.damage.id !== choice.damageId || r.damage.applied) throw new CharacterRuntimeError('Choose unapplied custom attack damage');
  const glimmerId = r.markAttack.glimmerId;
  if (glimmerId && r.damage.parts.some(p => p.id === GLIMMER_PART)) {
    const claim = combat.classState.artificer.arcaneArmor.glimmer?.find(e => e.id === glimmerId)?.claim;
    if (claim && !claim.applied) confirmGlimmerBonusApplied(combat, glimmerId, r.damage.id);
  }
  r.damage.applied = true;
  return r;
}
