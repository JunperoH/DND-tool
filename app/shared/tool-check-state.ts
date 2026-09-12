import { z } from 'zod';
export const TOOL_EXPERTISE = 'artificer--tool-expertise--lvl6';
export const toolCheckChoiceSchema = z.object({itemKey: z.string().min(1).max(160), usable: z.literal(true)});
export const toolCheckEvidenceSchema = z.object({
  itemKey: z.string(), equipmentId: z.string(), name: z.string(), nameEn: z.string(),
  proficient: z.boolean(), proficiency: z.number().int(), multiplier: z.number().min(0).max(2),
  contribution: z.number().int(), expertiseSources: z.array(z.string()).max(20), usable: z.literal(true),
});
export type ToolCheckChoice = z.infer<typeof toolCheckChoiceSchema>;
