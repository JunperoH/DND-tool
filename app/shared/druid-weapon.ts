import type { CombatState } from './combat.js';
import type { AttackContext } from './effect-state.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { formAttackAdvantage, formHasTrait, formTargetSchema, hasFormAttackTraits } from './druid-battle-state.js';

/** Sequenced attacks bind their form conditions to the already recorded strike. */
export function bindFormWeaponAttack(combat: CombatState, context: AttackContext, attackId: string | null) {
  if (context.formAttackId && context.formAttackId !== attackId) throw new CharacterRuntimeError('Use this strike’s recorded form target');
  return { ...context, ...(attackId && combat.classState.druid.weaponHits.some(hit => hit.id === attackId) ? { formAttackId: attackId } : {}) };
}
export function formWeaponContext(combat: CombatState, context: AttackContext, weaponId: string, kind: 'attack' | 'damage', delivery: 'melee' | 'ranged') {
  const druid = combat.classState.druid, shape = druid.shape;
  const hit = context.formAttackId ? druid.weaponHits.find(hit => hit.id === context.formAttackId) : undefined;
  if (context.formAttackId && (!hit || hit.completed || hit.turn !== combat.classState.turn || hit.shapeId !== shape?.id || hit.weaponId !== weaponId)) throw new CharacterRuntimeError('This form weapon hit is unavailable');
  const target = hit?.target ?? formTargetSchema.parse(context.formTarget ?? {});
  if ((target.packTactics && (!target.creature || !formHasTrait(shape?.form, 'Pack Tactics'))) || (target.bloodFrenzy && (!target.creature || delivery !== 'melee' || !formHasTrait(shape?.form, 'Blood Frenzy')))) throw new CharacterRuntimeError('Confirm a qualifying form trait and creature target');
  const active = hasFormAttackTraits(shape?.form);
  if (kind === 'damage' && !hit && druid.weaponHits.some(hit => hit.weaponId === weaponId && !hit.completed)) throw new CharacterRuntimeError('Continue the recorded form weapon hit before another damage roll');
  return { hit, target, active, advantage: !!shape && formAttackAdvantage(shape.form, target, delivery === 'melee'), siege: !!shape && !target.creature && formHasTrait(shape.form, 'Siege Monster') };
}
