// ============================================================
// Racial Bonus Helpers — Shared across AbilityStep/SpellStep/ConfirmStep
// ============================================================
import { api } from './api';
import type { RaceSummary } from './api';
import {
  ABILITY_KEYS,
  type AbilityBonus,
  type AbilityKey,
  type AbilityScores,
} from '@/engine/types';
import type { ChoiceSelectionMap } from './rule-choice-selections';
import { selectedChoicesByType } from './rule-choice-selections';
import { RACE_CHOICE_OWNER_TYPES } from './race-choice-groups';
import { ancestryAbilityBonus, selectedAncestryBonuses, subraceOverrides } from '../engine/ancestry.js';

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

export function raceRequiresSubrace(race: {
  id: string;
  traits_json: string | null;
  subraces: ReadonlyArray<{ id: string }>;
}): boolean {
  if (race.subraces.length === 0 || race.id === 'human') return false;
  let traitIds: string[] = [];
  try {
    const parsed = JSON.parse(race.traits_json ?? '[]') as unknown;
    if (Array.isArray(parsed)) {
      traitIds = parsed.filter((value): value is string => typeof value === 'string');
    }
  } catch {
    traitIds = [];
  }
  if (traitIds.some((traitId) => /(?:^|-)subrace$/i.test(traitId))) {
    return true;
  }
  // Umbrella races such as Gith and MotM Genasi carry their actual ancestry
  // rules in the child entries. A complete base race such as PHB Tiefling has
  // its own traits and treats later subraces as optional variants instead.
  return traitIds.length === 0 && race.subraces.length > 1;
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
  return mergeBonuses(getRacialBonusEntries(race, subraceId, selections));
}

function getRacialBonusEntries(
  race: RaceSummary,
  subraceId?: string,
  selections: ChoiceSelectionMap = {},
): AbilityBonus[] {
  const subrace = race.subraces?.find((item) => item.id === subraceId);
  const raceBonuses = subraceId === 'variant-human' || subraceOverrides(subrace).replaceAbilityBonuses
    ? []
    : parseBonuses(race.ability_bonuses_json);
  const subraceBonuses = subrace
    ? parseBonuses(subrace.ability_bonuses_json)
    : [];
  const originalChoices = selectedChoicesByType(
    selections,
    'ability_score',
    RACE_CHOICE_OWNER_TYPES,
  ).filter(choice => !ancestryAbilityBonus(choice.metadata_json));
  const selectedBonuses = [...new Set(originalChoices.map(choice => choice.id))].map((ability) => ({
    ability: ability as AbilityKey,
    bonus: 1,
  }));

  return [
    ...raceBonuses,
    ...subraceBonuses,
    ...selectedBonuses,
    ...selectedAncestryBonuses([...(race.choices ?? []), ...(subrace?.choices ?? [])], selections),
  ].filter((entry) => entry.bonus > 0);
}

export function racialAbilitySelectionKey(selections: ChoiceSelectionMap): string {
  return selectedChoicesByType(selections, 'ability_score', RACE_CHOICE_OWNER_TYPES)
    .map(choice => `${choice.choiceId}/${choice.id}`).sort().join(',');
}

/**
 * Tasha's origin customization moves each racial increase as a whole. It does
 * not replace every ancestry with a generic pool of three +1 points.
 */
export function getRacialBonusAmounts(
  race: RaceSummary,
  subraceId?: string,
  selections: ChoiceSelectionMap = {},
): number[] {
  return getRacialBonusEntries(race, subraceId, selections)
    .map((entry) => entry.bonus)
    .sort((left, right) => right - left);
}

export interface RacialBonusValidation {
  valid: boolean;
  message?: string;
}

export function validateCustomRacialBonuses(
  expectedAmounts: readonly number[],
  bonuses: readonly AbilityBonus[],
  baseScores: AbilityScores,
  isZh = true,
): RacialBonusValidation {
  const expected = [...expectedAmounts].sort((left, right) => right - left);
  const actual = bonuses
    .map((entry) => entry.bonus)
    .sort((left, right) => right - left);

  if (expected.length !== actual.length
      || expected.some((amount, index) => amount !== actual[index])) {
    const profile = expected.map((amount) => `+${amount}`).join('/');
    return {
      valid: false,
      message: isZh ? `请按原种族加值完整分配：${profile || '无加值'}`
        : `Assign all racial ability bonuses: ${profile || 'none'}.`,
    };
  }

  const abilities = bonuses.map((entry) => entry.ability);
  if (abilities.some((ability) => !ABILITY_KEYS.includes(ability))
      || new Set(abilities).size !== abilities.length) {
    return { valid: false, message: isZh ? '每一笔种族加值必须分配给不同属性' : 'Assign each racial bonus to a different ability.' };
  }

  if (bonuses.some((entry) => baseScores[entry.ability] + entry.bonus > 20)) {
    return { valid: false, message: isZh ? '种族加值不能令属性超过 20' : 'A racial bonus cannot raise an ability score above 20.' };
  }

  return { valid: true };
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
