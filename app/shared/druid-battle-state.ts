import { markAttackSnapshotSchema } from './mark-attack-state.js';
import { z } from 'zod';
import type { CombatState } from './combat.js';
import type { WildShapeForm } from './wild-shape-form-schema.js';

export const formHasTrait = (form: WildShapeForm | undefined, name: string) => !!form?.traits.some(t => t.name === name);
export const relentlessThreshold = (id: string) => id === 'boar' ? 7 : id === 'giant-boar' ? 10 : 0;
export const druidBattleOptions = { packTactics: z.boolean().default(false), bloodFrenzy: z.boolean().default(false) };
export const formTargetSchema = z.object({ target: z.string().trim().max(100).default(''), creature: z.boolean().default(true), ...druidBattleOptions });
export type FormTarget = z.infer<typeof formTargetSchema>;
export const formWeaponHitSchema = z.object({
  markAttack: markAttackSnapshotSchema.optional(),
  id: z.string().uuid(), shapeId: z.string().uuid(), turn: z.number().int().positive(), weaponId: z.string(), scope: z.string().optional(),
  target: formTargetSchema, mode: z.enum(['normal', 'advantage', 'disadvantage']), natural: z.number().int().min(1).max(20).nullable(),
  ability: z.enum(['str', 'dex', 'int']), delivery: z.enum(['melee', 'ranged']), grip: z.enum(['one', 'two']), completed: z.boolean().default(false),
});
export const hasFormAttackTraits = (form: WildShapeForm | undefined) => ['Pack Tactics', 'Blood Frenzy', 'Siege Monster', 'Rampage'].some(name => formHasTrait(form, name));
export function formAttackAdvantage(form: WildShapeForm, options: { creature: boolean; packTactics: boolean; bloodFrenzy: boolean }, melee: boolean) {
  return options.creature && ((options.packTactics && formHasTrait(form, 'Pack Tactics')) || (options.bloodFrenzy && melee && formHasTrait(form, 'Blood Frenzy')));
}
export const rampageHitSchema = z.object({ id: z.string().uuid(), shapeId: z.string().uuid(), turn: z.number().int().positive(), target: z.string().max(100), used: z.boolean().default(false) });
export const rampageSchema = z.object({ id: z.string().uuid(), shapeId: z.string().uuid(), turn: z.number().int().positive(), hitId: z.string().uuid(), target: z.string().max(100), movement: z.number().int().nonnegative(), limit: z.number().int().nonnegative(), used: z.boolean().default(false) });
export function rememberRampageHit(combat: CombatState, id: string, target: string, melee: boolean, creature: boolean) {
  const druid = combat.classState.druid, shape = druid.shape;
  if (!shape || !combat.classState.ownTurn || !formHasTrait(shape.form, 'Rampage') || !melee || !creature) return;
  druid.rampageHits = [...druid.rampageHits.filter(h => h.turn === combat.classState.turn && h.shapeId === shape.id), { id, shapeId: shape.id, turn: combat.classState.turn, target, used: false }].slice(-40);
}
export function reconcileDruidBattle(combat: CombatState, incapacitated = false) {
  const druid = combat.classState.druid, valid = (entry: { turn: number; shapeId: string }) => !incapacitated && combat.classState.ownTurn && entry.turn === combat.classState.turn && entry.shapeId === druid.shape?.id;
  druid.rampageHits = druid.rampageHits.filter(valid);
  if (druid.rampage && !valid(druid.rampage)) druid.rampage = null;
  const attacks = combat.classState.attacks;
  const bindings = [
    ...(attacks.action?.strikes.map((strike, index) => ({ strike, scope: `action:${attacks.action!.id}:${index}`, expired: attacks.action!.expired })) ?? []),
    ...(attacks.magic ? [{ strike: attacks.magic.strike, scope: `magic:${attacks.magic.id}`, expired: attacks.magic.expired }] : []),
    ...(attacks.priest ? [{ strike: attacks.priest.strike, scope: `priest:${attacks.priest.id}`, expired: attacks.priest.expired }] : []),
    ...(combat.classState.monk.sequence?.strikes.map((strike, index) => ({ strike, scope: `monk:${combat.classState.monk.sequence!.id}:${index}`, expired: false })) ?? []),
    ...(combat.classState.monk.missile ? [{ strike: combat.classState.monk.missile, scope: `missile:${combat.classState.monk.missile.id}`, expired: false }] : []),
    ...(combat.classState.twoWeapon ? [{ strike: combat.classState.twoWeapon, scope: `offhand:${combat.classState.twoWeapon.id}`, expired: combat.classState.twoWeapon.expired }] : []),
  ];
  druid.weaponHits = druid.weaponHits.filter(hit => {
    const binding = bindings.find(binding => binding.strike.attackId === hit.id);
    if (binding && !hit.scope) hit.scope = binding.scope;
    return !incapacitated && !hit.completed && hit.turn === combat.classState.turn && hit.shapeId === druid.shape?.id
      && (!hit.scope || (binding?.scope === hit.scope && !binding.expired && !binding.strike.damageId));
  });
}
