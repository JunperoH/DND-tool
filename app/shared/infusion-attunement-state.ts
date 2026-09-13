import { z } from 'zod';
export const otherAttunedItemsSchema = z.array(z.string().trim().min(1).max(100)).max(6);
export const infusionAttunementSchema = z.object({
  otherItems: otherAttunedItemsSchema.default([]),
  bonds: z.array(z.object({infusionId: z.string().uuid(), at: z.string().datetime()})).max(8).default([]),
  rest: z.object({id: z.string().uuid(), eligible: z.array(z.string().uuid()).max(8)}).nullable().default(null),
  events: z.array(z.object({id: z.string().uuid(), infusionId: z.string().uuid(), name: z.string().max(180), nameEn: z.string().max(180), at: z.string().datetime(),
    reason: z.enum(['infused', 'short-rest', 'released', 'distance', 'other-creature', 'death', 'infusion-ended'])})).max(40).default([]),
}).default({otherItems: [], bonds: [], rest: null, events: []});
export const windingPathStateSchema = z.object({
  visited: z.array(z.object({plane: z.string().trim().min(1).max(160).optional(), id: z.string().uuid(), label: z.string().trim().min(1).max(100), turn: z.number().int().positive()})).max(40).default([]),
  current: z.string().max(100).default(''),
  currentPlane: z.string().trim().min(1).max(160).optional(),
  moves: z.array(z.object({plane: z.string().trim().min(1).max(160).optional(), id: z.string().uuid(), infusionId: z.string().uuid(), from: z.string().max(100), to: z.string().max(100), distance: z.number().positive().max(15),
    turn: z.number().int().positive(), at: z.string().datetime()})).max(40).default([]),
}).default({visited: [], current: '', moves: []});
export const attuneInfusionSelectionSchema = z.object({ability: z.literal('attune-infusion'), infusionId: z.string().uuid(), restId: z.string().uuid(), focusedOnItem: z.literal(true), otherAttunedItems: otherAttunedItemsSchema});
export const endInfusionAttunementSelectionSchema = z.object({ability: z.literal('end-infusion-attunement'), infusionId: z.string().uuid(),
  reason: z.enum(['released', 'distance', 'other-creature']), confirmed: z.literal(true), restId: z.string().uuid().optional()});
export const recordBootsPositionSelectionSchema = z.object({ability: z.literal('record-boots-position'), label: z.string().trim().min(1).max(100), occupiedNow: z.literal(true)});
export const windingPathSelectionSchema = z.object({ability: z.literal('winding-path'), infusionId: z.string().uuid(), positionId: z.string().uuid(), distance: z.number().positive().max(15), visible: z.literal(true), unoccupied: z.literal(true)});
