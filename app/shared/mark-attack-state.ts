import { z } from 'zod';
import { armorWeaponEvidenceSchema } from './arcane-armor-state.js';
import { infusionWeaponSchema } from './infusion-state.js';

/** Captured by the resolver at the attack roll, never supplied by a command. */
export const markAttackSnapshotSchema = z.object({
  glimmerId: z.string().uuid().optional(),
  guardianPullId: z.string().uuid().optional(),
  weaponInfusion: infusionWeaponSchema.optional(),
  armorWeapon: armorWeaponEvidenceSchema.optional(),
  weaponRoll: z.object({
    ability: z.enum(['str', 'dex', 'int']), delivery: z.enum(['melee', 'ranged']), grip: z.enum(['one', 'two']),
    mode: z.enum(['normal', 'advantage', 'disadvantage']),
  }).optional(),
  foe: z.object({ markId: z.string().uuid().nullable(), turn: z.number().int().positive(), ownTurn: z.boolean() }).optional(),
  target: z.string().trim().max(100), creature: z.boolean(),
  mark: z.object({ castId: z.string().uuid(), spellId: z.enum(['hex', 'hunters-mark']),
    name: z.string(), nameEn: z.string() }).nullable(),
});
export type MarkAttackSnapshot = z.infer<typeof markAttackSnapshotSchema>;
export const attackTargetSchema = z.object({ target: z.string().trim().min(1).max(100), creature: z.boolean() });
