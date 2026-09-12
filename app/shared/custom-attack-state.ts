import { favoredAttackEvidenceSchema } from './sorcerer-favored-state.js';
import { clericDamageChoiceSchema } from './cleric-domain-state.js';
import { z } from 'zod';
import { dicePartSchema } from './dice-state.js';
import { markAttackSnapshotSchema } from './mark-attack-state.js';
const uuid = z.string().uuid();
const mode = z.enum(['normal', 'advantage', 'disadvantage']);
export const customAttackPartSchema = dicePartSchema.extend({ bonus: z.number().int().min(-100000).max(100000), ability: z.literal('none') });
export const customAttackRecordSchema = z.object({
  d20Minimum:z.number().int().min(1).max(20).optional(),
  attackId: uuid, presetId: z.string().min(1).max(160), name: z.string().min(1).max(120),
  at: z.string().datetime(), turn: z.number().int(), category: z.enum(['action', 'bonus', 'reaction', 'other']),
  source: z.enum(['normal', 'surge']), costActive: z.boolean(), target: z.string().min(1).max(100), creature: z.boolean(),
  markAttack: markAttackSnapshotSchema, parts: z.array(customAttackPartSchema).max(12),
  favoredByGods: favoredAttackEvidenceSchema.extend({ total: z.number().int() }).optional(),
  attackBonus: z.number().int(), mode, dice: z.array(z.number().int().min(1).max(20)).min(1).max(2), total: z.number().int(),
  outcome: z.enum(['pending', 'hit', 'miss', 'critical']).default('pending'),
  damage: z.object({ id: uuid, total: z.number().int().min(0), healing: z.number().int().min(0),
    parts: z.array(z.object({ id: z.string(), name: z.string(), nameEn: z.string().optional(), type: z.string(), dice: z.array(z.number().int()), bonus: z.number().int(), total: z.number().int() })).max(16),
    targetDamage: z.object({ target: z.string(), base: z.number().int(), total: z.number().int(), groups: z.array(z.object({type: z.string(), base: z.number().int(), total: z.number().int(), resistant: z.boolean(), immune: z.boolean()})) }).optional(),
    applied: z.boolean().default(false) }).nullable().default(null),
});
export type CustomAttackRecord = z.infer<typeof customAttackRecordSchema>;
export const customAttackStateSchema = z.array(customAttackRecordSchema).max(40);
export const customAttackSelections = [
  z.object({ ability: z.literal('custom-preset-attack'), presetId: z.string().min(1).max(160), target: z.string().trim().min(1).max(100), creature: z.boolean().default(true),
    source: z.enum(['normal', 'surge']).default('normal'), noActionRequired: z.boolean().default(false), hostile: z.boolean().default(true),
    mode: mode.default('normal'), fearSourceVisible: z.boolean().default(false), ignoreInvisibility: z.boolean().default(false), targetNotCharmer: z.boolean().default(false),
    rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional() }),
  z.object({ ability: z.literal('custom-preset-result'), attackId: uuid, outcome: z.enum(['hit', 'miss', 'critical']),
    cleric: clericDamageChoiceSchema,
    enabled: z.array(z.string().min(1).max(160)).max(12).default([]), rolls: z.array(z.array(z.number().int().min(1).max(100)).max(100)).max(16).optional() }),
  z.object({ ability: z.literal('custom-preset-applied'), attackId: uuid, damageId: uuid, appliedOnTargetSheet: z.literal(true) }),
] as const;
