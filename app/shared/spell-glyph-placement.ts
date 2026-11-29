import { z } from 'zod';

export const glyphPlacementKind = z.enum(['summon', 'trap', 'guardian', 'weapon', 'hazard']);
type PlacementKind = z.infer<typeof glyphPlacementKind>;

const placements: Partial<Record<string, PlacementKind>> = {
  'summon-lesser-demons': 'summon',
  'summon-greater-demon': 'summon',
  'infernal-calling': 'summon',
  snare: 'trap',
  'cordon-of-arrows': 'trap',
  'faithful-hound': 'guardian',
  'guardian-of-faith': 'guardian',
  'spiritual-weapon': 'weapon',
  'arcane-sword': 'weapon',
  'blade-of-disaster': 'weapon',
  'flaming-sphere': 'hazard',
};

export function spellGlyphPlacementKind(spellId?: string) {
  return spellId ? placements[spellId] : undefined;
}

export const demonWardSchema = z.object({
  location: z.string().trim().min(1).max(120),
  freshHumanoidBlood: z.literal(true),
});

export const devilPositionSchema = z.object({
  challenge: z.union([z.literal(0.125), z.literal(0.25), z.literal(0.5), z.number().int().min(0).max(11)]),
  rubyConfirmed: z.literal(true),
  talisman: z.literal(true).optional(),
});

export const glyphPlacementChoice = z.object({
  location: z.string().trim().min(1).max(120),
  nearestConfirmed: z.literal(true),
  summoned: z.string().trim().min(1).max(100).optional(),
  ward: demonWardSchema.optional(),
  devil: devilPositionSchema.optional(),
});

export const glyphFormationSchema = z.object({
  count: z.number().int().min(1).max(24),
  challenge: z.number().positive(),
  die: z.number().int().min(1).max(6).optional(),
});
export type GlyphFormation = z.infer<typeof glyphFormationSchema>;

export const glyphPlacementReceipt = glyphPlacementChoice.extend({
  kind: glyphPlacementKind,
  formation: glyphFormationSchema.optional(),
});

export function glyphSummonFormation(spellId: string, slot: number, die: (sides: number) => number): GlyphFormation | undefined {
  switch (spellId) {
    case 'summon-lesser-demons': {
      const rolled = die(6);
      const band = Math.floor((rolled - 1) / 2);
      const scale = slot >= 8 ? 3 : slot >= 6 ? 2 : 1;
      return glyphFormationSchema.parse({count: (2 << band) * scale, challenge: 1 / (2 ** band), die: rolled});
    }
    case 'summon-greater-demon':
      return {count: 1, challenge: 5 + slot - 4};
    case 'infernal-calling':
      return {count: 1, challenge: 6 + slot - 5};
    default:
      return undefined;
  }
}
