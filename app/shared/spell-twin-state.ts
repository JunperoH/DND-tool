import { z } from 'zod';
import { spellCastRecordSchema } from './spell-cast-state.js';

export const spellTwinSessionsSchema = z.array(z.object({
  cast: spellCastRecordSchema,
  targets: z.array(z.object({ name: z.string().min(1).max(100), applied: z.boolean().default(false), note: z.string().max(500).default('') })).length(2),
})).max(40).default([]);
export type SpellTwinSession = z.infer<typeof spellTwinSessionsSchema>[number];
