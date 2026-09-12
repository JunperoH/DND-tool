import { setConcentration } from './concentration.js';
import { z } from 'zod';
import type { CombatState } from './combat.js';

export const MAJESTY_FOCUS = 'feature:bard:mantle-of-majesty';
const target = z.string().trim().min(1).max(100);
export const glamourStateSchema = z.object({
  inspiration: z.object({ id: z.string().uuid(), hp: z.number().int().min(5).max(14), open: z.boolean(),
    targets: z.array(z.object({ name: target, self: z.boolean(), accepted: z.boolean(), movement: z.enum(['pending', 'moved', 'declined']) })).min(1).max(20),
  }).nullable().default(null),
  enthralled: z.array(z.object({ id: z.string().uuid(), target, dc: z.number().int(), pending: z.boolean(), secondsLeft: z.number().int().min(1).max(3600) })).max(40).default([]),
  majestySeconds: z.number().int().min(0).max(60).default(0),
  commands: z.array(z.object({ id: z.string().uuid(), target, word: target, dc: z.number().int(), pending: z.boolean(), automatic: z.boolean(), disadvantage: z.boolean(), secondsLeft: z.number().int().min(1).max(6) })).max(40).default([]),
  unbreakableSeconds: z.number().int().min(0).max(60).default(0),
  attackers: z.array(z.object({ id: z.string().uuid(), target, dc: z.number().int(), result: z.enum(['pending', 'passed', 'failed']) })).max(40).default([]),
  vulnerable: z.array(z.object({ target, stage: z.enum(['next', 'current']) })).max(40).default([]),
});
export const emptyGlamourState = () => glamourStateSchema.parse({});
export function closeGlamourMovement(combat: CombatState) {
  const gift = combat.classState.bard.glamour.inspiration;
  if (gift) { gift.open = false; for (const target of gift.targets) if (target.movement === 'pending') target.movement = 'declined'; }
}
export function reconcileGlamourConcentration(combat: CombatState, incapacitated: boolean) {
  const state = combat.classState.bard.glamour;
  if (incapacitated || combat.concentration !== MAJESTY_FOCUS) state.majestySeconds = 0;
  if (!state.majestySeconds && combat.concentration === MAJESTY_FOCUS) setConcentration(combat, '');
  if (incapacitated) state.unbreakableSeconds = 0;
  if (!state.unbreakableSeconds) state.attackers = state.attackers.filter((entry) => entry.result !== 'pending');
}
export function advanceGlamourTime(combat: CombatState, seconds: number) {
  const state = combat.classState.bard.glamour;
  state.enthralled = state.enthralled.filter((entry) => (entry.secondsLeft -= seconds) > 0);
  state.commands = state.commands.filter((entry) => (entry.secondsLeft -= seconds) > 0);
  state.majestySeconds = Math.max(0, state.majestySeconds - seconds);
  state.unbreakableSeconds = Math.max(0, state.unbreakableSeconds - seconds);
  // Outside combat, at least a minute also passes the next-turn save penalty.
  if (seconds >= 60) { state.vulnerable = []; state.attackers = []; }
  reconcileGlamourConcentration(combat, false);
}
