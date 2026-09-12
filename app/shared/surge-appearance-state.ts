import {z} from 'zod';
import type {CombatState} from './combat.js';
export const appearanceKinds=['beard','blue','hair'] as const;
export const appearanceLabels={beard:['长出羽毛胡须，打喷嚏时羽毛迸散','A feather beard grows; sneezing makes the feathers explode from your face'],blue:['皮肤变成鲜艳蓝色，可由解除诅咒结束','Vibrant blue skin; Remove Curse can end it'],hair:['头发脱落，会在24小时内长回','Hair falls out and grows back within 24 hours']} as const;
export const appearanceReasons={beard:'sneezed',blue:'remove-curse',hair:'regrown'} as const;
const effect=z.object({sourceId:z.string().uuid(),active:z.boolean(),seconds:z.number().int().min(0).max(86400).nullable(),ended:z.object({reason:z.enum(['sneezed','remove-curse','regrown']),at:z.string().datetime()}).optional()});
export const surgeAppearance=z.object({beard:effect.optional(),blue:effect.optional(),hair:effect.optional()});
export const appearanceEndSelection=z.object({ability:z.literal('wild-surge-appearance-end'),kind:z.enum(appearanceKinds),sourceId:z.string().uuid(),reason:z.enum(['sneezed','remove-curse','regrown']),resolvedAtTable:z.literal(true)});
export function appearanceForRoll(roll:number){return roll===17||roll===18?'beard':roll===23||roll===24?'blue':roll===55||roll===56?'hair':undefined;}
export function advanceAppearance(combat:CombatState,seconds:number){const hair=combat.classState.sorcerer.surge?.appearance?.hair;if(hair?.active&&hair.seconds!==null){hair.seconds=Math.max(0,hair.seconds-seconds);if(hair.seconds===0){hair.active=false;hair.ended={reason:'regrown',at:new Date().toISOString()};}}}
