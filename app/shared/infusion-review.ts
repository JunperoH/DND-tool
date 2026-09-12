import { z } from 'zod';

export interface InfusionReviewOption {
  key: string; id: string; name: string; nameEn: string; eligible: boolean;
  parent: string | null; minLevel: number;
}
export interface InfusionReview {
  revision: number; required: boolean; level: number; maximum: number;
  issues: Array<{ zh: string; en: string }>;
  options: InfusionReviewOption[];
}
export interface InfusionRepairPreview {
  removed: Array<{ name: string; nameEn: string }>;
  ended: Array<{ id: string; name: string; nameEn: string }>;
}
export const infusionReviewSelectionSchema = z.object({
  expectedRevision: z.number().int().positive(),
  keep: z.array(z.string().min(1).max(600)).max(100),
}).strict();
export const infusionRepairSchema = infusionReviewSelectionSchema.extend({
  requestId: z.string().uuid(), confirmed: z.literal(true),
  endedIds: z.array(z.string().uuid()).max(8),
}).strict();
export type InfusionRepair = z.infer<typeof infusionRepairSchema>;
