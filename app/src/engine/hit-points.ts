// ============================================================
// Hit Points Calculation
// ============================================================
import { type AbilityScores, type CharacterClass, abilityModifier } from './types.js';

/**
 * Calculate HP for a single class entry at a given level.
 * Level 1: hit_die max value + CON mod
 * Level 2+: each level adds either average or rolled value + CON mod
 *
 * @param hitDie     e.g. 10 for d10 (fighter)
 * @param level      class level
 * @param rolls      actual dice rolls per level (index 0 = level 1)
 *                   If empty, uses average (hitDie/2 + 1)
 * @param conMod     Constitution modifier
 */
export function calculateClassHp(
  hitDie: number,
  level: number,
  rolls: number[],
  conMod: number,
  maxFirstLevel = true,
): number {
  let hp = 0;

  for (let lv = 1; lv <= level; lv++) {
    let hitPointsFromDie: number;
    if (lv === 1 && maxFirstLevel) {
      hitPointsFromDie = hitDie;
    } else {
      const rollIndex = lv - 1;
      if (rolls.length > rollIndex && rolls[rollIndex] > 0) {
        hitPointsFromDie = rolls[rollIndex];
      } else {
        hitPointsFromDie = Math.floor(hitDie / 2) + 1;
      }
    }
    // PHB errata: a level always grants at least 1 hit point.
    hp += Math.max(hitPointsFromDie + conMod, 1);
  }

  return hp;
}

/**
 * Calculate total max HP across all classes (multiclass).
 *
 * Rules (PHB p.163):
 * - Each class contributes its own hit die + CON mod per level
 * - The hit die type depends on the class (d12 barbarian, d10 fighter, etc.)
 * - CON mod is applied per level of each class
 */
export function calculateMaxHp(
  classes: CharacterClass[],
  hitDice: Map<string, number>,  // classId → hit die value
  abilityScores: AbilityScores
): number {
  const conMod = abilityModifier(abilityScores.con);
  let totalHp = 0;

  for (const [classIndex, cls] of classes.entries()) {
    const hitDie = hitDice.get(cls.classId);
    if (!hitDie) continue;
    totalHp += calculateClassHp(
      hitDie,
      cls.level,
      cls.hitDieRolls ?? [],
      conMod,
      classIndex === 0,
    );
  }

  // Minimum HP of 1
  return Math.max(totalHp, 1);
}

/**
 * Calculate the hit dice pool for a multiclass character.
 * Returns a map of die type → count, e.g. { 10: 5, 8: 3 }
 */
export function calculateHitDicePool(
  classes: CharacterClass[],
  hitDice: Map<string, number>
): Record<number, number> {
  const pool: Record<number, number> = {};

  for (const cls of classes) {
    const die = hitDice.get(cls.classId);
    if (!die) continue;
    pool[die] = (pool[die] || 0) + cls.level;
  }

  return pool;
}
