import { infusionAttunementSchema, windingPathStateSchema, otherAttunedItemsSchema } from './infusion-attunement-state.js';
import { z } from 'zod';
export const INFUSE_ITEM = 'artificer--infuse-item--lvl2';
export const infusionKinds = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener', 'boots-of-the-winding-path', 'helm-of-awareness'] as const;
export const infusionKindSchema = z.enum(infusionKinds);
export const infusionWeaponSchema = z.object({itemKey: z.string().max(160), infusionId: z.string().uuid().nullable(), bonus: z.number().int().min(0).max(2), returning: z.boolean()});
export const infusionLearningSchema = z.object({
  version: z.literal(1), highestLevel: z.number().int().min(2).max(20), level: z.number().int().min(0).max(20),
  pendingLevel: z.number().int().min(3).max(20).nullable(), replacedLevels: z.array(z.number().int().min(3).max(20)).max(18),
  slots: z.array(z.object({ trainedAt: z.number().int().min(2).max(20), knowledge: z.string().min(1).max(600).nullable() })).max(12),
});
export const infusionStateSchema = z.object({
  attunement: infusionAttunementSchema, windingPath: windingPathStateSchema,
  dawn: z.number().int().positive().default(1),
  restId: z.string().uuid().nullable().default(null),
  deathSeconds: z.number().int().min(0).nullable().default(null),
  deathObserved: z.boolean().default(false),
  learning: infusionLearningSchema.nullable().default(null),
  items: z.array(z.object({id: z.string().uuid(), kind: infusionKindSchema, itemKey: z.string().max(160), equipmentId: z.string().max(160),
    component: z.enum(['chest', 'boots', 'helmet', 'weapon']).optional(),
    name: z.string().max(180), nameEn: z.string().max(180), charges: z.number().int().min(0).max(4).optional(), expiresIn: z.number().int().min(0).nullable().default(null)})).max(8).default([]),
});
export const emptyInfusions = () => infusionStateSchema.parse({});
export const infuseItemSelectionSchema = z.object({ability: z.literal('infuse-item'),
  bootsConfirmed: z.literal(true).optional(), helmetConfirmed: z.literal(true).optional(), attuneNow: z.boolean().default(false), otherAttunedItems: otherAttunedItemsSchema.optional(), kind: infusionKindSchema, itemKey: z.string().min(1).max(160),
  component: z.enum(['chest', 'boots', 'helmet', 'weapon']).optional(),
  restId: z.string().uuid(), nonmagical: z.literal(true), touched: z.literal(true), endedIds: z.array(z.string().uuid()).max(8).default([])});
export const infusionTimeSelectionSchema = z.object({ability: z.literal('advance-infusion-time'), seconds: z.number().int().positive().max(2592000), elapsedInGame: z.literal(true)});
export const infusionDawnSelectionSchema = z.object({ability: z.literal('infusion-dawn'), expectedDawn: z.number().int().positive(), nextDawn: z.literal(true),
  rolls: z.array(z.object({infusionId: z.string().uuid(), roll: z.number().int().min(1).max(4)})).max(8).optional()});
export type InfusionKind = z.infer<typeof infusionKindSchema>;
export type InfusedWeapon = z.infer<typeof infusionWeaponSchema>;
export type InfusionSplit = {itemKey: string; instanceId: string};
