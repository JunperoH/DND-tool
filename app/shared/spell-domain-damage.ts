import {spellAttackD20} from './spell-roll-state.js';
import type { CombatState, RollRecord } from './combat.js';
import type { SpellRollSession } from './spell-roll-state.js';
import type { ClericDamageChoice } from './cleric-domain-state.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { applyGraveDamage } from './cleric-domain-effects.js';

export function claimSpellGraveHit(combat: CombatState, session: SpellRollSession, index: number, attackId: string, graveId: string, attacker: string) {
  const instance = session.instances[index], attack = instance.attack, grave = combat.classState.cleric.domains.graves.find(g => g.id === graveId);
  if (session.profile.kind !== 'attack' || !attack || attack.id !== attackId || instance.damage || instance.outcome === 'miss' || instance.markAttack?.creature === false || !grave || grave.status !== 'active' || grave.target !== instance.target)
    throw new CharacterRuntimeError('Confirm the next spell attack hit on this cursed creature');
  const natural = spellAttackD20(attack);
  if (natural === 1) throw new CharacterRuntimeError('A natural 1 cannot consume a next-hit curse');
  instance.outcome = natural === 20 ? 'critical' : instance.outcome === 'critical' ? 'critical' : 'hit';
  grave.status = 'hit'; grave.self = true; grave.attackId = attack.id; grave.attacker = attacker;
  grave.attackSourceId = `spell:${session.cast.spellId}`; grave.natural = natural;
}

/** Preserve the pre-reduction roll for reroll history, with a separate frozen target result. */
export function applySpellGraveDamage(combat: CombatState, session: SpellRollSession, index: number, choice: ClericDamageChoice, record: RollRecord) {
  const instance = session.instances[index], damage = instance.damage, attack = instance.attack;
  if (!damage || !attack || session.profile.kind !== 'attack' || !['hit', 'critical'].includes(instance.outcome) || damage.locked || damage.applied || damage.grave)
    throw new CharacterRuntimeError('Choose an unresolved spell attack damage result');
  const grave = combat.classState.cleric.domains.graves.find(g => g.id === choice?.graveId);
  if (!grave || grave.target !== instance.target || instance.markAttack?.creature === false || choice?.maximize || (choice?.attackId && choice.attackId !== attack.id))
    throw new CharacterRuntimeError('Choose the curse on this spell attack target');
  const natural = spellAttackD20(attack);
  if (natural === 1 || natural === 20 && instance.outcome !== 'critical') throw new CharacterRuntimeError('Keep the natural attack result');
  applyGraveDamage(combat, record, {...choice, attackId: attack.id}, true);
  if (!record.targetDamage) throw new CharacterRuntimeError('The spell curse did not produce target damage');
  damage.grave = {id: record.id, graveId: grave.id, attackId: attack.id, sourceRevision: damage.revision, ...record.targetDamage};
  damage.locked = true;
}

/** General sheet edits cannot reopen domain damage or manufacture maximized dice. */
export function preserveSpellDomainEvidence(before: CombatState, edited: CombatState) {
  const boundAttackIds = new Set(before.classState.cleric.domains.graves.filter(g => g.self && g.attackSourceId?.startsWith('spell:')).map(g => g.attackId));
  const protectedSessions = before.classState.spellRolls.filter(s => s.instances.some(i => i.damage?.destructiveWrath || i.damage?.grave || i.attack && boundAttackIds.has(i.attack.id)));
  const ids = new Set(protectedSessions.map(s => s.cast.id));
  edited.classState.spellRolls = [...edited.classState.spellRolls.filter(s => !ids.has(s.cast.id)), ...structuredClone(protectedSessions)];
  for (const session of edited.classState.spellRolls) if (!ids.has(session.cast.id)) for (const i of session.instances) if (i.damage) {
    i.damage.destructiveWrath = undefined; i.damage.grave = undefined;
    for (const part of i.damage.parts) part.maximized = undefined;
  }
  const protectedAttackIds = new Set(protectedSessions.flatMap(s => s.instances.map(i => i.attack?.id)));
  const graveIds = new Set(before.classState.cleric.domains.graves.filter(g => !!g.attackId && protectedAttackIds.has(g.attackId) || protectedSessions.some(s => s.instances.some(i => i.damage?.grave?.graveId === g.id))).map(g => g.id));
  edited.classState.cleric.domains.graves = [...edited.classState.cleric.domains.graves.filter(g => !graveIds.has(g.id)), ...structuredClone(before.classState.cleric.domains.graves.filter(g => graveIds.has(g.id)))];
  edited.history = edited.history.map(r => {
    const original = before.history.find(o => o.id === r.id);
    if (original && (original.spellDomain || protectedAttackIds.has(original.id))) return structuredClone(original);
    r.spellDomain = undefined; return r;
  });
}
