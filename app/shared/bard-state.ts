import {inspirationSaveLink} from './inspiration-save-state.js';
import { z } from 'zod';
import { creationStateSchema, emptyCreationState } from './creation-state.js';
import { bardSocialStateSchema, emptyBardSocialState } from './bard-social-state.js';
import { glamourStateSchema, emptyGlamourState } from './glamour-state.js';

export const inspirationUseSchema = z.enum(['check', 'attack', 'save', 'weapon-damage', 'ac', 'spell-damage', 'spell-healing']);
export const bardStateSchema = z.object({
  creation: creationStateSchema.default(emptyCreationState),
  social: bardSocialStateSchema.default(emptyBardSocialState),
  glamour: glamourStateSchema.default(emptyGlamourState),
  grants: z.array(z.object({
    id: z.string().uuid(), target: z.string().trim().min(1).max(100),
    sides: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
    roundsLeft: z.number().int().min(1).max(100),
    mote: z.boolean().default(false),
    valor: z.boolean(), magical: z.boolean(), unfailing: z.boolean(),
    pending: z.object({ targetSave:inspirationSaveLink.optional(), id: z.string().uuid(), total: z.number().int(), bonus: z.number().int().min(1).max(12),
      purpose: inspirationUseSchema }).nullable(),
  })).max(40).default([]),
  flourishAc: z.number().int().min(0).max(12).default(0),
  flourishSpeed: z.boolean().default(false),
  psychicUsed: z.boolean().default(false),
  lastFlourish: z.object({ id: z.string().uuid(), kind: z.enum(['defensive', 'slashing', 'mobile']), target: z.string().max(100),
    roll: z.number().int().min(1).max(12), nearby: z.array(z.string().max(100)).max(20), moved: z.boolean() }).nullable().default(null),
  unsettled: z.array(z.object({ id: z.string().uuid(), target: z.string().max(100), penalty: z.number().int().min(1).max(12) })).max(40).default([]),
  infectious: z.object({ id: z.string().uuid(), target: z.string().max(100) }).nullable().default(null),
  hitDiceHealed: z.boolean().default(false),
  shortRestReady: z.boolean().default(false),
  restTargets: z.array(z.string().max(100)).max(40).default([]),
  countercharmEnds: z.number().int().min(0).max(2).default(0),
}).refine((value) => new Set(value.grants.map((grant) => grant.id)).size === value.grants.length)
  .refine((value) => new Set(value.grants.map((grant) => grant.target.trim().toLocaleLowerCase())).size === value.grants.length);
export const emptyBardState = () => bardStateSchema.parse({});
export type InspirationUse = z.infer<typeof inspirationUseSchema>;
