import {z} from 'zod';
export const dragonInteractionSchema=z.object({target:z.string().trim().min(1).max(100),dragon:z.literal(true)});
export const dragonCheckEvidenceSchema=dragonInteractionSchema.extend({bonus:z.number().int(),proficient:z.boolean(),alreadyDoubled:z.boolean()});
