import { z } from 'zod';
import { enemyTargetSchema,enemyEvidenceSchema } from './ranger-enemy-state.js';
export const FOE_SLAYER='foe-slayer';
export const foeSlayerChoiceSchema=z.discriminatedUnion('source',[
 z.object({source:z.literal('enemy'),enemy:enemyTargetSchema,beforeEffects:z.literal(true)}),
 z.object({source:z.literal('mark'),beforeEffects:z.literal(true)}),
]);
export const foeSlayerEvidenceSchema=z.object({spell:z.object({castId:z.string().uuid(),index:z.number().int().min(0).max(19)}).optional(),turn:z.number().int().positive(),kind:z.enum(['attack','damage']),bonus:z.number().int(),target:z.string().min(1).max(100),timing:z.enum(['before','after']),enemy:enemyEvidenceSchema.optional(),markId:z.string().uuid().optional(),originalTotal:z.number().int().optional()});
export type FoeSlayerChoice=z.infer<typeof foeSlayerChoiceSchema>;
export type FoeSlayerEvidence=z.infer<typeof foeSlayerEvidenceSchema>;
export const foeSlayerSelectionSchemas=[
 z.object({ability:z.literal('foe-slayer-after'),rollId:z.string().uuid(),choice:foeSlayerChoiceSchema}),
 z.object({ability:z.literal('close-foe-slayer-roll'),rollId:z.string().uuid(),effectsApplied:z.literal(true)}),
] as const;

export const foeSlayerSpellSourceSchema=z.object({castId:z.string().uuid(),index:z.number().int().min(0).max(19),rollId:z.string().uuid(),revision:z.number().int().positive().optional()});
export type FoeSlayerSpellSource=z.infer<typeof foeSlayerSpellSourceSchema>;
