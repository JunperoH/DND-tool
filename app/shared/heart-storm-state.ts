import {z} from 'zod';
export const stormType=z.enum(['lightning','thunder']);
export const heartStormTarget=z.object({name:z.string().trim().min(1).max(100),resistant:z.boolean().default(false),immune:z.boolean().default(false),vulnerable:z.boolean().default(false)});
export const heartStormChoice=z.object({triggerType:stormType,damageType:stormType,visibleWithin10:z.literal(true),targets:z.array(heartStormTarget).min(1).max(20)});
export const heartStormReceipt=heartStormChoice.extend({baseDamage:z.number().int().nonnegative(),targets:z.array(heartStormTarget.extend({damage:z.number().int().nonnegative()})).min(1).max(20)});
