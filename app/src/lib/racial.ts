// ============================================================
// Racial Bonus Helpers — Shared across AbilityStep/SpellStep/ConfirmStep
// ============================================================
import { api } from './api';
import type { AbilityBonus, AbilityKey } from '@/engine/types';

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

/**
 * Fetch the default racial ability bonuses for a race (and subrace if any).
 * Combines base race + subrace bonuses; same ability scores are summed.
 */
export async function fetchDefaultRacialBonuses(
  raceId: string,
  subraceId?: string,
): Promise<AbilityBonus[]> {
  if (!raceId) return [];
  const race = await api.getRace(raceId);
  const raceB = parseBonuses(race.ability_bonuses_json);
  const sub = race.subraces?.find((s) => s.id === subraceId);
  const subB = sub ? parseBonuses(sub.ability_bonuses_json) : [];
  const merged: Record<string, number> = {};
  for (const { ability, bonus } of [...raceB, ...subB]) {
    merged[ability] = (merged[ability] ?? 0) + bonus;
  }
  return Object.entries(merged).map(([ability, bonus]) => ({
    ability: ability as AbilityKey,
    bonus,
  }));
}