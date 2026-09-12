import { glimmerStateSchema } from './infiltrator-glimmer-state.js';
import { guardianStateSchema } from './perfected-guardian-state.js';
import { z } from 'zod';
export const ARCANE_ARMOR = 'armorer--arcane-armor--lvl3';
export const ARMORER_TOOLS = 'armorer--tools-of-the-trade--lvl3';
export const ARMOR_MODEL = 'armorer--armor-model--lvl3';
export const defensiveFieldRecordSchema = z.object({id: z.string().uuid(), armorId: z.string().uuid(), level: z.number().int().min(3).max(20), proficiency: z.number().int().positive(),
  previousHp: z.number().int().min(0), granted: z.number().int().positive(), remaining: z.number().int().min(0), at: z.string().datetime(), turn: z.number().int().positive(),
  status: z.enum(['active', 'depleted', 'replaced', 'doffed', 'armor-ended', 'long-rest', 'manual-edit']), endedAt: z.string().datetime().nullable().default(null)});
export const armorModelSchema = z.enum(['guardian', 'infiltrator']);
export const armorWeaponEvidenceSchema = z.object({perfected: z.boolean().optional(), armorId: z.string().uuid(), model: armorModelSchema, ability: z.enum(['str', 'dex', 'int']), modifier: z.number().int(), proficiency: z.number().int(), restCount: z.number().int().min(0).default(0), turn: z.number().int().positive(), ownTurn: z.boolean()});
export const arcaneArmorRecordSchema = z.object({id: z.string().uuid(), itemKey: z.string(), equipmentId: z.string(), name: z.string(), nameEn: z.string(),
  model: armorModelSchema.nullable().default(null), launcher: z.enum(['chest', 'fist']).default('chest'),
  toolKey: z.string(), helmet: z.boolean().default(true), createdAt: z.string().datetime(), endedAt: z.string().datetime().nullable().default(null), reason: z.string().default('')});
export const arcaneArmorStateSchema = z.object({glimmer: glimmerStateSchema.optional(), guardian: guardianStateSchema.optional(),current: arcaneArmorRecordSchema.nullable().default(null), history: z.array(arcaneArmorRecordSchema).max(20).default([]), restId: z.string().uuid().nullable().default(null), restCount: z.number().int().min(0).default(0),
  fieldUsed: z.number().int().min(0).default(0), fields: z.array(defensiveFieldRecordSchema).max(40).default([]),
  thunder: z.array(z.object({id: z.string().uuid(), armorId: z.string().uuid(), target: z.string().min(1).max(100), turn: z.number().int(), active: z.boolean(), applied: z.boolean()})).max(40).default([]),
}).default({current: null, history: [], restId: null, restCount: 0, thunder: [], fieldUsed: 0, fields: []});
export const arcaneArmorSelections = [
  z.object({ability: z.literal('defensive-field'), armorId: z.string().uuid(), replaceTemporaryHp: z.literal(true)}),
  z.object({ability: z.literal('armor-model'), armorId: z.string().uuid(), model: armorModelSchema, launcher: z.enum(['chest', 'fist']).default('chest'), toolKey: z.string().min(1).max(160), toolsHeld: z.literal(true), restId: z.string().uuid().optional()}),
  z.object({ability: z.literal('armor-thunder-applied'), effectId: z.string().uuid(), appliedInScene: z.literal(true)}),
  z.object({ability: z.literal('arcane-armor'), itemKey: z.string().min(1).max(160), toolKey: z.string().min(1).max(160), toolsHeld: z.literal(true), wearingArmor: z.literal(true)}),
  z.object({ability: z.literal('wear-arcane-armor'), armorId: z.string().uuid(), wear: z.boolean(), voluntarily: z.literal(true)}),
  z.object({ability: z.literal('arcane-armor-helmet'), armorId: z.string().uuid(), deployed: z.boolean()}),
] as const;
