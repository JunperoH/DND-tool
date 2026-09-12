import { z } from 'zod';
import { wizardRitualRecordSchema } from './wizard-ritual-state.js';
import { artificerFocusSchema, artificerFocusReceiptSchema } from './artificer-focus-state.js';
export const artificerRitualRecordSchema = wizardRitualRecordSchema.omit({materials: true}).extend({
  focus: artificerFocusReceiptSchema,
  materialFingerprints: z.array(z.object({itemKey: z.string(), fingerprint: z.string()})).max(8).default([]),
  consumedBy: z.string().uuid().nullable().default(null), consumedAt: z.string().datetime().nullable().default(null),
});
export const artificerRitualsSchema = z.array(artificerRitualRecordSchema).max(20).default([]);
export type ArtificerRitual = z.infer<typeof artificerRitualRecordSchema>;
export const artificerRitualSelections = [
  z.object({ability: z.literal('start-artificer-ritual'), spellId: z.string().min(1).max(160), focus: artificerFocusSchema, componentsReady: z.literal(true)}),
  z.object({ability: z.literal('advance-artificer-ritual'), ritualId: z.string().uuid(), seconds: z.number().int().min(1).max(86400), maintainedCasting: z.literal(true)}),
  z.object({ability: z.literal('finish-artificer-ritual'), ritualId: z.string().uuid(), maintainedCasting: z.literal(true)}),
  z.object({ability: z.literal('cancel-artificer-ritual'), ritualId: z.string().uuid()}),
  z.object({ability: z.literal('consume-artificer-ritual-materials'), ritualId: z.string().uuid(), actuallyConsumed: z.literal(true)}),
  z.object({ability: z.literal('record-artificer-ritual-effect'), ritualId: z.string().uuid(), target: z.string().trim().min(1).max(100), effect: z.string().trim().min(1).max(1000), appliedOnTarget: z.literal(true)}),
] as const;
