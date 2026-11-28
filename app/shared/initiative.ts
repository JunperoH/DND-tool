import {tidesReady,consumeTides} from './tides-chaos.js';
import {tranceMinimum} from './trance-order-state.js';
import { currentAbilityCheckResult } from './ability-check-state.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { activeConditions } from './conditions.js';
import { arcaneArmor } from './arcane-armor.js';
import { presentInfusion, HELM_AWARENESS } from './infusion-attunement.js';
import { abilityCheckBonus, abilityCheckSources, cannotMakeCheck, rememberAbilityCheck, recordAbilityCheckHistory } from './ability-checks.js';
import { combatAbilityModifier, hasCombatFeature, parseCombatJson } from './combat-character.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { initiativeStateSchema, rollInitiativeSelectionSchema, closeInitiativeSelectionSchema } from './initiative-state.js';
import type { z } from 'zod';

export function wornAwarenessHelm(c: CharacterRecord, combat: CombatState) {
  const state = combat.classState.artificer.infusions;
  return state.items.find(i => {
    const present = presentInfusion(c, combat, i.id), armor = i.component ? arcaneArmor(c, combat)?.armor : null;
    return i.kind === HELM_AWARENESS && present?.item.is_equipped && state.attunement.bonds.some(b => b.infusionId === i.id)
      && (!i.component || (i.component === 'helmet' && armor?.itemKey === i.itemKey && armor.helmet));
  });
}
export const currentInitiative = (combat: CombatState) => combat.initiative?.encounters.find(e => e.id === combat.initiative?.active);
export const isSurprised = (combat: CombatState) => currentInitiative(combat)?.surprise === 'active';
export function initiativePlan(c: CharacterRecord, combat: CombatState, input: z.input<typeof rollInitiativeSelectionSchema>) {
  const choice = rollInitiativeSelectionSchema.parse(input), helm = wornAwarenessHelm(c, combat);
  const override = parseCombatJson<Record<string, number>>(c.custom_overrides_json, {}).initiative;
  const half = abilityCheckBonus(c, 'dex').bonus - combatAbilityModifier(c, 'dex');
  const bonus = (override ?? (c.derived?.snapshot.initiative ?? combatAbilityModifier(c, 'dex')) + half) + choice.extraBonus;
  const sources=abilityCheckSources(c,combat,'dex','normal',choice.fearSourceVisible),tides=tidesReady(c,combat,'check');
  const advantage = sources.advantage || !!helm || choice.otherMode === 'advantage' || choice.otherMode === 'both' || hasCombatFeature(c, 'barbarian', 7, 'feral-instinct');
  const disadvantage = choice.otherMode === 'disadvantage' || choice.otherMode === 'both' || sources.disadvantage;
  return {choice, helm, bonus, tides, floor:tranceMinimum(c,combat), mode: advantage === disadvantage ? 'normal' as const : advantage ? 'advantage' as const : 'disadvantage' as const,
    protects: !!helm && !activeConditions(c, combat).has('incapacitated')};
}
export function rollInitiative(c: CharacterRecord, combat: CombatState, input: z.input<typeof rollInitiativeSelectionSchema>, id: string, die: (sides: number) => number) {
  const {choice, helm, bonus, mode, protects, floor, tides} = initiativePlan(c, combat, input);
  if (choice.tabletopOnly && (combat.turnMode !== 'manual' || choice.surprised || choice.otherProtection)) {
    throw new CharacterRuntimeError('Quick initiative is for manual tabletop play without tracking surprise');
  }
  if (!choice.tabletopOnly && currentInitiative(combat)) throw new CharacterRuntimeError('Finish the current combat record before starting another initiative roll');
  if (cannotMakeCheck(c, combat)) throw new CharacterRuntimeError('A conscious character is required for this initiative check');
  if (choice.extraBonus && !choice.extraReason) throw new CharacterRuntimeError('Explain the additional initiative modifier');
  const dice = choice.rolls ?? Array.from({length: mode === 'normal' ? 1 : 2}, () => die(20));
  if (dice.length !== (mode === 'normal' ? 1 : 2) || dice.some(n => !Number.isInteger(n) || n < 1 || n > 20)) throw new CharacterRuntimeError('Supply the required raw d20 results for initiative');
  const total = Math.max(floor,mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + bonus;
  const check = rememberAbilityCheck(combat, {id, name: '先攻', nameEn: 'Initiative', attribute: 'dex', mode, bonus, floor, opportunity: false,
    context: helm ? `Helm of Awareness: ${helm.id}` : 'Initiative', extraReason: choice.extraReason,
    original: {id, dice, total, manual: !!choice.rolls}});
  recordAbilityCheckHistory(combat, check, check.original);
  consumeTides(c,combat,'check',id);
  if (choice.tabletopOnly) return { encounter: null, total };
  const state = combat.initiative ??= initiativeStateSchema.parse({});
  const encounter = {id, checkId: id,...(tides?{tidesOfChaos:true}:{}), result: {dice: [...dice], total, bonus, mode,...(floor>1?{d20Minimum:floor}:{})}, originalResult: {dice: [...dice], total, bonus, mode,...(floor>1?{d20Minimum:floor}:{})}, at: new Date().toISOString(), closedAt: null, firstTurnStarted: false, reactionWasUsed: combat.classState.reactionUsed,
    surprise: choice.surprised ? protects || choice.otherProtection ? 'prevented' as const : 'active' as const : 'none' as const, surpriseEndedAt: null,
    helm: helm ? {infusionId: helm.id, itemKey: helm.itemKey, name: helm.name, nameEn: helm.nameEn, preventsSurprise: protects} : null, otherProtection: choice.otherProtection};
  state.active = id; state.encounters = [encounter, ...state.encounters].slice(0, 40);
  combat.classState.ownTurn = false;
  if (encounter.surprise === 'active') combat.classState.reactionUsed = true;
  return {encounter, total};
}
export function initiativeTurnBoundary(combat: CombatState, start: boolean) {
  const encounter = currentInitiative(combat);
  if (!encounter) return;
  if (start && !encounter.firstTurnStarted) {
    encounter.firstTurnStarted = true; encounter.reactionWasUsed = false;
    if (encounter.surprise === 'active') combat.classState.reactionUsed = true;
  } else if (!start && encounter.firstTurnStarted && encounter.surprise === 'active') {
    encounter.surprise = 'ended'; encounter.surpriseEndedAt = new Date().toISOString(); combat.classState.reactionUsed = encounter.reactionWasUsed;
  }
}
export function closeInitiative(combat: CombatState, input: z.input<typeof closeInitiativeSelectionSchema>) {
  const choice = closeInitiativeSelectionSchema.parse(input), encounter = currentInitiative(combat);
  if (!encounter || encounter.id !== choice.encounterId) throw new CharacterRuntimeError('Choose the current combat record');
  if (encounter.surprise === 'active') {combat.classState.reactionUsed = encounter.reactionWasUsed; encounter.surprise = 'ended'; encounter.surpriseEndedAt = new Date().toISOString();}
  encounter.closedAt = new Date().toISOString(); combat.initiative!.active = null;
}

/** Keep settled results after the general check list is pruned by the player. */
export function syncInitiativeResults(combat: CombatState) {
  for (const encounter of combat.initiative?.encounters ?? []) {
    const check = combat.classState.abilityChecks.find(c => c.id === encounter.checkId);
    if (!check) continue;
    encounter.originalResult ??= {...encounter.result, dice: [...encounter.result.dice]};
    const result = currentAbilityCheckResult(check);
    encounter.result = {dice: [...result.dice], total: result.total, bonus: check.bonus, mode: check.mode,...(check.floor>1?{d20Minimum:check.floor}:{})};
  }
}
