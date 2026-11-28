import { z } from 'zod';
const initiativeResultSchema = z.object({d20Minimum:z.number().int().min(1).max(20).optional(),dice: z.array(z.number().int().min(1).max(20)).min(1).max(2), total: z.number().int(), bonus: z.number().int(), mode: z.enum(['normal', 'advantage', 'disadvantage'])});
export const initiativeStateSchema = z.object({
  active: z.string().uuid().nullable().default(null),
  encounters: z.array(z.object({tidesOfChaos:z.boolean().optional(),id: z.string().uuid(), checkId: z.string().uuid(), at: z.string().datetime(), closedAt: z.string().datetime().nullable().default(null),
    result: initiativeResultSchema, originalResult: initiativeResultSchema.optional(),
    firstTurnStarted: z.boolean().default(false), reactionWasUsed: z.boolean(),
    surprise: z.enum(['none', 'prevented', 'active', 'ended']), surpriseEndedAt: z.string().datetime().nullable().default(null),
    helm: z.object({infusionId: z.string().uuid(), itemKey: z.string(), name: z.string(), nameEn: z.string(), preventsSurprise: z.boolean()}).nullable(),
    otherProtection: z.string().max(200).default(''),
  })).max(40).default([]),
});
export const rollInitiativeSelectionSchema = z.object({ability: z.literal('roll-initiative'), newCombat: z.literal(true), tabletopOnly: z.literal(true).optional(),
  surprised: z.boolean(), otherProtection: z.string().trim().max(200).default(''),
  otherMode: z.enum(['normal', 'advantage', 'disadvantage', 'both']).default('normal'), fearSourceVisible: z.boolean().default(false),
  extraBonus: z.number().int().min(-1000).max(1000).default(0), extraReason: z.string().trim().max(200).default(''),
  rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional()});
export const closeInitiativeSelectionSchema = z.object({ability: z.literal('close-initiative-encounter'), encounterId: z.string().uuid(), combatEnded: z.literal(true)});
