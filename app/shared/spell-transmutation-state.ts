import { z } from 'zod';

export const TRANSMUTABLE_TYPES = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'] as const;
export const spellDamageConversionSchema = z.object({ from: z.enum(TRANSMUTABLE_TYPES), to: z.enum(TRANSMUTABLE_TYPES) })
  .refine((value) => value.from !== value.to, 'Choose a different damage type');
export type SpellDamageConversion = z.infer<typeof spellDamageConversionSchema>;
