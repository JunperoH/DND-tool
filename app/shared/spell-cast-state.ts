import {surgeVisualEvidenceSchema} from './surge-visibility-state.js';
import {dimensionDoorReceipt} from './dimension-door-state.js';
import {mistyStepReceipt} from './misty-step-state.js';
import {heartStormReceipt} from './heart-storm-state.js';
import {tempestuousChoiceSchema} from './tempestuous-state.js';
import { wizardRitualReceiptSchema } from './wizard-ritual-state.js';
import { wizardCastingSchema } from './wizard-spell-state.js';
import { dicePartSchema } from './dice-state.js';
import { z } from 'zod';
import { symbolInscriptionSchema } from './spell-symbol.js';
import { glyphCasterSchema, glyphDamageTypes, glyphReleaseSchema } from './spell-glyph-state.js';
import { artificerFocusReceiptSchema } from './artificer-focus-state.js';
import { SPELL_SLOT_POOLS } from './spell-slots.js';
import { spellDamageConversionSchema } from './spell-transmutation-state.js';
import type { CombatState } from './combat.js';

export const CAST_METAMAGIC = ['distant', 'extended', 'quickened', 'subtle', 'careful', 'heightened', 'transmuted', 'twinned'] as const;
export type CastMetamagic = typeof CAST_METAMAGIC[number];
export type ExtendedSpellMode = 'lasting';
const spellPropertiesSchema = z.object({
  castingTime: z.string(), range: z.string(), duration: z.string(),
  components: z.string().nullable(), material: z.string().nullable(), concentration: z.boolean(),
});
/** A historical casting snapshot, not an assertion that its effect is still active. */
export const spellCastRecordSchema = z.object({
  teleport:mistyStepReceipt.optional(),
  dimensionDoor:dimensionDoorReceipt.optional(),
  actionSource:z.enum(['normal','surge']).optional(),
  wildActionId:z.string().uuid().optional(),
  surgeCasting:z.object({sourceId:z.string().uuid(),center:z.enum(['self','chosen-targets'])}).optional(),
  psionicSorcery:z.literal(true).optional(), psionicMaterials:z.array(z.object({itemKey:z.string(),quantity:z.number().int().positive(),name:z.string(),nameEn:z.string()})).max(8).optional(), shadowDarkness:z.literal(true).optional(), heartStorm:heartStormReceipt.optional(), tempestuous:tempestuousChoiceSchema.optional(),
  id: z.string().uuid(), at: z.string().datetime(), turn: z.number().int().min(1),
  spellId: z.string().min(1).max(160), name: z.string(), nameEn: z.string(),
  surgeDamageId:z.string().uuid().optional(), surgeSaveId:z.string().uuid().optional(), castingClass: z.string().nullable(), availableSources: z.array(z.string()),
  baseLevel: z.number().int().min(0).max(9), castLevel: z.number().int().min(0).max(9),
  pool: z.enum(SPELL_SLOT_POOLS).nullable(),
  ritual: wizardRitualReceiptSchema.optional(),
  artificerFocus: artificerFocusReceiptSchema.optional(),
  wizardCasting: z.object({mode:wizardCastingSchema,choiceId:z.string().uuid()}).optional(),
  metamagic: z.enum(CAST_METAMAGIC).nullable(), sorceryPoints: z.number().int().min(0).max(20),
  extendedMode: z.literal('lasting').nullable().default(null),
  damageConversion: spellDamageConversionSchema.nullable().default(null),
  preset: z.object({ id: z.string().min(1).max(160), name: z.string().min(1).max(120),
    parts: z.array(dicePartSchema.extend({ resolvedBonus: z.number().int() })).max(12),
  }).optional(),
  rollsOpened: z.boolean().default(false),
  prismaticSpray: z.literal(true).optional(),
  symbol: symbolInscriptionSchema.optional(),
  glyphRuneType: z.enum(glyphDamageTypes).optional(),
  glyphCaster: glyphCasterSchema.optional(),
  glyphRelease: glyphReleaseSchema.optional(),
  guardianNatureForm: z.enum(['tree', 'beast']).optional(),
  visualTargets:z.array(z.object({name:z.string().trim().min(1).max(100),visual:surgeVisualEvidenceSchema.optional()})).min(1).max(40).optional(),
  twinVisual:z.tuple([surgeVisualEvidenceSchema.nullable(),surgeVisualEvidenceSchema.nullable()]).optional(),
  twinSightSources:z.tuple([z.string().uuid().nullable(),z.string().uuid().nullable()]).optional(),
  twinTargets: z.tuple([z.string().min(1).max(100), z.string().min(1).max(100)]).nullable().default(null),
  original: spellPropertiesSchema, effective: spellPropertiesSchema,
});
export const spellCastsSchema = z.array(spellCastRecordSchema).max(20).default([]);
export type SpellCastRecord = z.infer<typeof spellCastRecordSchema>;

export function isSpellAreaActive({ cast, glyphEffectEnded }: { cast: SpellCastRecord; glyphEffectEnded?: true }, combat: CombatState) {
  return cast.glyphRelease ? !glyphEffectEnded : combat.concentrationCastId === cast.id && combat.concentration === cast.spellId;
}
