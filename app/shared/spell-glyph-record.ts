import { z } from 'zod';
import { spellCastRecordSchema } from './spell-cast-state.js';
import { glyphInscriptionSchema, storedGlyphSpellSchema } from './spell-glyph-state.js';
import { glyphFormationSchema, glyphPlacementKind } from './spell-glyph-placement.js';

export const spellGlyphRecordSchema = z.object({
  cast: spellCastRecordSchema,
  inscription: glyphInscriptionSchema,
  savedSpell: storedGlyphSpellSchema.optional(),
  state: z.discriminatedUnion('phase', [
    z.object({phase: z.literal('inscribed')}),
    z.object({phase: z.literal('awaiting-placement'), target: z.string().trim().min(1).max(100),
      kind: glyphPlacementKind, formation: glyphFormationSchema.optional()}),
    z.object({phase: z.literal('triggered'), target: z.string().trim().min(1).max(100), released: spellCastRecordSchema.optional(),
      remainingSeconds: z.number().int().nonnegative().optional()}),
    z.object({phase: z.literal('ended'), reason: z.enum(['moved', 'dispelled'])}),
  ]),
});
export const spellGlyphsSchema = z.array(spellGlyphRecordSchema).max(40).default([]);
