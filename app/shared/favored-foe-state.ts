import { z } from 'zod';
export const favoredFoeChoiceSchema = z.object({
  mode: z.enum(['mark', 'damage']), markId: z.string().uuid().optional(),
  addDamage: z.boolean().default(true), firstHitThisTurn: z.boolean().default(false),
  replaceConcentration: z.boolean().default(false),
});
export type FavoredFoeChoice = z.input<typeof favoredFoeChoiceSchema>;
export const favoredFoeStateSchema = z.object({
  id: z.string().uuid(), target: z.string().min(1).max(100), remainingSeconds: z.number().int().min(0).max(60),
  state: z.enum(['active', 'ended']), endedReason: z.enum(['concentration-ended','duration-expired','source-removed','voluntary']).nullable(),
  firstDamageTurn: z.number().int().positive().nullable(),
});
export const favoredFoeEvidenceSchema = z.object({ id: z.string().uuid(), target: z.string().min(1).max(100), turn: z.number().int().positive(), marked: z.boolean(), damage: z.boolean(), die: z.union([z.literal(4), z.literal(6), z.literal(8)]) });
