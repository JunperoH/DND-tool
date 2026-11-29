import { z } from 'zod';
import type { CombatState } from './combat.js';
import { demonWardSchema, devilPositionSchema, glyphFormationSchema } from './spell-glyph-placement.js';
import { spellCastRecordSchema } from './spell-cast-state.js';
import { currentAbilityCheckResult } from './ability-check-state.js';

export const demonSpells = ['summon-lesser-demons', 'summon-greater-demon'] as const;
export const isDemonSpell = (id: string) => demonSpells.some(spell => spell === id);
export const summonSpells = [...demonSpells, 'infernal-calling'] as const;
export const isTrackedSummon = (id: string): id is typeof summonSpells[number] => summonSpells.some(spell => spell === id);
const name = z.string().trim().min(1).max(100);

export const summonPositionSchema = z.object({
  name,
  location: z.string().trim().min(1).max(120),
  legalSpaces: z.literal(true),
  ward: demonWardSchema.optional(),
  devil: devilPositionSchema.optional(),
});

const d20 = z.number().int().min(1).max(20);
const modifier = z.number().int().min(-30).max(50);
const orderedTurn = z.number().int().min(1);
export const summonModifierSchema = modifier;
export const summonRollMode = z.enum(['normal', 'advantage', 'disadvantage']);
const save = z.object({
  id: z.string().uuid(), number: orderedTurn, mode: summonRollMode, dice: z.array(d20).max(2),
  bonus: modifier, total: z.number().int(), passed: z.boolean(), trueNameSpoken: z.boolean(),
  dc: z.number().int(), careful: z.literal(true).optional(),
});
export const devilSkills = ['deception', 'intimidation', 'persuasion'] as const;
const devilRoll = z.object({
  mode: summonRollMode, dice: z.array(d20).min(1).max(2), bonus: z.number().int(), total: z.number().int(),
});
const contest = z.object({
  checkId: z.string().uuid(), text: z.string().max(200), trueNameSpoken: z.boolean(),
  skill: z.enum(devilSkills), caster: devilRoll, insight: devilRoll,
});
const devilState = z.object({
  immune: z.boolean().default(false),
  manualTurn: orderedTurn.default(1),
  lastManualCommand: orderedTurn.optional(),
  pending: contest.optional(),
  last: z.object({
    text: z.string().max(200), outcome: z.enum(['willing', 'talisman', 'won', 'lost', 'tied']),
    contest: contest.optional(),
  }).optional(),
  task: z.object({text: z.string().max(200), status: z.enum(['active', 'completed', 'stopped'])}).optional(),
  lingeringDice: z.array(z.number().int().min(1).max(6)).length(3).optional(),
});
const summonSchema = z.object({
  cast: spellCastRecordSchema,
  kind: z.enum(summonSpells),
  formation: glyphFormationSchema,
  dc: z.number().int().nullable(),
  metamagicTarget: name.optional(),
  phase: z.enum(['placing', 'present', 'pending-linger', 'lingering', 'ended']),
  position: summonPositionSchema.optional(),
  initiative: z.object({ id: z.string().uuid(), die: d20, bonus: modifier, total: z.number().int() }).optional(),
  uncontrolled: z.boolean(),
  completedTurns: z.number().int().nonnegative().default(0),
  lastCasterCommandTurn: orderedTurn.optional(),
  command: z.object({ text: z.string().max(200), demonTurn: orderedTurn }).optional(),
  saves: z.array(save).max(20).default([]),
  remainingCreatures: z.number().int().min(0).max(24),
  remainingSeconds: z.number().int().min(0).max(7200),
  endedReason: z.enum(['zero-hp', 'duration', 'concentration']).optional(),
  elapsedSinceConcentration: z.number().int().min(0).max(1080).default(0),
  lingerRoll: z.number().int().min(1).max(18).optional(),
  devil: devilState.optional(),
});
export type SpellSummon = z.infer<typeof summonSchema>;
export const spellSummonsSchema = z.array(summonSchema).max(40).default([]);

export function commitDevilContest(combat: CombatState, devil: NonNullable<SpellSummon['devil']>) {
  const pending = devil.pending;
  if (!pending) return undefined;
  const check = combat.classState.abilityChecks.find(row => row.id === pending.checkId);
  if (check) {
    const final = currentAbilityCheckResult(check);
    pending.caster = {...pending.caster, dice: final.dice, total: final.total, bonus: check.bonus};
    check.opportunity = false;
    check.geniusOpen = false;
  }
  const {caster, insight, text} = pending;
  const outcome = caster.total > insight.total ? 'won' : caster.total < insight.total ? 'lost' : 'tied';
  devil.last = {text, outcome, contest: pending};
  devil.pending = undefined;
  if (outcome === 'won') devil.task = {text, status: 'active'};
  if (outcome === 'lost') devil.immune = true;
  return outcome;
}

export function loseSummonConcentration(combat: CombatState, previous: string) {
  const summon = combat.classState.spellSummons.find(row => row.cast.id === previous);
  if (!summon || !summon.cast.effective.concentration || !['placing', 'present'].includes(summon.phase)) return;
  if (summon.devil) commitDevilContest(combat, summon.devil);
  const lingers = summon.phase === 'present' &&
    (summon.kind === 'summon-greater-demon' && summon.uncontrolled || summon.devil?.immune);
  summon.phase = lingers ? 'pending-linger' : 'ended';
  summon.endedReason = 'concentration';
  summon.remainingSeconds = 0;
  summon.command = undefined;
  if (summon.devil?.task?.status === 'active') summon.devil.task.status = 'stopped';
}

export function advanceSpellSummonTime(combat: CombatState, seconds: number) {
  let completedConcentration = false;
  for (const summon of combat.classState.spellSummons) {
    if (summon.phase === 'ended') continue;
    if (summon.phase === 'pending-linger') {
      summon.elapsedSinceConcentration = Math.min(summon.devil ? 1080 : 36, summon.elapsedSinceConcentration + seconds);
      continue;
    }
    summon.remainingSeconds = Math.max(0, summon.remainingSeconds - seconds);
    if (summon.remainingSeconds) continue;
    if (summon.cast.id === combat.concentrationCastId && summon.phase !== 'lingering') completedConcentration = true;
    if (summon.devil) commitDevilContest(combat, summon.devil);
    summon.phase = 'ended';
    if (!summon.endedReason) summon.endedReason = 'duration';
    summon.command = undefined;
    if (summon.devil?.task?.status === 'active') summon.devil.task.status = 'stopped';
  }
  return completedConcentration;
}
