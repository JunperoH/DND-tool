import { z } from 'zod';
import { SPELL_SLOT_POOLS } from './spell-slots.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { glyphPlacementReceipt } from './spell-glyph-placement.js';
import { faithfulHoundPasswordSchema } from './spell-faithful-hound-options.js';

export const glyphDamageTypes = ['acid', 'cold', 'fire', 'lightning', 'thunder'] as const;
export const glyphTargeting = z.enum(['creature', 'area', 'placement']);
const inscription = {
  medium: z.enum(['surface', 'object']),
  location: z.string().trim().min(1).max(120),
  trigger: z.string().trim().min(1).max(240),
};
const storedChoice = z.object({
  spellId: z.string().min(1).max(160),
  castingClass: z.string().min(1).max(40),
  slotLevel: z.number().int().min(1).max(9),
  pool: z.enum(SPELL_SLOT_POOLS),
  targeting: glyphTargeting,
  eligibleTargeting: z.literal(true),
  faithfulHoundPassword: faithfulHoundPasswordSchema.optional(),
});
export const glyphInscriptionSchema = z.discriminatedUnion('kind', [
  z.object({ ...inscription, kind: z.literal('runes'), damageType: z.enum(glyphDamageTypes) }),
  z.object({ ...inscription, kind: z.literal('stored'), spell: storedChoice }),
]);
export type GlyphInscription = z.infer<typeof glyphInscriptionSchema>;
export const glyphCasterSchema = z.object({
  level: z.number().int().min(1).max(20), castingAbility: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']),
  attackBonus: z.number().int(), dc: z.number().int(), modifier: z.number().int(),
});
export const storedGlyphSpellSchema = storedChoice.extend({
  name: z.string(), nameEn: z.string(), baseLevel: z.number().int().min(1).max(9),
  caster: glyphCasterSchema,
});
export type StoredGlyphSpell = z.infer<typeof storedGlyphSpellSchema>;
export const glyphReleaseSchema = z.object({
  glyphId: z.string().uuid(), target: z.string().trim().min(1).max(100), targeting: glyphTargeting,
  caster: glyphCasterSchema, placement: glyphPlacementReceipt.optional(),
});

export function glyphCreature(cast: SpellCastRecord) {
  const release = cast.glyphRelease;
  return release?.targeting === 'creature' || release?.placement?.kind === 'weapon' ? release.target : undefined;
}

export function glyphSaveTarget(cast: SpellCastRecord) {
  return glyphCreature(cast) ?? cast.glyphRelease?.placement?.summoned;
}

export function glyphCaster(cast: SpellCastRecord) {
  return cast.glyphRelease?.caster ?? cast.glyphCaster;
}
