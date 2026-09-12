import {z} from 'zod';
export const saveSpellAdjustmentSchema=z.object({
 id:z.string().uuid(),rollId:z.string().uuid(),spellId:z.enum(['bless','bane','resistance']),
 caster:z.string().trim().min(1).max(100),source:z.string().trim().min(1).max(100),
 die:z.number().int().min(1).max(4),adjustment:z.number().int().min(-4).max(4),sourceEnded:z.boolean(),
});
export const polymorphSpellAdjustment=z.object({
 ability:z.literal('wild-surge-polymorph-save-spell'),castId:z.string().uuid(),rollId:z.string().uuid(),
 spellId:z.enum(['bless','bane','resistance']),caster:z.string().trim().min(1).max(100),source:z.string().trim().min(1).max(100),
 activeDuringSave:z.literal(true),concentrationConfirmed:z.literal(true),resistanceUnused:z.literal(true).optional(),
 roll:z.number().int().min(1).max(4).optional(),
});
