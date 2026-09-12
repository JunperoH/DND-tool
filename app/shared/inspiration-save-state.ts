import {z} from 'zod';
export const inspirationSaveLink=z.object({characterId:z.number().int().positive(),revision:z.number().int().nonnegative(),castId:z.string().uuid(),rollId:z.string().uuid()});
export const inspirationSaveEvidence=z.object({sourceCharacterId:z.number().int().positive(),sourceName:z.string(),grantId:z.string().uuid(),useId:z.string().uuid(),sourceRollId:z.string().uuid(),
 sides:z.union([z.literal(6),z.literal(8),z.literal(10),z.literal(12)]),die:z.number().int().min(1).max(12),unfailing:z.boolean(),moteHp:z.number().int().nonnegative(),moteChoice:z.enum(['keep','replace']).optional(),
 outcome:z.enum(['pending','consumed','retained']).default('pending')});
