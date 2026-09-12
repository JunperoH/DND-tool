import {z} from 'zod';
export const bastionDice=z.object({wardId:z.string().uuid(),count:z.number().int().min(1).max(5),rolls:z.array(z.number().int().min(1).max(8)).min(1).max(5).optional()});
export const bastionCreate=z.object({ability:z.literal('bastion-of-law'),points:z.number().int().min(1).max(5),target:z.enum(['self','other']),name:z.string().trim().min(1).max(100),feet:z.number().min(0).max(30),visible:z.boolean().default(false),source:z.enum(['normal','surge']).default('normal')});
export const bastionExternal=z.object({ability:z.literal('bastion-external'),...bastionDice.shape,damageTaken:z.literal(true)});
export const bastionState=z.object({id:z.string().uuid(),at:z.string().datetime(),target:z.enum(['self','other']),name:z.string().min(1).max(100),remaining:z.number().int().min(0).max(5),points:z.number().int().min(1).max(5),last:z.object({id:z.string().uuid(),dice:z.array(z.number().int().min(1).max(8)).min(1).max(5),total:z.number().int().min(1).max(40)}).optional()});
