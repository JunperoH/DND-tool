import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { cannotAct } from './conditions.js';
import { markSearchSchema, type AbilityCheck } from './ability-check-state.js';
import type { TargetMark } from './target-mark-state.js';
import type { z } from 'zod';

export function canCheckMarkedTarget(character: CharacterRecord, combat: CombatState, mark: TargetMark) {
  return mark.state !== 'ended' && mark.remainingSeconds > 0 &&
    combat.concentrationCastId === mark.cast.id && combat.concentration === mark.cast.spellId &&
    character.spells.some(spell => spell.spell_id === mark.cast.spellId) && !cannotAct(character, combat) && !combat.classState.effects.rage;
}

/** Check eligibility at resolution, rather than trusting a selected UI bonus. */
export function activeCheckMark(character: CharacterRecord, combat: CombatState, spellId: 'hex' | 'hunters-mark', castId: string, target: string) {
  const mark = combat.classState.targetMark;
  if (!mark || mark.cast.id !== castId || mark.cast.spellId !== spellId || mark.target !== target ||
    !canCheckMarkedTarget(character, combat, mark)) {
    throw new CharacterRuntimeError('Choose the current target and still-active paid mark');
  }
  return mark;
}

export function hunterTrackingEvidence(character: CharacterRecord, combat: CombatState, attribute: AbilityCheck['attribute'], skill: string | undefined,
  search?: z.input<typeof markSearchSchema>): AbilityCheck['markEvidence'] {
  if (!search) return undefined;
  const choice = markSearchSchema.parse(search);
  const mark = activeCheckMark(character, combat, 'hunters-mark', choice.castId, choice.target);
  if (attribute !== 'wis' || !['perception', 'survival'].includes(skill ?? '')) throw new CharacterRuntimeError('Hunter’s Mark only helps Wisdom Perception or Survival checks to find its target');
  return { castId: mark.cast.id, spellId: 'hunters-mark', target: mark.target, name: mark.cast.name, nameEn: mark.cast.nameEn, affectedAbility: null, effect: 'advantage' };
}

export function hexCheckEvidence(character: CharacterRecord, combat: CombatState, castId: string, target: string, attribute: AbilityCheck['attribute']): NonNullable<AbilityCheck['markEvidence']> {
  const mark = activeCheckMark(character, combat, 'hex', castId, target);
  if (!mark.hexAbility) throw new CharacterRuntimeError('This Hex has no chosen check ability');
  return { castId, spellId: 'hex', target: mark.target, name: mark.cast.name, nameEn: mark.cast.nameEn,
    affectedAbility: mark.hexAbility, effect: attribute === mark.hexAbility ? 'disadvantage' : 'none' };
}

export function hexTargetCheckMode(attribute: AbilityCheck['attribute'], affectedAbility: AbilityCheck['attribute'], otherMode: AbilityCheck['mode'] | 'both'): AbilityCheck['mode'] {
  const advantage = (otherMode === 'advantage' || otherMode === 'both'), disadvantage = attribute === affectedAbility || otherMode === 'disadvantage' || otherMode === 'both';
  return advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
}
