import {combineIncomingMode} from './incoming-attack-state.js';
import {attackNatural} from './attack-d20.js';
import type { z } from 'zod';
import type { CombatState, RollRecord, DicePart } from './combat.js';
import type { MarkAttackSnapshot } from './mark-attack-state.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { GLIMMER_PART, glimmerClaimSchema, glimmerRecordSchema, glimmerSelectionSchemas } from './infiltrator-glimmer-state.js';

export const glimmerRecords = (combat: CombatState) => combat.classState.artificer.arcaneArmor.glimmer ?? [];
export const availableGlimmer = (combat: CombatState, target: string, creature = true) => creature
  ? glimmerRecords(combat).find(r => r.active && r.target === target && !r.claim) : undefined;
export function claimedGlimmer(combat: CombatState, snapshot: MarkAttackSnapshot | undefined, attackId?: string | null) {
  if (!snapshot?.glimmerId || !attackId || !snapshot.creature) return undefined;
  return glimmerRecords(combat).find(r => r.id === snapshot.glimmerId && r.target === snapshot.target && !r.claim?.external
    && r.claim && (r.claim.attackId === attackId || r.claim.aliases.includes(attackId)));
}
/** Damage receipts capture the source at the attack, not the character's later level or armor. */
export function rememberLauncherDamage(combat: CombatState, record: RollRecord) {
  const snapshot = record.markAttack, armor = snapshot?.armorWeapon;
  if (!armor?.perfected || armor.model !== 'infiltrator' || !snapshot?.creature || !snapshot.target) return;
  const rolledLightning = record.rows.filter(row => row.damageType === 'lightning').reduce((sum, row) => sum + row.total, 0);
  if (rolledLightning <= 0) return;
  const state = combat.classState.artificer.arcaneArmor;
  const retained = glimmerRecords(combat).filter(r => !r.closed || r.claim && (!r.claim.damageId || !r.claim.applied) && r.claim.outcome !== 'miss');
  if (retained.length >= 40) throw new CharacterRuntimeError('Finish pending glimmer results before another Lightning Launcher hit');
  const archived = glimmerRecords(combat).filter(r => !retained.includes(r));
  state.glimmer = [glimmerRecordSchema.parse({ id: record.id, armorId: armor.armorId, target: snapshot.target, at: record.at,
    turn: combat.classState.turn, restCount: state.restCount, rolledLightning }), ...retained, ...archived].slice(0, 40);
}
export function confirmGlimmerDamage(combat: CombatState, input: z.input<typeof glimmerSelectionSchemas[0]>) {
  const choice = glimmerSelectionSchemas[0].parse(input), r = glimmerRecords(combat).find(r => r.id === choice.effectId);
  if (!r || r.closed || r.actualLightning !== null) throw new CharacterRuntimeError('Choose a pending Lightning Launcher damage receipt');
  // Actual damage may exceed the rolled amount because of vulnerability or another table effect.
  r.actualLightning = choice.actualLightning;
  if (choice.actualLightning > 0) {
    for (const other of glimmerRecords(combat)) if (other.target === r.target) { other.active = false; if (other !== r) other.closed = true; }
    r.active = true;
  } else r.closed = true;
  return r;
}
export function expireGlimmer(combat: CombatState) {
  for (const r of glimmerRecords(combat)) { r.active = false; r.closed = true; }
}
export function requireGlimmerDamageConfirmed(combat: CombatState) {
  if (glimmerRecords(combat).some(r => !r.closed && r.actualLightning === null)) throw new CharacterRuntimeError('Confirm the pending Lightning Launcher actual damage before the next attack');
}
export function claimGlimmerAttack(combat: CombatState, record: RollRecord) {
  const snapshot = record.markAttack;
  if (!snapshot?.glimmerId) return;
  const r = availableGlimmer(combat, snapshot.target, snapshot.creature);
  if (!r || r.id !== snapshot.glimmerId) throw new CharacterRuntimeError('This glimmer attack opportunity is no longer available');
  const natural = attackNatural(record);
  r.claim = glimmerClaimSchema.parse({ attackId: record.id, external: false, attacker: '', mode: record.mode, natural, total: record.total,
    outcome: natural === 1 ? 'miss' : natural === 20 ? 'critical' : 'pending' });
}
export function glimmerDamagePart(combat: CombatState, snapshot: MarkAttackSnapshot | undefined, attackId?: string | null): DicePart[] {
  const r = claimedGlimmer(combat, snapshot, attackId);
  if (!r?.claim || r.claim.damageId || r.claim.outcome === 'miss') return [];
  return [{ id: GLIMMER_PART, name: '完美装甲发光附伤', nameEn: 'Perfected Armor glimmer damage', count: 1, die: 6, bonus: 0, ability: 'none', damageType: 'lightning',
    critical: true, optional: false, enabled: true, condition: `目标：${r.target}`, conditionEn: `Target: ${r.target}` }];
}
export function settleGlimmerDamage(combat: CombatState, snapshot: MarkAttackSnapshot | undefined, attackId: string | null | undefined, damageId: string, total: number, critical: boolean) {
  const r = claimedGlimmer(combat, snapshot, attackId), claim = r?.claim;
  if (!claim || claim.damageId || claim.outcome === 'miss' || claim.natural === 20 && !critical) throw new CharacterRuntimeError('Resolve the original glimmer hit once, using its critical result');
  claim.outcome = critical ? 'critical' : 'hit'; claim.damageId = damageId; claim.bonus = total;
}
export function replaceGlimmerAttack(combat: CombatState, oldId: string, record: RollRecord) {
  for (const r of glimmerRecords(combat)) if (r.claim && !r.claim.external && (r.claim.attackId === oldId || r.claim.aliases.includes(oldId))) {
    if (r.claim.damageId) throw new CharacterRuntimeError('This glimmer hit is already resolved');
    r.claim.aliases.push(record.id); r.claim.total = record.total;
    r.claim.natural = attackNatural(record);
    r.claim.outcome = r.claim.natural === 1 ? 'miss' : r.claim.natural === 20 ? 'critical' : 'pending';
  }
}
export function glimmerExternalMode(other: 'normal' | 'advantage' | 'disadvantage' | 'both', incoming = false, preventAdvantage = false) {
  const advantage = !incoming || other === 'advantage' || other === 'both', disadvantage = incoming || other === 'disadvantage' || other === 'both';
  return combineIncomingMode(advantage,disadvantage,incoming&&preventAdvantage);
}
export function rollGlimmerExternal(combat: CombatState, input: z.input<typeof glimmerSelectionSchemas[1]> | z.input<typeof glimmerSelectionSchemas[3]>, id: string, die: (sides: number) => number, armorOwner = 'Armor owner', preventAdvantage = false) {
  requireGlimmerDamageConfirmed(combat);
  const incoming = input.ability === 'glimmer-incoming';
  const choice = incoming ? glimmerSelectionSchemas[3].parse(input) : glimmerSelectionSchemas[1].parse(input);
  const r = glimmerRecords(combat).find(r => r.id === choice.effectId && r.active);
  if (!r || !incoming && r.claim) throw new CharacterRuntimeError('Choose an active glimmer effect with an available next attack');
  const mode = glimmerExternalMode(choice.otherMode, incoming, preventAdvantage), count = mode === 'normal' ? 1 : 2;
  const dice = choice.rolls ?? Array.from({ length: count }, () => die(20));
  if (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > 20)) throw new CharacterRuntimeError('Supply the required raw attack dice');
  const natural = mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice), total = natural + choice.modifier;
  if (choice.ability === 'glimmer-external-attack') r.claim = glimmerClaimSchema.parse({ attackId: id, external: true, attacker: choice.attacker, mode, natural, total,
    outcome: natural === 1 ? 'miss' : natural === 20 ? 'critical' : 'pending' });
  const name = incoming ? '发光目标攻击本人' : '攻击发光目标', nameEn = incoming ? 'Glimmer target attacks armor owner' : 'Attack against glimmer target';
  combat.history = [{ id, at: new Date().toISOString(), sourceActionId: incoming ? 'glimmer:incoming' : 'glimmer:external', target: incoming ? armorOwner : r.target, name, nameEn, kind: 'attack', mode, critical: natural === 20, manual: !!choice.rolls,
    formula: `${count}d20 ${choice.modifier >= 0 ? '+' : '-'} ${Math.abs(choice.modifier)}`, total,
    rows: [{ name: incoming ? `${r.target} → ${armorOwner}` : `${choice.ability === 'glimmer-external-attack' ? choice.attacker : ''} → ${r.target}`, nameEn: incoming ? `${r.target} → ${armorOwner}` : `${choice.ability === 'glimmer-external-attack' ? choice.attacker : ''} → ${r.target}`, damageType: '', dice, bonus: choice.modifier, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
  return { target: r.target, total, incoming };
}
export function resolveGlimmerExternalHit(combat: CombatState, input: z.input<typeof glimmerSelectionSchemas[2]>, id: string, die: (sides: number) => number) {
  const choice = glimmerSelectionSchemas[2].parse(input), r = glimmerRecords(combat).find(r => r.id === choice.effectId), claim = r?.claim;
  if (!r || !claim?.external || claim.attackId !== choice.attackId || claim.damageId || claim.outcome === 'miss') throw new CharacterRuntimeError('Choose an unresolved external glimmer attack');
  if (claim.natural === 20 && choice.outcome !== 'critical') throw new CharacterRuntimeError('A natural 20 is critical');
  const count = choice.outcome === 'miss' ? 0 : choice.outcome === 'critical' ? 2 : 1;
  const dice = choice.rolls ?? Array.from({ length: count }, () => die(6));
  if (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > 6)) throw new CharacterRuntimeError('Supply the glimmer damage dice for this hit');
  claim.outcome = choice.outcome; claim.damageId = id; claim.bonus = dice.reduce((a, b) => a + b, 0);
  combat.history = [{ id, at: new Date().toISOString(), target: r.target, name: '完美装甲发光附伤', nameEn: 'Perfected Armor glimmer damage', kind: 'damage', mode: 'normal',
    critical: count === 2, manual: !!choice.rolls, formula: `${count}d6`, total: claim.bonus,
    rows: [{ name: '闪电附伤', nameEn: 'Extra lightning damage', damageType: 'lightning', dice, bonus: 0, total: claim.bonus }] } satisfies RollRecord, ...combat.history].slice(0, 20);
  return r;
}

export function confirmGlimmerBonusApplied(combat: CombatState, effectId: string, damageId: string) {
  const r = glimmerRecords(combat).find(r => r.id === effectId), claim = r?.claim;
  if (!r || !claim || claim.damageId !== damageId || claim.applied || claim.outcome === 'miss') throw new CharacterRuntimeError('Choose unapplied damage from the original glimmer attack');
  claim.applied = true;
  return r;
}

export function declineGlimmerBonus(combat: CombatState, effectId: string, attackId: string, id: string) {
  const r = glimmerRecords(combat).find(r => r.id === effectId), claim = r?.claim;
  if (!r || !claim || claim.attackId !== attackId || claim.damageId) throw new CharacterRuntimeError('Choose a pending glimmer bonus');
  claim.damageId = id; claim.bonus = 0; claim.applied = true; claim.declined = true;
  return r;
}
