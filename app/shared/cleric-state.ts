import { z } from 'zod';
import type { CombatState } from './combat.js';
import { clericDomainStateSchema, emptyClericDomainState } from './cleric-domain-state.js';
import { clericBattleStateSchema, emptyClericBattleState } from './cleric-battle-state.js';

export const channelAreaKind = z.enum(['turn-undead', 'radiance-dawn', 'charm-animals', 'orders-demand']);
export const clericStateSchema = z.object({
  battle: clericBattleStateSchema.default(emptyClericBattleState),
  domains: clericDomainStateSchema.default(emptyClericDomainState),
  areas: z.array(z.object({
    friendlyTo: z.array(z.string().min(1).max(100)).max(40).default([]),
    id: z.string().uuid(), ability: channelAreaKind, dc: z.number().int(), damage: z.number().int().min(0),
    destroyCR: z.number().min(0).nullable(), secondsLeft: z.number().int().min(0).max(60), ownEndsLeft: z.number().int().min(0).max(2),
    targets: z.array(z.object({
      name: z.string().min(1).max(100), creature: z.enum(['undead', 'beast', 'plant', 'other']), cr: z.number().min(0).max(100).nullable(),
      save: z.enum(['pending', 'passed', 'failed', 'immune']), saveTotal: z.number().int().nullable(),
      outcome: z.enum(['pending', 'none', 'turned', 'destroyed', 'charmed', 'damage', 'ended']),
      damage: z.number().int().min(0), applied: z.boolean(), dropped: z.boolean(),
    })).max(40),
  })).max(20).default([]),
  healing: z.array(z.object({
    id: z.string().uuid(), ability: z.enum(['preserve-life', 'balm-peace']),
    targets: z.array(z.object({name: z.string().min(1).max(100), self: z.boolean(), amount: z.number().int().min(0), applied: z.boolean()})).min(1).max(40),
  })).max(20).default([]),
  intervention: z.object({
    waitForRest: z.boolean().default(false), secondsLeft: z.number().int().min(0).max(604800).default(0),
    attempt: z.object({ id: z.string().uuid(), request: z.string().max(300), success: z.boolean(), roll: z.number().int().min(1).max(100).nullable(),
      level: z.number().int().min(10).max(20), ruling: z.string().max(500).nullable() }).nullable().default(null),
  }).default(() => ({waitForRest:false, secondsLeft:0, attempt:null})),
});
export const emptyClericState = () => clericStateSchema.parse({});
export type ChannelArea = z.infer<typeof clericStateSchema>['areas'][number];

function expire(area: ChannelArea) {
  if (area.secondsLeft > 0) return;
  for (const target of area.targets) if (['pending', 'turned', 'charmed'].includes(target.outcome)) target.outcome = 'ended';
}
export function advanceClericTime(combat: CombatState, seconds: number) {
  const state = combat.classState.cleric;
  for (const grave of state.domains.graves) if (grave.status === 'active') {
    grave.secondsLeft = Math.max(0, grave.secondsLeft - seconds);
    if (!grave.secondsLeft) grave.status = 'expired';
  }
  state.intervention.secondsLeft = Math.max(0, state.intervention.secondsLeft - seconds);
  for (const area of state.areas) {
    // Radiance is already dealt by the action; its pending save receipts do not expire.
    if (area.ability === 'radiance-dawn') continue;
    area.secondsLeft = Math.max(0, area.secondsLeft - seconds); expire(area);
  }
}
export function clericOwnTurnEnd(combat: CombatState) {
  for (const grave of combat.classState.cleric.domains.graves) if (grave.status === 'active' && --grave.ownEndsLeft <= 0) {
    grave.secondsLeft = 0; grave.status = 'expired';
  }
  for (const area of combat.classState.cleric.areas) if (area.ability === 'orders-demand' && area.ownEndsLeft > 0) {
    if (--area.ownEndsLeft === 0) area.secondsLeft = 0;
    expire(area);
  }
}
