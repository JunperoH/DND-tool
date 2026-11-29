import { availableGlimmer, glimmerDamagePart } from './infiltrator-glimmer.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, DicePart } from './combat.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { MarkAttackSnapshot } from './mark-attack-state.js';
import { isMarkSpell } from './target-mark-state.js';

export function captureMarkAttack(character: CharacterRecord, combat: CombatState, target: string, creature: boolean): MarkAttackSnapshot {
  const current = combat.classState.targetMark;
  const eligible = current?.state === 'active' && current.target === target && creature && current.remainingSeconds > 0
    && combat.concentrationCastId === current.cast.id && combat.concentration === current.cast.spellId
    && character.spells.some(spell => spell.spell_id === current.cast.spellId) && !cannotAct(character, combat) && !combat.classState.effects.rage;
  return { target, creature, glimmerId: availableGlimmer(combat, target, creature)?.id, foe: { markId: combat.classState.favoredFoe?.state === 'active' ? combat.classState.favoredFoe.id : null, turn: combat.classState.turn, ownTurn: combat.classState.ownTurn }, mark: eligible && isMarkSpell(current.cast.spellId)
    ? { castId: current.cast.id, spellId: current.cast.spellId, name: current.cast.name, nameEn: current.cast.nameEn } : null };
}

/** Persistent attack entries outlive the short display history. Undefined means
 * a legacy/unrecorded attack, never permission to add a newly cast mark to it. */
function boundMarkAttackEntries(combat: CombatState) {
  const state = combat.classState, druid = state.druid, attacks = state.attacks;
  return [
    ...state.spellSaves.flatMap(s=>s.targets.flatMap(t=>(t.confusionTurns??[]).map(b=>b.strike))),
    ...(state.customAttacks ?? []),
    ...(attacks.action?.strikes ?? []), attacks.magic?.strike, attacks.priest?.strike,
    ...(state.monk.sequence?.strikes ?? []), state.monk.missile, state.twoWeapon,
    ...druid.singleAttacks, ...(druid.sequence?.strikes ?? []), ...druid.targets.map(target => target.bonus),
  ];
}

export function recordedMarkAttack(combat: CombatState, attackId: string): MarkAttackSnapshot | undefined {
  const entries = boundMarkAttackEntries(combat);
  const entry = entries.find(entry => entry?.attackId === attackId && entry.markAttack !== undefined);
  if (entry) return entry.markAttack;
  const formHit = combat.classState.druid.weaponHits.find(hit => hit.id === attackId);
  if (formHit) return formHit.markAttack;
  return combat.history.find(record => record.id === attackId && record.kind === 'attack')?.markAttack;
}

export function recordedMarkAttacks(combat: CombatState) {
  const records = new Map<string, MarkAttackSnapshot>();
  for (const roll of combat.history.slice().reverse()) {
    if (roll.kind === 'attack' && roll.markAttack) records.set(roll.id, roll.markAttack);
  }
  for (const hit of combat.classState.druid.weaponHits.slice().reverse()) {
    if (hit.markAttack) records.set(hit.id, hit.markAttack);
    else records.delete(hit.id);
  }
  for (const entry of boundMarkAttackEntries(combat).reverse()) {
    if (entry?.attackId && entry.markAttack) records.set(entry.attackId, entry.markAttack);
  }
  return records;
}

export function markAttackForRoll(character: CharacterRecord, combat: CombatState, target: string, creature: boolean, attackId?: string | null) {
  if (!attackId) return captureMarkAttack(character, combat, target, creature);
  const captured = recordedMarkAttack(combat, attackId);
  if (captured && (captured.target !== target || captured.creature !== creature)) throw new CharacterRuntimeError('Keep the actual target and creature type of this attack');
  return captured ?? { target, creature, mark: null };
}

/** Hunter's Mark applies to weapon attacks (including unarmed strikes), not spell
 * attacks. Hex applies to either. Saves and recurring effects never call this. */
export function markAttackParts(snapshot: MarkAttackSnapshot, weaponAttack: boolean, weaponDamageType: DicePart['damageType'], combat?: CombatState, attackId?: string | null): DicePart[] {
  const glimmer = combat ? glimmerDamagePart(combat, snapshot, attackId) : [];
  const mark = snapshot.mark;
  if (!snapshot.creature || !mark || (mark.spellId === 'hunters-mark' && !weaponAttack)) return glimmer;
  return [{ id: `mark:${mark.spellId}`, name: mark.name, nameEn: mark.nameEn, count: 1, die: 6, bonus: 0, ability: 'none',
    damageType: mark.spellId === 'hex' ? 'necrotic' : weaponDamageType, optional: false, enabled: true, critical: true,
    condition: `目标：${snapshot.target}`, conditionEn: `Target: ${snapshot.target}` }, ...glimmer];
}

/** General sheet edits cannot manufacture server mark eligibility evidence. */
export function preserveMarkAttackEvidence(before: CombatState, edited: CombatState) {
  for (const record of edited.history) {
    const original = before.history.find(row => row.id === record.id);
    record.markAttack = original?.markAttack;
    record.weaponDamageOf = original?.weaponDamageOf;
    record.markCheck = original?.markCheck;
    record.favoredEnemy = structuredClone(original?.favoredEnemy);
  }
  for (const check of edited.classState.abilityChecks) {
    const original = before.classState.abilityChecks.find(row => row.id === check.id);
    check.favoredEnemy = structuredClone(original?.favoredEnemy);
    check.subject = original?.subject; check.markEvidence = original?.markEvidence;
  }
  const state = edited.classState, druid = state.druid;
  const entries = [
    ...(state.customAttacks ?? []),...(state.attacks.action?.strikes ?? []), state.attacks.magic?.strike, state.attacks.priest?.strike,
    ...(state.monk.sequence?.strikes ?? []), state.monk.missile, state.twoWeapon,
    ...druid.singleAttacks, ...(druid.sequence?.strikes ?? []), ...druid.targets.map(target => target.bonus)];
  for (const entry of entries) if (entry) entry.markAttack = entry.attackId ? recordedMarkAttack(before, entry.attackId) : undefined;
  for (const hit of druid.weaponHits) hit.markAttack = before.classState.druid.weaponHits.find(old => old.id === hit.id)?.markAttack;
  for (const session of state.spellRolls) for (const instance of session.instances) {
    const original = before.classState.spellRolls.find(old => old.cast.id === session.cast.id)?.instances.find(old => old.attack?.id && old.attack.id === instance.attack?.id);
    instance.markAttack = structuredClone(original?.markAttack);
    instance.favoredFoe = structuredClone(original?.favoredFoe);
  }
}
