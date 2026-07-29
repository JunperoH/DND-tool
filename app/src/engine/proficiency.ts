// ============================================================
// Proficiency Bonus
// ============================================================
import type { CharacterClass } from './types.js';

/**
 * Calculate proficiency bonus based on total character level.
 * Formula: floor((totalLevel - 1) / 4) + 2
 *
 * Level  1-4:  +2
 * Level  5-8:  +3
 * Level  9-12: +4
 * Level 13-16: +5
 * Level 17-20: +6
 */
export function calculateProficiencyBonus(totalLevel: number): number {
  return Math.floor((totalLevel - 1) / 4) + 2;
}

/**
 * Sum total character level across all classes.
 */
export function calculateTotalLevel(classes: CharacterClass[]): number {
  return classes.reduce((sum, cls) => sum + cls.level, 0);
}
