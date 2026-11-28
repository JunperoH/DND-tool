import { z } from 'zod';

export const SORCERER_SPELL_UNLOCKS = [1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17] as const;
const spell = z.string().min(1).max(160);
export const sorcererLearningRepairSchema = z.object({
  expectedRevision: z.number().int().positive(),
  selections: z.record(spell, z.string().min(1).max(160).nullable()),
});
export type SorcererLearningRepair = z.infer<typeof sorcererLearningRepairSchema>;
export const sorcererLearningSchema = z.object({
  level: z.number().int().min(0).max(20), highestLevel: z.number().int().min(1).max(20),
  slots: z.array(z.object({ spell: spell.nullable(), trainedAt: z.number().int().min(1).max(20) })).max(15),
  divine: z.object({ spell: spell.nullable(), trainedAt: z.number().int().min(1).max(20) }).nullable(),
  pendingLevels: z.array(z.number().int().min(2).max(20)).max(19),
  replacedLevels: z.array(z.number().int().min(2).max(20)).max(19),
  review: z.array(z.string()).max(100),
  changes: z.array(z.object({ at: z.string(), level: z.number().int(), learned: z.array(spell), forgotten: z.array(spell), replacedLevels: z.array(z.number().int()) })).max(40),
}).nullable().default(null);
export type SorcererLearning = NonNullable<z.infer<typeof sorcererLearningSchema>>;
