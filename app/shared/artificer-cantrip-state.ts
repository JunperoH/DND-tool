import { z } from 'zod';
const id = z.string().min(1).max(160);
export const ARTIFICER_CANTRIP_UNLOCKS = [1, 1, 10, 14] as const;
export const artificerCantripStateSchema = z.object({
  level: z.number().int().min(0).max(20), highestLevel: z.number().int().min(1).max(20),
  slots: z.array(id.nullable()).max(4), pendingLevels: z.array(z.number().int().min(2).max(20)).max(19),
  usedLevels: z.array(z.number().int().min(2).max(20)).max(19),
  review: z.array(id).max(1000).nullable(),
  changes: z.array(z.object({id: z.string().uuid(), at: z.string().datetime(), level: z.number().int().min(1).max(20),
    learned: z.array(id).max(4), forgotten: z.array(id).max(4), usedLevels: z.array(z.number().int()).max(4), repaired: z.boolean(), reviewedFrom: z.array(id).max(1000).optional()})).max(20),
}).nullable().default(null);
export type ArtificerCantrips = NonNullable<z.infer<typeof artificerCantripStateSchema>>;
export const artificerCantripSelectionSchema = z.object({ability: z.literal('learn-artificer-cantrips'), spells: z.array(id).max(4),
  expectedLevel: z.number().int().min(1).max(20), confirmed: z.literal(true)});
