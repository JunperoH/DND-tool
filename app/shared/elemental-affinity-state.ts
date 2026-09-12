import {z} from 'zod';
export const affinitySourceSchema=z.object({ancestorId:z.string(),type:z.enum(['acid','cold','fire','lightning','poison']),bonus:z.number().int()});
export const affinityChoiceSchema=z.object({partId:z.string().min(1).max(180),spellDamageNow:z.literal(true),resistance:z.boolean()});
export const affinityUseSchema=affinitySourceSchema.extend({index:z.number().int(),damageId:z.string().uuid(),partId:z.string(),resistance:z.boolean()});
export const affinityResistanceSchema=z.object({castId:z.string().uuid(),type:affinitySourceSchema.shape.type,remainingSeconds:z.number().int().min(0).max(3600)});

export const affinityTimeSchema=z.object({ability:z.literal('advance-affinity-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)});
