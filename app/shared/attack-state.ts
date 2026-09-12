import { markAttackSnapshotSchema } from './mark-attack-state.js';
import { z } from 'zod';
export const attackStrikeSchema = z.object({
  markAttack: markAttackSnapshotSchema.optional(),
  formSource: z.object({ shapeId: z.string().uuid(), actionId: z.string() }).nullable().default(null),
  attackId: z.string().uuid().nullable(), damageId: z.string().uuid().nullable(),
  weaponId: z.string().max(160).nullable(), spellId: z.string().max(160).nullable(),
  presetId: z.string().max(160).nullable().default(null),
  attackAbility: z.enum(['str', 'dex', 'int']).nullable(), delivery: z.enum(['melee', 'ranged']).nullable(),
  grip: z.enum(['one', 'two']).nullable(), natural: z.number().int().min(1).max(20).nullable(),
  outcome: z.enum(['pending', 'hit', 'miss', 'critical', 'skipped', 'spell', 'maneuver']),
});
export const newAttackStrike = () => attackStrikeSchema.parse({ attackId: null, damageId: null, weaponId: null, spellId: null, attackAbility: null, delivery: null, grip: null, natural: null, outcome: 'pending' });
export const attackStateSchema = z.object({
  priest: z.object({ id: z.string().uuid(), expired: z.boolean(), strike: attackStrikeSchema }).nullable().default(null),
  normalUsed: z.boolean().default(false), hasteUsed: z.boolean().default(false), surgeAvailable: z.boolean().default(false),
  bonusUsed: z.boolean().default(false), completedAction: z.boolean().default(false), weaponsUsed: z.array(z.string().max(160)).max(40).default([]),
  action: z.object({ id: z.string().uuid(), source: z.enum(['normal', 'surge', 'haste', 'other']),
    reason: z.string().max(100), expired: z.boolean(), cantripUsed: z.boolean(), pactOnly: z.string().max(160).nullable(),
    strikes: z.array(attackStrikeSchema).min(1).max(4),
  }).nullable().default(null),
  magic: z.object({ id: z.string().uuid(), featureId: z.string().max(160), spellId: z.string().max(160), spellName: z.string().max(180),
    spellNameEn: z.string().max(180), expired: z.boolean(), strike: attackStrikeSchema,
  }).nullable().default(null),
});
export const emptyAttackState = () => attackStateSchema.parse({});
