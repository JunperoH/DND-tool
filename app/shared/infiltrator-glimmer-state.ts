import { z } from 'zod';

export const GLIMMER_PART = 'effect:infiltrator-glimmer';
const mode = z.enum(['normal', 'advantage', 'disadvantage']);
export const glimmerClaimSchema = z.object({
  attackId: z.string().uuid(), aliases: z.array(z.string().uuid()).max(10).default([]),
  external: z.boolean(), attacker: z.string().max(100), mode,
  natural: z.number().int().min(1).max(20).nullable(), total: z.number().int(),
  outcome: z.enum(['pending', 'hit', 'miss', 'critical']).default('pending'),
  declined: z.boolean().default(false), applied: z.boolean().default(false), damageId: z.string().uuid().nullable().default(null), bonus: z.number().int().min(0).nullable().default(null),
});
export const glimmerRecordSchema = z.object({
  id: z.string().uuid(), armorId: z.string().uuid(), target: z.string().min(1).max(100),
  at: z.string().datetime(), turn: z.number().int(), restCount: z.number().int(),
  rolledLightning: z.number().int().positive(), actualLightning: z.number().int().min(0).nullable().default(null),
  active: z.boolean().default(false), closed: z.boolean().default(false),
  claim: glimmerClaimSchema.nullable().default(null),
});
export type GlimmerRecord = z.infer<typeof glimmerRecordSchema>;
export const glimmerStateSchema = z.array(glimmerRecordSchema).max(40);
const effectId = z.string().uuid();
const externalRoll = {
  effectId, modifier: z.number().int().min(-1000).max(1000),
  otherMode: z.enum(['normal', 'advantage', 'disadvantage', 'both']).default('normal'),
  rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),
};
export const glimmerSelectionSchemas = [
  z.object({ ability: z.literal('glimmer-actual-damage'), effectId, actualLightning: z.number().int().min(0).max(100000), appliedInScene: z.literal(true).optional() }),
  z.object({ ability: z.literal('glimmer-external-attack'), ...externalRoll, attacker: z.string().trim().min(1).max(100), nextAttackInScene: z.literal(true) }),
  z.object({ ability: z.literal('glimmer-external-result'), effectId, attackId: z.string().uuid(), outcome: z.enum(['hit', 'miss', 'critical']), rolls: z.array(z.number().int().min(1).max(6)).max(2).optional() }),
  z.object({ ability: z.literal('glimmer-incoming'), ...externalRoll, attackingArmorOwner: z.literal(true) }),
  z.object({ ability: z.literal('glimmer-bonus-applied'), effectId, damageId: z.string().uuid(), appliedOnTargetSheet: z.literal(true) }),
  z.object({ ability: z.literal('glimmer-decline-bonus'), effectId, attackId: z.string().uuid(), declinedOrMissed: z.literal(true) }),
] as const;
