import { z } from 'zod';

export const targetDamageModifierSchema = z.object({
  type: z.string().min(1).max(40), resistant: z.boolean().default(false), immune: z.boolean().default(false),
});
export const clericDamageChoiceSchema = z.object({
  maximize: z.boolean().default(false), graveId: z.string().uuid().optional(),
  firstHit: z.boolean().default(false), attackId: z.string().min(1).max(160).optional(),
  modifiers: z.array(targetDamageModifierSchema).max(20).default([]),
}).default(() => ({ maximize: false, firstHit: false, modifiers: [] }));
export type ClericDamageChoice = z.input<typeof clericDamageChoiceSchema>;
export const clericDomainStateSchema = z.object({
  closedAttacks: z.array(z.string().max(160)).max(64).default([]),
  war: z.array(z.object({
    id: z.string().uuid(), sourceId: z.string().max(160), ability: z.enum(['guided-strike', 'war-god-blessing']),
    target: z.string().max(200), original: z.number().int(), total: z.number().int(), natural: z.number().int().min(1).max(20).nullable(),
  })).max(40).default([]),
  graves: z.array(z.object({
    id: z.string().uuid(), target: z.string().min(1).max(100), secondsLeft: z.number().int().min(0).max(12), ownEndsLeft: z.number().int().min(0).max(2),
    status: z.enum(['active', 'hit', 'resolved', 'expired']), attacker: z.string().max(200).default(''), self: z.boolean().default(false),
    attackSourceId: z.string().max(170).nullable().default(null), natural: z.number().int().min(1).max(20).nullable().default(null),
    damageTotal: z.number().int().min(0).nullable().default(null),
    attackId: z.string().max(160).nullable().default(null), damageId: z.string().uuid().nullable().default(null),
  })).max(20).default([]),
});
export const emptyClericDomainState = () => clericDomainStateSchema.parse({});
