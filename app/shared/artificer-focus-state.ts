import { z } from 'zod';
export const artificerFocusSchema = z.object({
  itemKey: z.string().min(1).max(160), held: z.boolean(), worn: z.literal(true).optional(),
  materials: z.object({requirementsConfirmed: z.literal(true), items: z.array(z.object({itemKey: z.string().min(1).max(160), quantity: z.number().int().positive().max(1000000)})).min(1).max(8)}).optional(),
});
export type ArtificerFocusChoice = z.infer<typeof artificerFocusSchema>;
export const artificerFocusReceiptSchema = z.object({
  itemKey: z.string(), equipmentId: z.string(), name: z.string(), nameEn: z.string(),
  kind: z.enum(['tool', 'infusion', 'arcane-armor']), infusionId: z.string().uuid().nullable(), armorId: z.string().uuid().optional(), held: z.boolean(), worn: z.literal(true).optional(),
  materials: z.object({requirement: z.string(), requirementZh: z.string(), consumed: z.boolean(), requirementsConfirmed: z.literal(true),
    items: z.array(z.object({itemKey: z.string(), quantity: z.number().int().positive(), name: z.string(), nameEn: z.string()})).min(1).max(8)}).optional(),
});
