import {surgeMissileState} from './surge-missiles.js';
import {affinitySourceSchema,affinityUseSchema} from './elemental-affinity-state.js';
import { favoredAttackEvidenceSchema } from './sorcerer-favored-state.js';
import { spellGraveDamageSchema } from './spell-domain-state.js';
import { foeSlayerEvidenceSchema } from './foe-slayer-state.js';
import { favoredFoeEvidenceSchema } from './favored-foe-state.js';
import { markAttackSnapshotSchema } from './mark-attack-state.js';
import { formTargetSchema } from './druid-battle-state.js';
import { z } from 'zod';
import { spellSaveProfileSchema, type SpellTargetSave } from './spell-save-state.js';
import { spellCastRecordSchema } from './spell-cast-state.js';
import { symbolEventSchema } from './spell-symbol.js';
import { spellWeaponState } from './spell-weapon-state.js';

export const SPELL_DAMAGE_TYPES = ['bludgeoning', 'piercing', 'slashing', 'acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder'] as const;
export const spellDamagePartSchema = z.object({
  name: z.string().max(120).optional(), nameEn: z.string().max(120).optional(),
  critical: z.boolean().optional(),
  id: z.string(), count: z.number().int().min(0).max(50), sides: z.number().int().min(2).max(100),
  bonus: z.number().int(), type: z.enum(SPELL_DAMAGE_TYPES),
  divisor: z.number().int().min(2).max(2).optional(), repeat: z.number().int().min(2).max(11).optional(),
});
const healingPartSchema = spellDamagePartSchema.omit({ type: true }).extend({
  type: z.literal('healing'), dice: z.array(z.object({ original: z.number().int().min(1), value: z.number().int().min(1), rerolled: z.boolean() })).max(100), total: z.number().int().nonnegative(),
});
const damageSchema = z.object({
  stage: z.object({ id: z.string(), name: z.string(), nameEn: z.string(), target: z.string().max(100).optional(), group: z.string().optional(),
    typeGroup: z.string().optional(), choice: z.enum(SPELL_DAMAGE_TYPES).optional(),
    prismatic: z.literal(true).optional(),
    symbolEvent: symbolEventSchema.optional(),
    save: z.object({ ability: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']), success: z.enum(['half', 'none', 'full']), outcome: z.enum(['passed', 'failed']).optional(), timing: z.enum(['first', 'later']).optional(),
      trigger: z.string().min(1).max(40).optional(), id: z.string().min(1).max(160).optional(),
    }).optional(),
    result: z.literal('temporary-hp').optional(), chaos: z.boolean().optional(), typeChosen: z.boolean().optional(),
  }).optional(),
  rolledTurn:z.number().int().optional(), bombardment:z.object({id:z.string().uuid(),part:z.number().int(),die:z.number().int(),sides:z.number().int(),source:z.number().int(),value:z.number().int(),turn:z.number().int()}).optional(),
  destructiveWrath: z.boolean().optional(), grave: spellGraveDamageSchema.optional(),
  foeSlayer: foeSlayerEvidenceSchema.optional(),
  presetParts: z.array(z.string().max(160)).max(12).optional(),
  presetConditionsConfirmed: z.boolean().optional(),
  healing: z.array(healingPartSchema).max(12).optional(),
  healingTarget: z.string().max(100).optional(),
  healingApplied: z.boolean().optional(),
  healingId:z.string().uuid().optional(),healingRevision:z.number().int().min(1).default(1),healingEmpowered:z.boolean().default(false),healingWindow:z.object({turn:z.number().int(),open:z.boolean()}).optional(),
  multiplier: z.literal(2).optional(), siegeSource: z.boolean().optional(),
  objects: z.array(z.object({ id: z.string().uuid(), target: z.string().max(100), total: z.number().int().nonnegative(), applied: z.boolean(),
    groups: z.array(z.object({ type: z.enum(SPELL_DAMAGE_TYPES), base: z.number().int().nonnegative(), total: z.number().int().nonnegative(), resistant: z.boolean(), vulnerable: z.boolean(), immune: z.boolean() })).max(13),
  })).max(40).optional(),
  effect: z.string().max(200).default(''), id: z.string().uuid(), revision: z.number().int().min(1), at: z.string().datetime(),
  parts: z.array(spellDamagePartSchema.extend({
    maximized: z.boolean().optional(),
    dice: z.array(z.object({ original: z.number().int().min(1), value: z.number().int().min(1), rerolled: z.boolean() })).max(100),
    total: z.number().int(),
  })).min(1).max(26), total: z.number().int(), applied: z.boolean(), locked: z.boolean().default(false), manual: z.boolean(), empowered: z.boolean().default(false),
});
export const spellRollSessionSchema = z.object({
  weapon:spellWeaponState.optional(),
  surgeMissiles:surgeMissileState.optional(),
  glyphEffectEnded: z.literal(true).optional(),
  affinitySource:affinitySourceSchema.optional(),affinityUsed:affinityUseSchema.optional(),
  cast: spellCastRecordSchema,
  profile: z.object({ delivery: z.enum(['melee', 'ranged']).nullable().optional(), kind: z.enum(['attack', 'save', 'manual']), attackBonus: z.number().int(),
    stagedCaster: z.object({ level: z.number().int().min(1).max(20), modifier: z.number().int() }).optional(),
    parts: z.array(spellDamagePartSchema).min(0).max(12),
    savingThrow: spellSaveProfileSchema.nullable().default(null),
    recovered: z.boolean().default(false), trigger: z.object({ name: z.string(), nameEn: z.string() }).nullable().default(null),
    damageChoices: z.array(z.enum(SPELL_DAMAGE_TYPES)).default([]), rules: z.string(), rulesEn: z.string(),
  }).superRefine((profile, ctx) => {
    if (profile.kind !== 'manual' && (!profile.parts.length || profile.parts.some(part => part.count < 1))) ctx.addIssue({ code: 'custom', message: 'Automatic spell damage needs dice parts', path: ['parts'] });
    if (profile.kind === 'manual' && profile.parts.length) ctx.addIssue({ code: 'custom', message: 'Manual damage does not have an automatic formula', path: ['parts'] });
  }),
  instances: z.array(z.object({
    favoredFoe: favoredFoeEvidenceSchema.optional(),
    markAttack: markAttackSnapshotSchema.optional(),
    form: z.object({ shapeId: z.string().uuid(), turn: z.number().int().positive(), target: formTargetSchema, siege: z.boolean(), rampage: z.boolean(), melee: z.boolean() }).nullable().optional(),
    target: z.string().max(200), outcome: z.enum(['pending', 'hit', 'miss', 'critical']),
    attack: z.object({ d20Minimum:z.number().int().min(1).max(20).optional(), restoreBalanceId:z.string().uuid().optional(),favoredByGods: favoredAttackEvidenceSchema.optional(), foeSlayer: foeSlayerEvidenceSchema.optional(), id: z.string().uuid(), at: z.string().datetime(), dice: z.array(z.number().int().min(1).max(20)).min(1).max(2),
      mode: z.enum(['normal', 'advantage', 'disadvantage']), bonus: z.number().int(), total: z.number().int(), manual: z.boolean(),
    }).nullable(), damage: damageSchema.nullable(),
  })).min(1).max(40),
  empowered: z.object({ limit: z.number().int().min(1).max(100), used: z.number().int().min(1).max(100) }).nullable(),
  seeking: z.object({ index: z.number().int().min(0).max(19), attackId: z.string().uuid(), replacementId: z.string().uuid(), at: z.string().datetime(),
    dieIndex: z.number().int().min(0).max(1), originalDice: z.array(z.number().int().min(1).max(20)).min(1).max(2), roll: z.number().int().min(1).max(20),
  }).nullable().default(null),
});
export const spellRollSessionsSchema = z.array(spellRollSessionSchema).max(40).default([]);
export type SpellRollSession = z.infer<typeof spellRollSessionSchema>;
export type SpellDamageRoll = z.infer<typeof damageSchema>;

export function spellDamageMatchesSave(roll: SpellDamageRoll, save: SpellTargetSave, target: string) {
  const { stage } = roll;
  return !stage || (stage.save?.ability === save.ability && (!stage.save.outcome || stage.save.outcome === save.result) &&
    (!stage.save.timing || (stage.save.timing === 'first') === (save.number === 1)) &&
    (!stage.save.trigger || !save.trigger || stage.save.trigger === save.trigger) &&
    (!stage.symbolEvent || stage.symbolEvent === save.symbolEvent) &&
    (!stage.save.id || stage.save.id === save.id) &&
    (!stage.target || stage.target.toLowerCase() === target.toLowerCase()));
}

export function spellAttackD20(attack:{mode:string;dice:number[];d20Minimum?:number}){return Math.max(attack.d20Minimum??1,attack.mode==='disadvantage'?Math.min(...attack.dice):Math.max(...attack.dice));}
