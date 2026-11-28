import {surgeVisualEvidenceSchema} from './surge-visibility-state.js';
import {confusionTurnSchema} from './confusion-turn-state.js';
import type {CombatState} from './combat.js';
import {surgeSightChoice} from './surge-sight-state.js';
import { z } from 'zod';
import { spellCastRecordSchema } from './spell-cast-state.js';

export const SAVE_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export const spellTargetsChoiceSchema = z.object({
  targets: z.array(z.object({ name: z.string().trim().min(1).max(100), visual:surgeVisualEvidenceSchema.optional(), surgeSight:surgeSightChoice.optional(), metamagic: z.boolean() })).min(1).max(40),
  eligibleTargets: z.boolean().default(false), carefulSavesNow: z.boolean().default(false), targetNotCharmer: z.boolean().default(false),
});
export type SpellTargetsChoice = z.infer<typeof spellTargetsChoiceSchema>;
export const emptySpellTargets = (): SpellTargetsChoice => ({ targets: [{ name: '', metamagic: true }], eligibleTargets: false, carefulSavesNow: false, targetNotCharmer: false });
export const spellSaveProfileSchema = z.object({
  ability: z.enum(SAVE_ABILITIES), abilities: z.array(z.enum(SAVE_ABILITIES)).min(1).max(6),
  selfOnly: z.boolean().default(false), hasDamage: z.boolean().default(false),
  damageSaves: z.partialRecord(z.enum(SAVE_ABILITIES), z.enum(['half', 'none', 'other'])).optional(),
  damageSavePhase: z.enum(['first', 'later']).optional(),
  laterDamageSaveSuccess: z.enum(['half', 'none', 'other']).optional(),
  success: z.enum(['half', 'none', 'other']), dc: z.number().int(), castingAbility: z.enum(SAVE_ABILITIES),
  rules: z.string().max(30000), rulesEn: z.string().max(30000),
});
/** Audited spell effects can distinguish damaging saves from control-only saves. */
export function spellSaveDamageRule(profile: z.infer<typeof spellSaveProfileSchema>, ability: typeof SAVE_ABILITIES[number], saveNumber = 1) {
  if (!profile.hasDamage || (profile.damageSavePhase === 'first' && saveNumber > 1) || (profile.damageSavePhase === 'later' && saveNumber === 1)) return null;
  if (profile.damageSaves) {
    const success = profile.damageSaves[ability];
    return success ? { success, requiresFinal: false } : null;
  }
  const success = saveNumber > 1 ? profile.laterDamageSaveSuccess ?? profile.success : profile.success;
  return { success, requiresFinal: ability !== profile.ability };
}
export const spellSaveDamageGroupSchema = z.object({
  type: z.enum(['bludgeoning', 'piercing', 'slashing', 'acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder']),
  amount: z.number().int().min(0).max(100000), resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false),
});
export const spellTargetSaveSchema = z.object({
  greaseEventId:z.string().uuid().optional(),greaseTrigger:z.enum(['appeared','entered','turn-end']).optional(),
  selfConsequence:z.enum(['prone','already-prone','prone-immune']).optional(),
  houndIds:z.array(z.string().uuid()).max(20).optional(),
  id: z.string().min(1).max(160), number: z.number().int().min(1), at: z.string().datetime(), turn: z.number().int().min(1),
  ability: z.enum(SAVE_ABILITIES), result: z.enum(['passed', 'failed', 'immune']),
  metamagic: z.enum(['careful', 'heightened']).nullable(), mode: z.enum(['normal', 'advantage', 'disadvantage']),
  dice: z.array(z.number().int().min(1).max(20)).max(2), bonus: z.number().int(), total: z.number().int().nullable(), manual: z.boolean(),
  damage: z.object({ mode: z.enum(['base', 'final']), sourceRoll: z.object({ id: z.string().uuid(), revision: z.number().int().min(1) }).optional(), groups: z.array(spellSaveDamageGroupSchema.extend({ total: z.number().int().min(0).max(200000) })).max(13), total: z.number().int().min(0).max(2600000) }).nullable(),
  applied: z.boolean(), note: z.string().max(500),
});
export const spellSaveSessionSchema = z.object({
  cast: spellCastRecordSchema, profile: spellSaveProfileSchema,
  targets: z.array(z.object({ confusionTurns:z.array(confusionTurnSchema).max(100).optional(), name: z.string().min(1).max(100), surgeSightSourceId:z.string().uuid().optional(),surgeVisual:surgeVisualEvidenceSchema.optional(), metamagic: z.enum(['careful', 'heightened']).nullable(),
    savesMade: z.number().int().min(0), saves: z.array(spellTargetSaveSchema).max(40) })).min(0).max(40),
});
/** Pending target work is independent of the twenty-entry casting/roll history. */
export const spellSaveSessionsSchema = z.array(spellSaveSessionSchema).max(40).default([]);
export type SpellSaveSession = z.infer<typeof spellSaveSessionSchema>;
export type SpellTargetSave = z.infer<typeof spellTargetSaveSchema>;

/** Fireball is a single instantaneous explosion, including when cast by a surge. */
export const allowsRepeatedSpellSave = (session: Pick<SpellSaveSession, 'cast'>) => session.cast.spellId !== 'fireball';

/** An unresolved original save remains recordable; these rules govern new follow-up saves. */
export function spellTargetEffectIssue(session:SpellSaveSession,index:number,combat:CombatState){
 if(!allowsRepeatedSpellSave(session))return 'single-save' as const;
 const last=session.targets[index]?.saves.at(-1);
 if(session.cast.spellId==='confusion'&&last&&last.result!=='failed')return 'target-ended' as const;
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id);
 if(area&&(area.seconds===0||area.ending))return 'area-ended' as const;
 return null;
}

export function repeatedSpellSaveIssue(session:SpellSaveSession,index:number,combat:CombatState){
 const grease=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease'&&a.selfTargetIndex===index);
 if(grease?.greaseSelf?.events.some(e=>!e.saveId))return null;
 const effect=spellTargetEffectIssue(session,index,combat);if(effect)return effect;
 if(grease)return grease.greaseSelf?'grease-trigger-needed' as const:'grease-position-needed' as const;
 const last=session.targets[index]?.saves.at(-1);
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='confusion'&&(a.selfTargetIndex??0)===index);
 if(area&&last&&(combat.classState.ownTurn||area.selfSaveDue?.saveId!==last.id))return 'self-turn-save' as const;
 return null;
}
