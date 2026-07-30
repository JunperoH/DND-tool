// ============================================================
// Racial Bonus Helpers — Shared across AbilityStep/SpellStep/ConfirmStep
// ============================================================
import { api } from './api';
import type { RaceSummary } from './api';
import type { AbilityBonus, AbilityKey } from '@/engine/types';
import type { ChoiceSelectionMap } from './rule-choice-selections';
import { selectedOptionIdsByType } from './rule-choice-selections';
import { RACE_CHOICE_OWNER_TYPES } from './race-choice-groups';

function parseBonuses(raw: string | null): AbilityBonus[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as AbilityBonus[];
  } catch {
    /* ignore */
  }
  return [];
}

function mergeBonuses(bonuses: AbilityBonus[]): AbilityBonus[] {
  const merged: Partial<Record<AbilityKey, number>> = {};
  for (const { ability, bonus } of bonuses) {
    merged[ability] = (merged[ability] ?? 0) + bonus;
  }
  return Object.entries(merged).map(([ability, bonus]) => ({
    ability: ability as AbilityKey,
    bonus,
  }));
}

export function getDefaultRacialBonuses(
  race: RaceSummary,
  subraceId?: string,
  selections: ChoiceSelectionMap = {},
): AbilityBonus[] {
  // Variant Human replaces the normal Human +1 to all six abilities.
  const raceBonuses = subraceId === 'variant-human'
    ? []
    : parseBonuses(race.ability_bonuses_json);
  const subrace = race.subraces?.find((item) => item.id === subraceId);
  const subraceBonuses = subrace
    ? parseBonuses(subrace.ability_bonuses_json)
    : [];
  const selectedBonuses = selectedOptionIdsByType(
    selections,
    'ability_score',
    RACE_CHOICE_OWNER_TYPES,
  ).map((ability) => ({
    ability: ability as AbilityKey,
    bonus: 1,
  }));

  return mergeBonuses([
    ...raceBonuses,
    ...subraceBonuses,
    ...selectedBonuses,
  ]);
}

/**
 * Fetch the default racial ability bonuses for a race (and subrace if any).
 * Combines base race + subrace bonuses; same ability scores are summed.
 */
export async function fetchDefaultRacialBonuses(
  raceId: string,
  subraceId?: string,
  selections: ChoiceSelectionMap = {},
): Promise<AbilityBonus[]> {
  if (!raceId) return [];
  const race = await api.getRace(raceId);
  return getDefaultRacialBonuses(race, subraceId, selections);
}
