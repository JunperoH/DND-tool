import { z } from 'zod';
export const ARCANE_RECOVERY='arcane-recovery';
export const arcaneRecoveryChoiceSchema=z.object({studiedSpellbook:z.literal(true),slots:z.array(z.object({pool:z.enum(['regular','created']),level:z.number().int().min(1).max(5),count:z.number().int().min(1).max(20)})).min(1).max(10)});
export type ArcaneRecoveryChoice=z.infer<typeof arcaneRecoveryChoiceSchema>;
export const wizardStateSchema=z.object({day:z.number().int().positive().default(1),arcaneUsedDay:z.number().int().positive().nullable().default(null),recoveries:z.array(z.object({id:z.string().uuid(),day:z.number().int().positive(),wizardLevel:z.number().int().min(1).max(20),budget:z.number().int().min(1).max(10),spent:z.number().int().min(1).max(10),slots:arcaneRecoveryChoiceSchema.shape.slots,at:z.string().datetime()})).max(20).default([])}).default({day:1,arcaneUsedDay:null,recoveries:[]});
export const wizardSelectionSchemas=[z.object({ability:z.literal('wizard-new-day'),expectedDay:z.number().int().positive(),newDayStarted:z.literal(true)})] as const;
