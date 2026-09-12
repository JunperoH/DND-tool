import { z } from 'zod';

// 2014 SRD venom is a separate save; these dice are never doubled by a critical hit.
export const venomProfiles: Record<string, { action: string; dc: number; formula: string; half: boolean; zero: boolean }> = {
  'giant-centipede': { action: 'Bite', dc: 11, formula: '3d6', half: false, zero: true },
  'giant-poisonous-snake': { action: 'Bite', dc: 11, formula: '3d6', half: true, zero: false },
  'giant-scorpion': { action: 'Sting', dc: 12, formula: '4d10', half: true, zero: false },
  'giant-spider': { action: 'Bite', dc: 11, formula: '2d8', half: true, zero: true },
  'giant-wasp': { action: 'Sting', dc: 11, formula: '3d6', half: true, zero: true },
  'giant-wolf-spider': { action: 'Bite', dc: 11, formula: '2d6', half: true, zero: true },
  'poisonous-snake': { action: 'Bite', dc: 10, formula: '2d4', half: true, zero: false },
  scorpion: { action: 'Sting', dc: 9, formula: '1d8', half: true, zero: false },
  spider: { action: 'Bite', dc: 9, formula: '1d4', half: false, zero: false },
};
export const druidVenomSchema = z.object({ id: z.string().uuid(), target: z.string(), name: z.string(), nameEn: z.string(), dc: z.number().int(), formula: z.string(),
  half: z.boolean(), zero: z.boolean(), applied: z.boolean().default(false), reducedToZero: z.boolean().default(false),
  result: z.object({ rollId: z.string().uuid(), outcome: z.enum(['passed', 'failed']), rolled: z.number().int().nonnegative(), damage: z.number().int().nonnegative() }).nullable().default(null),
});
