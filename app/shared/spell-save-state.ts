import {surgeVisualEvidenceSchema} from './surge-visibility-state.js';
import {confusionTurnSchema} from './confusion-turn-state.js';
import type {CombatState} from './combat.js';
import {surgeSightChoice} from './surge-sight-state.js';
import { z } from 'zod';
import { isSpellAreaActive, spellCastRecordSchema } from './spell-cast-state.js';
import { spellSaveRepeatRule } from './spell-save-repeat.js';
import { availableSaveTriggers, spellSaveTriggers } from './spell-save-triggers.js';
import { prismaticRayRollSchema } from './prismatic-spray.js';
import { symbolAreaSchema, symbolEventSchema } from './spell-symbol.js';
import { wardStateSchema } from './spell-ward-state.js';
import { realityBreakAffects, realityBreakSavePhase, realityBreakTurnSchema } from './spell-reality-break.js';
import { nathairMischiefId, nathairPulseSchema, nathairSaveTrigger } from './spell-nathair-mischief.js';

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
  nathairPulseNumber: z.number().int().positive().optional(),
  nathairDirection: z.number().int().min(1).max(8).optional(),
  prismatic: prismaticRayRollSchema.optional(),
  symbolEvent: symbolEventSchema.optional(),
  trigger: z.string().min(1).max(40).optional(),
  triggerCount: z.object({passed: z.number().int().min(0).max(3), failed: z.number().int().min(0).max(3)}).optional(),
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
  symbolArea: symbolAreaSchema.optional(),
  nathairPulse: nathairPulseSchema.optional(),
  ward: wardStateSchema.optional(),
  glyphEffectEnded: z.literal(true).optional(),
  triggerVariant: z.string().min(1).max(40).optional(),
  targets: z.array(z.object({ confusionTurns:z.array(confusionTurnSchema).max(100).optional(), name: z.string().min(1).max(100), surgeSightSourceId:z.string().uuid().optional(),surgeVisual:surgeVisualEvidenceSchema.optional(), metamagic: z.enum(['careful', 'heightened']).nullable(),
    voidEscape: z.object({ attempt: z.number().int().positive(), helper: z.string().max(100), total: z.number().int(), passed: z.boolean() }).optional(),
    realityBreak: realityBreakTurnSchema.optional(),
    nathairPulseNumber: z.number().int().positive().optional(),
    triggerProgress: z.record(z.string().min(1).max(40), z.object({
      number: z.number().int().min(1), result: z.enum(['passed', 'failed', 'immune']),
      sourceNumber: z.number().int().min(1).optional(),
      passed: z.number().int().nonnegative(), failed: z.number().int().nonnegative(),
    })).optional(),
    savesMade: z.number().int().min(0), saves: z.array(spellTargetSaveSchema).max(40) })).min(0).max(40),
});
/** Pending target work is independent of the twenty-entry casting/roll history. */
export const spellSaveSessionsSchema = z.array(spellSaveSessionSchema).max(40).default([]);
export type SpellSaveSession = z.infer<typeof spellSaveSessionSchema>;
export type SpellTargetSave = z.infer<typeof spellTargetSaveSchema>;

export function recordedSpellSaveDamageRule(session: SpellSaveSession, save: SpellTargetSave) {
  if (save.prismatic && save.prismatic.colors.every(face => face > 5)) return null;
  const phase = spellSaveTriggers(session.cast.spellId).find(phase => phase.id === save.trigger);
  if (phase) return phase.damage ? { success: phase.damage, requiresFinal: false } : null;
  return spellSaveDamageRule(session.profile, save.ability, save.number);
}

/** An unresolved original save remains recordable; these rules govern new follow-up saves. */
export function spellTargetEffectIssue(session:SpellSaveSession,index:number,combat:CombatState){
 if(session.cast.spellId===nathairMischiefId) return nathairSaveTrigger(session,index) ? null : 'nathair-pulse-needed' as const;
 if(session.cast.spellId==='reality-break'){
  const target=session.targets[index];
  if(!target)return 'target-ended' as const;
  if(target.saves.length&&!realityBreakAffects(target))return 'target-ended' as const;
  const phase=realityBreakSavePhase(target);
  if(!isSpellAreaActive(session,combat)&&phase!=='break-rift')return 'area-ended' as const;
  return phase?null:'reality-break-wait' as const;
 }
 if(session.glyphEffectEnded)return 'area-ended' as const;
 if(session.symbolArea?.phase==='ended')return 'area-ended' as const;
 if(session.cast.spellId==='ravenous-void'&&!isSpellAreaActive(session,combat))return 'area-ended' as const;
 const rule=spellSaveRepeatRule(session.cast.spellId), saves=session.targets[index]?.saves??[];
 if(rule==='once')return 'single-save' as const;
 const last=saves.at(-1);
 if(last&&spellSaveTriggers(session.cast.spellId).length&&!availableSaveTriggers(session,index).length)return 'target-ended' as const;
 if(rule==='until-success'&&last&&last.result!=='failed')return 'target-ended' as const;
 if(rule==='after-initial-failure'&&saves[0]?.number===1&&saves[0].result!=='failed')return 'target-ended' as const;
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
 if(area&&last&&((combat.turnMode==='tracked'&&combat.classState.ownTurn)||area.selfSaveDue?.saveId!==last.id))return 'self-turn-save' as const;
 return null;
}
