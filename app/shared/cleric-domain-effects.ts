import {attackNatural} from './attack-d20.js';
export {attackNatural} from './attack-d20.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, DicePart, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { hasCombatFeature, combatAbilityModifier, parseCombatJson } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { clericDamageChoiceSchema, type ClericDamageChoice } from './cleric-domain-state.js';
import { isFaithfulHoundRoll } from './spell-faithful-hound-options.js';

export const DOMAIN_FEATURES = {
  'guided-strike': 'war--channel-divinity-guided-strike--lvl2',
  'war-god-blessing': 'war--channel-divinity-war-god-blessing--lvl6',
  'destructive-wrath': 'tempest--channel-divinity-destructive-wrath--lvl2',
  'path-to-grave': 'grave--channel-divinity-path-to-the-grave--lvl2',
} as const;
export const channelLeft = (character: CharacterRecord) => {
  const resource = parseCombatJson<Record<string, { max: number; used: number }>>(character.feature_resources_json, {})['rule:channel-divinity'];
  return resource ? Math.max(0, resource.max - resource.used) : 0;
};
export const thunderOrLightning = (part: { damageType: string }) => ['thunder', 'lightning'].includes(part.damageType);
export function domainDamageReady(character: CharacterRecord, combat: CombatState, input: ClericDamageChoice, hit: boolean, sourceId: string) {
  const choice = clericDamageChoiceSchema.parse(input);
  if (choice.maximize && (channelLeft(character) < 1 || !hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']))) return false;
  if (!choice.graveId) return true;
  const grave = combat.classState.cleric.domains.graves.find((entry) => entry.id === choice.graveId);
  return !!hit && !!grave && (grave.status === 'active' ? choice.firstHit : grave.status === 'hit' && grave.self && (!grave.attackSourceId || grave.attackSourceId === sourceId));
}
export function spendDestructiveWrath(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState, parts: Array<{damageType: string; count: number}>) {
  if (!hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']) || cannotAct(character, combat)) throw new CharacterRuntimeError('Destructive Wrath is unavailable');
  if (!parts.some((part) => thunderOrLightning(part) && part.count > 0)) throw new CharacterRuntimeError('Choose lightning or thunder damage dice');
  return applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:channel-divinity' });
}
export function rollTypedDamage(character: CharacterRecord, parts: DicePart[], critical: boolean, manual: number[] | undefined,
  maximize: boolean, die: (sides: number) => number): RollRecord['rows'] {
  if (manual && (manual.length !== parts.length || manual.some((n) => !Number.isInteger(n) || n < 0 || n > 100000))) throw new CharacterRuntimeError('Enter one damage total per group');
  return parts.map((part, index) => {
    const count = part.count * (critical && part.critical ? 2 : 1);
    const maximized = maximize && thunderOrLightning(part) && count > 0;
    const bonus = part.bonus + (part.ability === 'none' ? 0 : combatAbilityModifier(character, part.ability));
    const dice = maximized ? Array<number>(count).fill(part.die) : manual ? [] : Array.from({ length: count }, () => die(part.die));
    if (dice.some((n) => !Number.isInteger(n) || n < 1 || n > part.die)) throw new CharacterRuntimeError('Invalid damage die');
    const total = Math.max(0, dice.reduce((sum, n) => sum + n, bonus));
    if (maximized && manual && manual[index] !== total) throw new CharacterRuntimeError('The maximized subtotal must match its dice and modifiers');
    return { name: part.name, nameEn: part.nameEn, damageType: part.damageType, dice, bonus, total: manual?.[index] ?? total,
      ...(maximized ? { maximized: true } : {}) };
  });
}
/** The roll stays immutable. A later +10 is a separate, linked result. */
export function currentAttack(combat: CombatState) {
  const latest = combat.history[0];
  if (!latest || latest.kind !== 'attack' || latest.sourceActionId?.startsWith('glimmer:') || isFaithfulHoundRoll(latest)) return undefined;
  const source = latest.adjustmentOf ? combat.history.find((record) => record.id === latest.adjustmentOf) : latest;
  return source && !combat.classState.cleric.domains.closedAttacks.includes(source.id) ? source : undefined;
}

export function guidedStrikeAttackId(character: CharacterRecord, combat: CombatState) {
  if (!hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['guided-strike']) ||
      cannotAct(character, combat) || channelLeft(character) < 1) return undefined;
  const attack = currentAttack(combat);
  return attack && !attack.favoredByGods && !combat.classState.cleric.domains.war.some(entry =>
    entry.ability === 'guided-strike' && entry.sourceId === attack.id) ? attack.id : undefined;
}
export function closeAttackWindow(combat: CombatState) {
  const attack = currentAttack(combat);
  if (attack) combat.classState.cleric.domains.closedAttacks = [attack.id, ...combat.classState.cleric.domains.closedAttacks].slice(0, 64);
}
export function applyGraveDamage(combat: CombatState, record: RollRecord, input: ClericDamageChoice, hit: boolean, self = true) {
  const choice = clericDamageChoiceSchema.parse(input);
  if (!choice.graveId) {
    if (choice.modifiers.length || choice.firstHit) throw new CharacterRuntimeError('Choose a Path to the Grave target');
    return;
  }
  const grave = combat.classState.cleric.domains.graves.find((entry) => entry.id === choice.graveId);
  if (!grave || !['active', 'hit'].includes(grave.status) || !hit || record.kind !== 'damage' || record.purpose || record.rows.some((row) => row.damageType === 'healing')) throw new CharacterRuntimeError('This curse requires an eligible attack hit');
  if (grave.status === 'active' && !choice.firstHit) throw new CharacterRuntimeError('Confirm this is the next hit by you or an ally');
  if (grave.status === 'hit' && (grave.self !== self || grave.attackId !== choice.attackId)) throw new CharacterRuntimeError('Resolve the attack already bound to this curse');
  if (grave.status === 'hit' && self) {
    if (grave.attackSourceId && grave.attackSourceId !== record.sourceActionId) throw new CharacterRuntimeError('Keep the attack source bound to this curse');
    if (grave.natural === 1 || (grave.natural === 20 && !record.critical)) throw new CharacterRuntimeError('Keep the original natural miss or critical result');
  }
  const source = choice.attackId ? combat.history.find((entry) => entry.id === choice.attackId) : undefined;
  if (self && source && source.kind === 'attack') {
    if (grave.status === 'hit' && source.sourceActionId && source.sourceActionId !== record.sourceActionId) throw new CharacterRuntimeError('Keep the attack source bound to this curse');
    const natural = attackNatural(source);
    if (natural === 1 || (natural === 20 && !record.critical)) throw new CharacterRuntimeError('Keep the original natural miss or critical result');
  }
  const types = [...new Set(record.rows.map((row) => row.damageType))];
  if (new Set(choice.modifiers.map((entry) => entry.type)).size !== choice.modifiers.length || choice.modifiers.some((entry) => !types.includes(entry.type))) throw new CharacterRuntimeError('Choose each present damage type once');
  // Combine a damage type before rounding resistance, then apply vulnerability once.
  const groups = types.map((type) => {
    const base = record.rows.filter((row) => row.damageType === type).reduce((sum, row) => sum + row.total, 0);
    const modifier = choice.modifiers.find((entry) => entry.type === type);
    return { type, base, total: modifier?.immune ? 0 : (modifier?.resistant ? Math.floor(base / 2) : base) * 2,
      resistant: modifier?.resistant ?? false, immune: modifier?.immune ?? false };
  });
  record.targetDamage = { target: grave.target, base: record.total, groups, total: groups.reduce((sum, group) => sum + group.total, 0) };
  record.total = record.targetDamage.total;
  grave.status = 'resolved'; grave.self = self; grave.damageId = record.id; grave.damageTotal = record.total;
}
