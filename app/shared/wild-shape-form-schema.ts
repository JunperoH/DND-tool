import { z } from 'zod';

const integer = z.number().int().nonnegative();
const score = z.number().int().min(1).max(30);
const reference = z.object({ index: z.string(), name: z.string(), url: z.string() });
const usage = z.object({ type: z.string(), dice: z.string().optional(), min_value: integer.optional(), times: integer.optional() });
const save = z.object({ dc_type: reference, dc_value: integer, success_type: z.string() });
const rawDamage = z.object({ damage_type: reference, damage_dice: z.string() });
export const wildShapeFormSchema = z.object({
  id: z.string().min(1), name: z.string().min(1), nameEn: z.string().min(1), type: z.enum(['beast', 'elemental']),
  size: z.enum(['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan']), cr: z.number().min(0).max(30),
  armorClass: integer, armorClassType: z.enum(['natural', 'dex']), maxHp: z.number().int().positive(),
  hitDice: z.object({ count: z.number().int().positive(), sides: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12), z.literal(20)]) }),
  hitPointsFormula: z.string().min(1),
  abilityScores: z.object({ str: score, dex: score, con: score, int: score, wis: score, cha: score }),
  speeds: z.object({ walk: integer, climb: integer, swim: integer, fly: integer, burrow: integer }), hover: z.boolean(),
  proficiencyBonus: integer, proficiencies: z.record(z.string(), z.number().int()), senses: z.record(z.string(), integer),
  languagesEn: z.string(), resistances: z.array(z.string()), immunities: z.array(z.string()), vulnerabilities: z.array(z.string()),
  conditionImmunities: z.array(z.string()), descriptionEn: z.string(),
  // Preserve conditional rules verbatim: damage arrays alone omit venom and other riders.
  traits: z.array(z.looseObject({ name: z.string(), desc: z.string(), damage: z.array(rawDamage).optional(), usage: usage.optional(), dc: save.optional() })),
  actions: z.array(z.object({
    id: z.string().min(1), nameEn: z.string().min(1), descriptionEn: z.string().min(1), attackBonus: z.number().int().optional(),
    damage: z.array(z.object({ type: z.string().min(1), formula: z.string().min(1) })),
    multiattack: z.array(z.object({ action_name: z.string(), count: z.number().int().positive(), type: z.string() })),
    multiattackType: z.string().optional(), usage: usage.optional(), save: save.optional(),
  })),
  source: z.object({ edition: z.literal('2014'), book: z.literal('SRD 5.1'), commit: z.string().regex(/^[a-f0-9]{40}$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/), url: z.url() }),
});
export type WildShapeForm = z.infer<typeof wildShapeFormSchema>;

