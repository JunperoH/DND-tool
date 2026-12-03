import { z } from 'zod';
import type { CombatState } from './combat.js';
import { spellCastRecordSchema } from './spell-cast-state.js';
import { faithfulHoundPasswordSchema } from './spell-faithful-hound-options.js';

const name = z.string().trim().min(1).max(100);
export const faithfulHoundSize = z.enum(['tiny','small','medium','large','huge','gargantuan']);
export const faithfulHoundMode = z.enum(['normal','advantage','disadvantage']);
export const faithfulHoundOutcome = z.enum(['hit','miss','critical']);
export const faithfulHoundEnd = z.enum(['elapsed','too-far','dismissed','dispelled']);
const roll = z.object({
  id: z.string().uuid(),
  turn: z.number().int().positive(),
  target: name,
  mode: faithfulHoundMode,
  dice: z.array(z.number().int().min(1).max(20)).min(1).max(2),
  total: z.number().int(),
  armorClass: z.number().int().min(1).max(100).optional(),
  outcome: z.union([z.literal('pending'), faithfulHoundOutcome]),
  damage: z.object({
    id: z.string().uuid(), dice: z.array(z.number().int().min(1).max(8)).min(4).max(8),
    total: z.number().int().min(4).max(64), maximized: z.boolean().default(false),
    applied: z.object({
      resistant: z.boolean(), vulnerable: z.boolean(), immune: z.boolean(),
      reduction: z.number().int().min(0).max(128), total: z.number().int().min(0).max(128),
    }).optional(),
  }).optional(),
});

export const spellFaithfulHoundsSchema = z.array(z.object({
  cast: spellCastRecordSchema,
  location: z.string().trim().min(1).max(120),
  password: faithfulHoundPasswordSchema.optional(),
  attackBonus: z.number().int(),
  seconds: z.number().int().min(0).max(57600),
  ended: faithfulHoundEnd.optional(),
  casterDistance: z.number().int().min(0).max(100000).optional(),
  biteTurn: z.number().int().positive().optional(),
  trackedWindowTurn: z.number().int().positive().optional(),
  skippedTurn: z.number().int().positive().optional(),
  lastBite: roll.optional(),
  latestEntry: z.object({
    target: name, size: faithfulHoundSize, result: z.enum(['barked','password','tiny']),
  }).optional(),
})).default([]);
export type SpellFaithfulHound = z.infer<typeof spellFaithfulHoundsSchema>[number];

export function faithfulHoundPending(record: SpellFaithfulHound, tabletop = false) {
  const bite = record.lastBite;
  return !!bite && bite.outcome !== 'miss' && (tabletop ? !bite.damage : !bite.damage?.applied);
}

export function endSpellFaithfulHound(combat: CombatState, record: SpellFaithfulHound, reason: z.infer<typeof faithfulHoundEnd>) {
  record.seconds = 0;
  record.ended = reason;
  record.biteTurn = undefined;
  const glyph = combat.classState.spellGlyphs.find(entry => entry.state.phase === 'triggered' && entry.state.released?.id === record.cast.id);
  if (glyph?.state.phase === 'triggered') glyph.state.remainingSeconds = 0;
}

export function advanceSpellFaithfulHoundTime(combat: CombatState, seconds: number) {
  for (const record of combat.classState.spellFaithfulHounds) {
    if (record.ended) continue;
    if (seconds >= record.seconds) endSpellFaithfulHound(combat, record, 'elapsed');
    else record.seconds -= seconds;
  }
}

export function spellFaithfulHoundTurnStart(combat: CombatState) {
  for (const record of combat.classState.spellFaithfulHounds) {
    if (record.ended) continue;
    record.biteTurn = (record.biteTurn ?? 0) + 1;
    record.trackedWindowTurn = combat.turnMode === 'tracked' ? combat.classState.turn : undefined;
  }
}
