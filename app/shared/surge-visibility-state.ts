import {z} from 'zod';
/** A visual observation, not a grant of blindsight or permission to see through fog. */
export const surgeVisualEvidenceSchema=z.object({
 observerId:z.number().int().positive(),revision:z.number().int().min(0),
 target:z.string().trim().min(1).max(160),targetInvisible:z.boolean(),
 otherObstruction:z.boolean(),surgeSightSourceId:z.string().uuid().optional(),
 fog:z.array(z.object({castId:z.string().uuid(),location:z.string().min(1).max(160),
  relation:z.enum(['clear','observer-inside','target-inside','crosses','unknown'])})).max(40),
}).strict();
export type SurgeVisualEvidence=z.infer<typeof surgeVisualEvidenceSchema>;
