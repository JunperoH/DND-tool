import { z } from 'zod';

export const SPELL_SLOT_POOLS = ['regular', 'pact', 'created'] as const;
export const LEVEL_SLOT_POOLS = ['regular', 'created'] as const;
export type SpellSlotPool = typeof SPELL_SLOT_POOLS[number];
export const spellPoolName = (pool: SpellSlotPool, zh: boolean) => ({
  regular: ['普通', 'Regular'], pact: ['契约', 'Pact'], created: ['临时创造', 'Created'],
})[pool][zh ? 0 : 1];

const createdSlotSchema = z.object({ total: z.number().int().nonnegative(), used: z.number().int().nonnegative() })
  .refine((slot) => slot.used <= slot.total, 'Created slot use cannot exceed its total');
export const emptyCreatedSpellSlots = () => Array.from({ length: 5 }, () => ({ total: 0, used: 0 }));
export const createdSpellSlotsSchema = z.array(createdSlotSchema).length(5).default(emptyCreatedSpellSlots);
export type CreatedSpellSlots = z.infer<typeof createdSpellSlotsSchema>;
