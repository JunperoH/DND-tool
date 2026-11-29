import {dragonCheckEvidenceSchema} from './dragon-ancestor-state.js';
import { toolCheckEvidenceSchema } from './tool-check-state.js';
import { enemyEvidenceSchema } from './ranger-enemy-state.js';
import { z } from 'zod';
import { geniusEvidenceSchema } from './artificer-state.js';

export const CHECK_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export const CHECK_SKILLS = ['acrobatics', 'animal-handling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleight-of-hand', 'stealth', 'survival'] as const;
export const checkModeSchema = z.enum(['normal', 'advantage', 'disadvantage']);
export const checkDiceSchema = z.array(z.number().int().min(1).max(20)).min(1).max(2);
const result = z.object({ id: z.string().uuid(), dice: checkDiceSchema, total: z.number().int(), manual: z.boolean() });
export const markCheckEvidenceSchema = z.object({
  castId: z.string().uuid(), spellId: z.enum(['hex', 'hunters-mark']), target: z.string().trim().min(1).max(100),
  name: z.string(), nameEn: z.string(), affectedAbility: z.enum(CHECK_ABILITIES).nullable(),
  effect: z.enum(['advantage', 'disadvantage', 'none']),
});
export const markSearchSchema = z.object({ castId: z.string().uuid(), target: z.string().trim().min(1).max(100), findingTarget: z.literal(true) });
export const abilityCheckSchema = z.object({
  surgeEyeId:z.string().uuid().optional(), restoreBalanceId:z.string().uuid().optional(), dragonInteraction:dragonCheckEvidenceSchema.optional(),
  tool: toolCheckEvidenceSchema.optional(),
  geniusOpen: z.boolean().default(false),
  geniusResult: result.nullable().default(null),
  genius: geniusEvidenceSchema.optional(),
  favoredEnemy: enemyEvidenceSchema.optional(),
  subject: z.enum(['self', 'target']).optional(), markEvidence: markCheckEvidenceSchema.optional(),
  id: z.string().uuid(), name: z.string().max(180), nameEn: z.string().max(180),
  context: z.string().max(200).default(''), extraReason: z.string().max(200).default(''), attribute: z.enum(CHECK_ABILITIES), skill: z.enum(CHECK_SKILLS).nullable().default(null),
  mode: checkModeSchema, bonus: z.number().int().min(-100000).max(100000), floor: z.number().int().min(1).max(20).default(1),
  dc: z.number().int().min(1).max(1000).nullable().default(null),
  opponentTotal: z.number().int().optional(),
  original: result, guidance: result.extend({ dieIndex: z.number().int().min(0).max(1) }).nullable().default(null),
  outcome: z.enum(['pending', 'passed', 'failed']).default('pending'),
  opportunity: z.boolean().default(true),
});
export const MAX_ABILITY_CHECKS = 40;
export const abilityChecksSchema = z.array(abilityCheckSchema).max(MAX_ABILITY_CHECKS).default([]);
export type AbilityCheck = z.infer<typeof abilityCheckSchema>;
export const currentAbilityCheckResult = (check: AbilityCheck) => check.geniusResult ?? check.guidance ?? check.original;
export function abilityCheckOutcome(check: Pick<AbilityCheck, 'dc' | 'opponentTotal'>, total: number): AbilityCheck['outcome'] {
  if (check.opponentTotal !== undefined) return total > check.opponentTotal ? 'passed' : 'failed';
  return check.dc === null ? 'pending' : total >= check.dc ? 'passed' : 'failed';
}
