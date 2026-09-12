import { z } from 'zod';
import type { CombatState } from './combat.js';
import { CONDITIONS } from './effect-state.js';

export const creationSizes = ['tiny', 'small', 'medium', 'large', 'huge'] as const;
export const creationSizeSchema = z.enum(creationSizes);
export const dancingOrderSchema = z.object({ action: z.enum(['dodge', 'slam', 'other']), detail: z.string().trim().max(100).default('') });
const name = z.string().trim().min(1).max(100);
export const creationStateSchema = z.object({
  items: z.array(z.object({ id: z.string().max(100), name, size: creationSizeSchema, value: z.number().nonnegative(), secondsLeft: z.number().int().min(1).max(360000) })).max(20).default([]),
  bursts: z.array(z.object({ id: z.string().uuid(), source: name, dc: z.number().int(), damage: z.number().int().min(1).max(12), targets: z.array(z.object({ name, save: z.enum(['pending', 'passed', 'failed']) })).min(1).max(40) })).max(40).default([]),
  dancing: z.object({ id: z.string().uuid(), name, size: creationSizeSchema, sourceItemId: z.string().max(100).nullable(), hp: z.number().int().min(1).max(110), maxHp: z.number().int().min(1).max(110),
    secondsLeft: z.number().int().min(1).max(3600), conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length),
    order: dancingOrderSchema, phase: z.enum(['waiting', 'available', 'active', 'done']), actionUsed: z.boolean(), reactionUsed: z.boolean(), dodging: z.boolean(),
    attack: z.object({ id: z.string().uuid(), target: name, reaction: z.boolean(), outcome: z.enum(['pending', 'hit', 'miss', 'critical']), total: z.number().int(), damageDone: z.boolean() }).nullable(),
  }).nullable().default(null),
  dance: z.array(z.object({ target: name, self: z.boolean(), item: z.boolean(), delta: z.union([z.literal(-10), z.literal(10)]) })).max(40).default([]),
});
export const emptyCreationState = () => creationStateSchema.parse({});
export type DancingItem = NonNullable<z.infer<typeof creationStateSchema>['dancing']>;
export const dancingIncapacitated = (item: DancingItem) => item.conditions.some((condition) => ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].includes(condition));
export const dancingCannotMove = (item: DancingItem) => item.conditions.some((condition) => ['grappled', 'restrained', 'paralyzed', 'petrified', 'stunned', 'unconscious'].includes(condition));
export function reconcileCreation(combat: CombatState, dead: boolean) {
  const state = combat.classState.bard.creation, item = state.dancing;
  if (item && (dead || (item.sourceItemId && !state.items.some((entry) => entry.id === item.sourceItemId)))) state.dancing = null;
  if (state.dancing && (dancingIncapacitated(state.dancing) || dancingCannotMove(state.dancing))) state.dancing.dodging = false;
}
export function advanceCreationTime(combat: CombatState, seconds: number) {
  const state = combat.classState.bard.creation;
  state.items = state.items.filter((item) => (item.secondsLeft -= seconds) > 0);
  if (state.dancing && (state.dancing.secondsLeft -= seconds) <= 0) state.dancing = null;
  if (seconds >= 60) state.dance = [];
  reconcileCreation(combat, false);
}
export function closeDancingReaction(combat: CombatState) {
  const item = combat.classState.bard.creation.dancing;
  if (item?.attack?.reaction && !item.attack.damageDone) item.attack = null;
}
export function creationTurnBoundary(combat: CombatState, startingOwn: boolean) {
  const state = combat.classState.bard.creation;
  state.dance = [];
  if (!state.dancing) return;
  state.dancing.attack = null;
  state.dancing.phase = !startingOwn && combat.classState.ownTurn ? 'available' : 'waiting';
  if (startingOwn) state.dancing.order = { action: 'dodge', detail: '' };
}
