import { activeDruidBodyId } from './druid-body.js';
import { z } from 'zod';
import type { CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';

export const inkCloudSchema = z.object({ id: z.string().uuid(), shapeId: z.string().uuid(), formId: z.string(),
  location: z.string().trim().min(1).max(100), radius: z.union([z.literal(5), z.literal(20)]), remainingSeconds: z.number().int().min(0).max(60),
  active: z.boolean(), reason: z.string().default(''), applied: z.boolean().default(false), dashTurn: z.number().int().positive(), dashUsed: z.boolean().default(false) });
export const bloodDrainSchema = z.object({ id: z.string().uuid(), shapeId: z.string().uuid(), target: z.string().trim().min(1).max(100),
  attached: z.boolean(), reason: z.string().default(''), drained: z.number().int().nonnegative().default(0), applied: z.boolean().default(false),
  pendingTurns: z.array(z.number().int().positive()).max(40).default([]), lastTickTurn: z.number().int().nonnegative().default(0),
  result: z.object({ id: z.string().uuid(), die: z.number().int().min(1).max(4), total: z.number().int().min(4).max(7), applied: z.boolean() }).nullable().default(null) });

export function advanceDruidTraitTime(combat: CombatState, seconds: number) {
  const druid = combat.classState.druid;
  for (const ink of druid.inkClouds) if (ink.active) {
    ink.remainingSeconds = Math.max(0, ink.remainingSeconds - seconds);
    if (!ink.remainingSeconds) { ink.active = false; ink.reason = 'expired'; ink.applied = false; }
  }
  if (druid.shape?.freeze) {
    druid.shape.freeze.seconds = Math.max(0, druid.shape.freeze.seconds - seconds);
    if (!druid.shape.freeze.seconds) druid.shape.freeze = null;
  }
}
export function reconcileDruidTraits(combat: CombatState) {
  for (const drain of combat.classState.druid.drains) if (drain.attached && drain.shapeId !== activeDruidBodyId(combat)) {
    drain.attached = false; drain.reason = 'form-ended'; drain.applied = false;
  }
}
export function druidTraitTurnStart(combat: CombatState) {
  for (const drain of combat.classState.druid.drains) {
    if (!drain.attached || drain.shapeId !== activeDruidBodyId(combat) || drain.lastTickTurn === combat.classState.turn) continue;
    if (drain.pendingTurns.length >= 40) throw new CharacterRuntimeError('Resolve pending blood loss before advancing another turn');
    drain.pendingTurns.push(combat.classState.turn); drain.lastTickTurn = combat.classState.turn;
  }
}
