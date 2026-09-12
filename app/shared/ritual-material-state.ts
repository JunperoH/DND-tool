import { z } from 'zod';
export const ritualMaterialChoiceSchema=z.object({
 items:z.array(z.object({itemKey:z.string().min(1).max(160),quantity:z.number().int().min(1).max(1000000)})).min(1).max(8),
 requirementConfirmed:z.literal(true),
});
export type RitualMaterialChoice=z.infer<typeof ritualMaterialChoiceSchema>;
export const ritualMaterialRecordSchema=z.object({
 spellId:z.string(),minimumGp:z.number().int().positive(),requirement:z.string(),requirementEn:z.string(),
 items:z.array(z.object({itemKey:z.string(),quantity:z.number().int().positive(),name:z.string(),nameEn:z.string(),fingerprint:z.string()})).min(1).max(8),
 consumedBy:z.string().uuid().nullable().default(null),consumedAt:z.string().datetime().nullable().default(null),
});
