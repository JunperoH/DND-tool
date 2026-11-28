import { CLOCKWORK_MAGIC, clockworkSpellTable } from '../../shared/clockwork-spells';
import { PSIONIC_SPELLS, psionicSpellTable } from '../../shared/psionic-spells';
import { psionicAssignments } from '../../shared/psionic-learning';
import type { PsionicLearning } from '../../shared/psionic-learning-state';
import type { ChoiceSelectionMap } from './rule-choice-selections';

export interface SorcererBonusLearning {
  psionic?: PsionicLearning;
  clockwork?: PsionicLearning;
}

export function isManagedSorcererSpellOwner(owner: string | null | undefined) {
  return owner === PSIONIC_SPELLS || owner === CLOCKWORK_MAGIC;
}

export function withoutManagedSorcererSpellChoices(groups: ChoiceSelectionMap): ChoiceSelectionMap {
  const result: ChoiceSelectionMap = {};
  for (const [id, choices] of Object.entries(groups)) {
    const kept = choices.filter(choice => choice.optionType !== 'spell' || !isManagedSorcererSpellOwner(choice.ownerId));
    if (kept.length) result[id] = kept;
  }
  return result;
}

export function sorcererBonusSpells(
  classes: readonly { classId: string; subclassId?: string; level: number }[],
  learning?: SorcererBonusLearning | null,
) {
  const sorcerer = classes.find(entry => entry.classId === 'sorcerer');
  if (!sorcerer) return null;
  const psionic = sorcerer.subclassId === 'aberrant-mind';
  if (!psionic && sorcerer.subclassId !== 'clockwork-soul') return null;
  const table = psionic ? psionicSpellTable : clockworkSpellTable;
  const state = psionic ? learning?.psionic : learning?.clockwork;
  const ids = psionicAssignments(state, table)
    .filter(entry => entry.at <= sorcerer.level)
    .map(entry => entry.current);
  return { owner: psionic ? PSIONIC_SPELLS : CLOCKWORK_MAGIC, ids };
}
