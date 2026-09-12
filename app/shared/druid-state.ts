import { markAttackSnapshotSchema } from './mark-attack-state.js';
import { equipmentKeySchema, formEquipmentChoiceSchema } from './druid-equipment-state.js';
import { rampageSchema, rampageHitSchema, formWeaponHitSchema } from './druid-battle-state.js';
import { druidVenomSchema } from './druid-rider-state.js';
import { druidTargetEffectSchema, druidHitOptionsSchema, druidSingleAttackSchema } from './druid-hit-state.js';
import { z } from 'zod';
import { wildShapeFormSchema } from './wild-shape-form-schema.js';
import { druidSpecialSchema } from './druid-special-state.js';
import { inkCloudSchema, bloodDrainSchema } from './druid-trait-state.js';

export const druidStateSchema = z.object({
  droppedEquipment: z.array(equipmentKeySchema).max(500).default([]),
  weaponHits: z.array(formWeaponHitSchema).max(40).default([]),
  rampageHits: z.array(rampageHitSchema).max(40).default([]),
  rampage: rampageSchema.nullable().default(null),
  inkClouds: z.array(inkCloudSchema).max(40).default([]),
  drains: z.array(bloodDrainSchema).max(40).default([]),
  specials: z.array(druidSpecialSchema).max(40).default([]),
  fireEntries: z.array(z.object({ target: z.string().max(100), turn: z.number().int().positive() })).max(40).default([]),
  singleAttacks: z.array(druidSingleAttackSchema).max(40).default([]),
  targets: z.array(druidTargetEffectSchema).max(40).default([]),
  venom: z.array(druidVenomSchema).max(40).default([]),
  sequence: z.object({ id: z.string().uuid(), shapeId: z.string().uuid(), turn: z.number().int().positive(),
    strikes: z.array(z.object({ markAttack: markAttackSnapshotSchema.optional(), actionId: z.string(), attackId: z.string().uuid().nullable(), damageId: z.string().uuid().nullable(),
      hitOptions: druidHitOptionsSchema.nullable().default(null),
      target: z.string(), natural: z.number().int().min(1).max(20).nullable(), outcome: z.enum(['pending', 'hit', 'critical', 'miss']) })).min(1).max(4),
  }).nullable().default(null),
  shape: z.object({
    relentlessUsed: z.boolean().default(false),
    freeze: z.object({ ends: z.number().int().min(1).max(2), seconds: z.number().int().min(0).max(12) }).nullable().default(null),
    id: z.string().uuid(), form: wildShapeFormSchema,
    currentHp: z.number().int().positive(), hitDiceUsed: z.number().int().nonnegative(),
    spentActions: z.record(z.string(), z.object({ spentTurn: z.number().int().nonnegative(), rechargeTurn: z.number().int().nonnegative() })).default({}),
    remainingSeconds: z.number().int().min(1).max(36000), equipment: z.enum(['merged', 'selected']),
    equipmentChoices: z.array(formEquipmentChoiceSchema).max(500).optional(),
  }).refine(s => s.currentHp <= s.form.maxHp && s.hitDiceUsed <= s.form.hitDice.count).nullable().default(null),
});
export const emptyDruidState = () => druidStateSchema.parse({});
