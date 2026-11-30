import {z} from 'zod';
import {spellCastRecordSchema} from './spell-cast-state.js';
export const healingHitDieSize = z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]);
export const WITHER_AND_BLOOM = 'wither-and-bloom';
export const spellHealingSchema=z.array(z.object({
 sharedDice:z.boolean().default(false),maxTargets:z.number().int().min(1).max(6).default(1),
 cast:spellCastRecordSchema,count:z.number().int().min(1).max(9),sides:z.union([z.literal(4),z.literal(8)]).nullable(),bonus:z.number().int(),
 targets:z.array(z.object({name:z.string().max(100),roll:z.object({id:z.string().uuid(),turn:z.number().int(),windowOpen:z.boolean().default(true),rerolled:z.array(z.number().int()).default([]),original:z.array(z.number().int()),values:z.array(z.number().int()),total:z.number().int().min(0),manual:z.boolean(),empowered:z.boolean(),applied:z.boolean(),
   hitDice: z.object({sides: z.array(healingHitDieSize).min(1).max(8), self: z.boolean(),
     pools: z.array(z.string().max(160)).max(8).optional(), formId: z.string().max(160).nullable().optional(),
     restored: z.number().int().nonnegative().optional()}).optional(),
 }).nullable()})).min(0).max(6),
})).max(40).default([]);
