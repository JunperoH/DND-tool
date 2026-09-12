import { z } from 'zod';
import { spellCastRecordSchema } from './spell-cast-state.js';

export const MARK_SPELLS = ['hex', 'hunters-mark'] as const;
export const isMarkSpell = (id: string): id is typeof MARK_SPELLS[number] => MARK_SPELLS.some(value => value === id);
export const markTargetChoiceSchema = z.object({
  target: z.string().trim().min(1).max(100), eligibleCreature: z.literal(true),
  // These spells do not deal damage when cast, but they still target a creature.
  respectsCharmed: z.boolean().default(false),
  hexAbility: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']).optional(),
});
export type MarkTargetChoice = z.input<typeof markTargetChoiceSchema>;
export const targetMarkSchema = z.object({
  cast: spellCastRecordSchema,
  target: z.string().trim().min(1).max(100),
  hexAbility: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']).nullable(),
  remainingSeconds: z.number().int().min(0).max(86400),
  state: z.enum(['active', 'down', 'ended']),
  downTurn: z.number().int().min(1).nullable(),
  endedReason: z.string().max(100).nullable(),
});
export type TargetMark = z.infer<typeof targetMarkSchema>;

/** Upcasting changes duration, not the extra damage die. Apply before Extended. */
export function markBaseSeconds(level: number) {
  if (!Number.isInteger(level) || level < 1 || level > 9) throw new Error('Invalid target mark spell level');
  return level >= 5 ? 86400 : level >= 3 ? 28800 : 3600;
}
export function markCastSeconds(level: number, extended: boolean) {
  return Math.min(86400, markBaseSeconds(level) * (extended ? 2 : 1));
}
