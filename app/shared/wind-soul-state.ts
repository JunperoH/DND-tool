import {z} from 'zod';
export const windSoulState=z.object({used:z.boolean(),share:z.object({at:z.string().datetime(),remaining:z.number().int().min(0).max(3600),limit:z.number().int().nonnegative(),targets:z.array(z.string().trim().min(1).max(100)).max(30)}).nullable()});
export const windSoulTime=z.object({ability:z.literal('wind-soul-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)});
