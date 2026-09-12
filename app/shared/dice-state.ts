import { z } from 'zod';
export const ABILITIES = ['none', 'str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export const DAMAGE_TYPES = ['bludgeoning', 'piercing', 'slashing', 'acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder', 'healing'] as const;
const id = z.string().min(1).max(160);
const bonus = z.number().int().min(-1000).max(1000);
export const dicePartSchema = z.object({
  id, name: z.string().trim().min(1).max(120), nameEn: z.string().max(120).optional(),
  count: z.number().int().min(0).max(50), die: z.number().int().min(2).max(100),
  bonus, ability: z.enum(ABILITIES), damageType: z.enum(DAMAGE_TYPES),
  optional: z.boolean(), enabled: z.boolean(), critical: z.boolean(),
  condition: z.string().max(300), conditionEn: z.string().max(300).optional(),
});
