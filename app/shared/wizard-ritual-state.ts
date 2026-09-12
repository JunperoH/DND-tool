import { ritualMaterialChoiceSchema,ritualMaterialRecordSchema } from './ritual-material-state.js';
import { z } from 'zod';
export const wizardRitualRecordSchema=z.object({
 id:z.string().uuid(),spellId:z.string().min(1).max(160),name:z.string(),nameEn:z.string(),level:z.number().int().min(1).max(9),
 startedAt:z.string().datetime(),seconds:z.number().int().min(600).max(86400),elapsed:z.number().int().min(0).max(1000000000),
 status:z.enum(['casting','interrupted','completed']),reason:z.string().default(''),castId:z.string().uuid().nullable().default(null),
 materials:ritualMaterialRecordSchema.optional(),
 target:z.string().max(100).default(''),effect:z.string().max(1000).default(''),
});
export const wizardRitualsSchema=z.array(wizardRitualRecordSchema).max(20).default([]);
export const wizardRitualSelections=[
 z.object({ability:z.literal('consume-wizard-ritual-materials'),ritualId:z.string().uuid(),actuallyConsumed:z.literal(true),materials:ritualMaterialChoiceSchema.optional()}),
 z.object({ability:z.literal('start-wizard-ritual'),spellId:z.string().min(1).max(160),bookAndComponents:z.literal(true),materials:ritualMaterialChoiceSchema.optional()}),
 z.object({ability:z.literal('finish-wizard-ritual'),ritualId:z.string().uuid(),maintainedCasting:z.literal(true),materials:ritualMaterialChoiceSchema.optional()}),
 z.object({ability:z.literal('cancel-wizard-ritual'),ritualId:z.string().uuid()}),
 z.object({ability:z.literal('record-wizard-ritual-effect'),ritualId:z.string().uuid(),target:z.string().trim().min(1).max(100),effect:z.string().trim().min(1).max(1000),appliedOnTarget:z.literal(true)}),
] as const;
export const wizardRitualReceiptSchema=z.object({castingId:z.string().uuid(),seconds:z.number().int().min(600).max(86400),source:z.enum(['wizard','artificer'])});
