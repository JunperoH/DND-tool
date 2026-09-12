import {z} from 'zod';
export const tempestuousChoiceSchema=z.object({timing:z.enum(['before','after']),feet:z.number().positive().max(10),route:z.string().trim().min(1).max(160),movementAvailable:z.literal(true)});
export type TempestuousChoice=z.infer<typeof tempestuousChoiceSchema>;

export const tempestuousAfterSchema=tempestuousChoiceSchema.omit({timing:true}).extend({ability:z.literal('tempestuous-after-cast'),castId:z.string().uuid(),immediatelyAfterCasting:z.literal(true)});
