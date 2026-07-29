// ============================================================
// Ability Score Calculation
// ============================================================
import {
  type AbilityScores, type AbilityKey, type AbilityBonus, type LevelChoice,
  ABILITY_KEYS, STANDARD_ARRAY, POINT_BUY_COST, POINT_BUY_TOTAL,
  POINT_BUY_MIN, POINT_BUY_MAX, abilityModifier,
} from './types.js';

/**
 * Create default ability scores (all 10)
 */
export function defaultAbilityScores(): AbilityScores {
  return { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
}

/**
 * Standard array preset: assign [15,14,13,12,10,8] in order
 * User should rearrange as needed — this just returns the pool.
 */
export function standardArrayScores(assignment: AbilityKey[]): AbilityScores {
  const scores = defaultAbilityScores();
  assignment.forEach((key, i) => {
    if (i < STANDARD_ARRAY.length) {
      scores[key] = STANDARD_ARRAY[i];
    }
  });
  return scores;
}

/**
 * Point-buy: validate that total cost ≤ 27 and each score is 8-15
 */
export function validatePointBuy(scores: AbilityScores): {
  valid: boolean;
  totalCost: number;
  errors: string[];
} {
  const errors: string[] = [];
  let totalCost = 0;

  for (const key of ABILITY_KEYS) {
    const val = scores[key];
    if (val < POINT_BUY_MIN || val > POINT_BUY_MAX) {
      errors.push(`${key}: ${val} out of range [${POINT_BUY_MIN}-${POINT_BUY_MAX}]`);
    }
    totalCost += POINT_BUY_COST[val] ?? 0;
  }

  if (totalCost < POINT_BUY_TOTAL) {
    errors.push("不足27点");
  }

  if (totalCost > POINT_BUY_TOTAL) {
    errors.push(`Total cost ${totalCost} exceeds ${POINT_BUY_TOTAL} points`);
  }

  return { valid: errors.length === 0, totalCost, errors };
}

/**
 * Roll 4d6, drop lowest, sum the top 3. Repeat 6 times.
 * Returns sorted descending array of 6 ability values.
 */
export function rollAbilityScores(
  rollFn: () => number = () => Math.floor(Math.random() * 6) + 1
): number[] {
  const results: number[] = [];
  for (let i = 0; i < 6; i++) {
    const dice = [rollFn(), rollFn(), rollFn(), rollFn()];
    dice.sort((a, b) => a - b);
    // Drop lowest
    results.push(dice[1] + dice[2] + dice[3]);
  }
  return results.sort((a, b) => b - a);
}

/**
 * Apply racial ability bonuses on top of base scores
 */
export function applyRacialBonuses(
  base: AbilityScores,
  racialBonuses: AbilityBonus[]
): AbilityScores {
  const result = { ...base };
  for (const { ability, bonus } of racialBonuses) {
    result[ability] += bonus;
  }
  return result;
}

/**
 * Apply ASI/feat ability increases from level choices
 */
export function applyLevelChoiceBonuses(
  base: AbilityScores,
  choices: LevelChoice[]
): AbilityScores {
  const result = { ...base };
  for (const choice of choices) {
    if (choice.type === 'asi' && choice.abilityIncreases) {
      let remainingIncrease = 2;
      for (const [key, bonus] of Object.entries(choice.abilityIncreases)) {
        if (!ABILITY_KEYS.includes(key as AbilityKey) || remainingIncrease <= 0) continue;
        const requested = Math.max(Math.floor(Number(bonus) || 0), 0);
        const applied = Math.min(requested, remainingIncrease);
        result[key as AbilityKey] = Math.min(result[key as AbilityKey] + applied, 20);
        remainingIncrease -= applied;
      }
    }
    // Feat ability increases are handled via the feat's ability_increase_json
    // The caller should pass feat bonuses through applyFeatBonuses separately
  }
  return result;
}

/**
 * Apply feat-granted ability increases
 */
export function applyFeatBonuses(
  base: AbilityScores,
  featAbilityJson: string | null
): AbilityScores {
  if (!featAbilityJson) return base;
  const result = { ...base };
  try {
    const increases = JSON.parse(featAbilityJson) as Record<string, number>;
    for (const [key, bonus] of Object.entries(increases)) {
      if (ABILITY_KEYS.includes(key as AbilityKey)) {
        result[key as AbilityKey] = Math.min(result[key as AbilityKey] + bonus, 20);
      }
    }
  } catch {
    // ignore invalid JSON
  }
  return result;
}

/**
 * Full pipeline: base → racial → ASI/feat bonuses → final scores
 */
export function computeFinalAbilityScores(
  base: AbilityScores,
  racialBonuses: AbilityBonus[],
  levelChoices: LevelChoice[],
  featAbilityJsons: (string | null)[]
): AbilityScores {
  let scores = applyRacialBonuses(base, racialBonuses);
  scores = applyLevelChoiceBonuses(scores, levelChoices);
  for (const json of featAbilityJsons) {
    scores = applyFeatBonuses(scores, json);
  }
  return scores;
}

/**
 * Compute modifiers for all ability scores
 */
export function computeModifiers(scores: AbilityScores): Record<AbilityKey, number> {
  const mods = {} as Record<AbilityKey, number>;
  for (const key of ABILITY_KEYS) {
    mods[key] = abilityModifier(scores[key]);
  }
  return mods;
}
