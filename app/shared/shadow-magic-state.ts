import {z} from 'zod';
export const shadowDarknessTime=z.object({ability:z.literal('shadow-darkness-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)});
