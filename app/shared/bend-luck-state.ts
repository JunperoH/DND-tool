import {surgeVisualEvidenceSchema} from './surge-visibility-state.js';
import {surgeSightChoice} from './surge-sight-state.js';
import {z} from 'zod';
export const bendLuckTargetSave=z.object({characterId:z.number().int().positive(),revision:z.number().int().nonnegative(),castId:z.string().uuid(),rollId:z.string().uuid()});
const kind=z.enum(['attack','ability-check','saving-throw']);
export const bendLuckSelections=[
 z.object({ability:z.literal('bend-luck'),targetSave:bendLuckTargetSave.optional(),visual:surgeVisualEvidenceSchema.optional(),target:z.string().trim().min(1).max(100),kind,original:z.number().int().min(-1000).max(1000),direction:z.enum(['bonus','penalty']),surgeSight:surgeSightChoice.optional(),otherVisibleCreature:z.literal(true),beforeEffects:z.literal(true),targetNotCharmer:z.boolean().default(false),roll:z.number().int().min(1).max(4).optional()}),
 z.object({ability:z.literal('bend-luck-applied'),id:z.string().uuid(),appliedToRoll:z.literal(true)})
] as const;
export const bendLuckSchema=z.discriminatedUnion('ability',bendLuckSelections);
export type BendLuckSelection=z.input<typeof bendLuckSchema>;
export const isBendLuckSelection=(s:{ability:string}):s is BendLuckSelection=>bendLuckSelections.some(v=>v.shape.ability.value===s.ability);
export const bendLuckRecords=z.array(z.object({id:z.string().uuid(),at:z.string().datetime(),visual:surgeVisualEvidenceSchema.optional(),target:z.string().min(1).max(100),surgeSightSourceId:z.string().uuid().optional(),targetSave:bendLuckTargetSave.optional(),kind,original:z.number().int(),direction:z.enum(['bonus','penalty']),die:z.number().int().min(1).max(4),total:z.number().int(),manual:z.boolean(),applied:z.boolean()})).max(40);

export const bendLuckSaveEvidence=z.object({kind:z.literal('bend-luck'),sourceCharacterId:z.number().int().positive(),sourceName:z.string(),recordId:z.string().uuid(),sourceRollId:z.string().uuid(),die:z.number().int().min(1).max(4),direction:z.enum(['bonus','penalty']),adjustment:z.number().int()});
