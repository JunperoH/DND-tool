import {favoredAttackEvidenceSchema} from './sorcerer-favored-state.js';
import { z } from 'zod';
import { geniusEvidenceSchema } from './artificer-state.js';
export const concentrationCheckSchema = z.object({
  id: z.string().min(1).max(170), sourceId: z.string().min(1).max(170),
  focus: z.string(), castId: z.string().nullable(), spell: z.boolean(),
  damage: z.number().int().positive(), dc: z.number().int().min(10),
  status: z.enum(['unrolled', 'decision', 'passed', 'failed', 'cancelled']),
  reason: z.string().default(''),
  rollIds: z.array(z.string().uuid()).max(5).default([]),
  rerolls: z.array(z.object({id: z.string().uuid(), ability: z.enum(['indomitable', 'diamond-soul']), dieIndex: z.number().int().min(0).max(1), oldDie: z.number().int().min(1).max(20), newDie: z.number().int().min(1).max(20)})).max(2).default([]),
  result: z.object({d20Minimum:z.number().int().min(1).max(20).optional(),restoreBalanceId:z.string().uuid().optional(),favoredByGods:favoredAttackEvidenceSchema.optional(),id: z.string().uuid(), dice: z.array(z.number().int().min(1).max(20)).min(1).max(2),
    mode: z.enum(['normal', 'advantage', 'disadvantage']), bonus: z.number().int(), total: z.number().int(), manual: z.boolean(),
    tableNaturalSave: z.literal(true).optional(),
    genius: geniusEvidenceSchema.optional(), mindSharpenerEligibleIds: z.array(z.string().uuid()).max(8).optional(),
    mindSharpener: z.object({infusionId: z.string().uuid(), itemKey: z.string().max(160), name: z.string().max(180), nameEn: z.string().max(180), chargesRemaining: z.number().int().min(0).max(3)}).optional()}).nullable().default(null),
});
export const concentrationChecksSchema = z.array(concentrationCheckSchema).max(40).default([]);
export const concentrationCheckSelections = [
  z.object({ability:z.literal('favored-concentration-save'),checkId:z.string().min(1).max(170),resultId:z.string().uuid(),stillResolving:z.literal(true),rolls:z.tuple([z.number().int().min(1).max(4),z.number().int().min(1).max(4)]).optional()}),
  z.object({ability: z.literal('mind-sharpener'), checkId: z.string().min(1).max(170), resultId: z.string().uuid(), infusionId: z.string().uuid(), stillResolving: z.literal(true)}),
  z.object({ability: z.literal('roll-concentration-save'), restoreBalance:z.object({visible:z.literal(true)}).optional(), checkId: z.string().min(1).max(170),
    mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'),
    rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(), genius: z.boolean().default(false)}),
  z.object({ability: z.literal('genius-concentration-save'), checkId: z.string().min(1).max(170), resultId: z.string().uuid(), stillResolving: z.literal(true)}),
  z.object({ability: z.literal('reroll-concentration-save'), checkId: z.string().min(1).max(170), resultId: z.string().uuid(),
    method: z.enum(['indomitable', 'diamond-soul']), dieIndex: z.number().int().min(0).max(1).default(0), roll: z.number().int().min(1).max(20).optional(), acceptNewResult: z.literal(true)}),
  z.object({ability: z.literal('end-concentration-check'), checkId: z.string().min(1).max(170), endConcentration: z.literal(true)}),
] as const;
