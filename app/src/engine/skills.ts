// ============================================================
// Skill Proficiency Merging
// ============================================================
import type {
  AbilityKey, ClassData, BackgroundData,
} from './types.js';
import { parseJson } from './types.js';

/**
 * Merge all skill proficiencies from race, classes, and background.
 * Deduplicates automatically (uses a Set).
 *
 * Note: The actual skill choices from class are made during character creation
 * (class.skill_count picks from class.skill_options). This function merges
 * all granted + chosen proficiencies.
 */
export function mergeSkillProficiencies(
  chosenSkills: string[],           // user-selected skills from class/background choices
  racialSkills: string[],           // from race traits (e.g. elf → perception)
  backgroundSkills: string[],       // from background
  ...additionalSources: string[][]  // database grants and rule effects
): string[] {
  const profSet = new Set<string>();

  for (const skill of racialSkills) profSet.add(skill);
  for (const skill of backgroundSkills) profSet.add(skill);
  for (const skill of chosenSkills) profSet.add(skill);
  for (const source of additionalSources) {
    for (const skill of source) profSet.add(skill);
  }

  return Array.from(profSet);
}

/**
 * Extract racial skill proficiencies from race traits.
 * Keen Senses (elf) grants perception, etc.
 * We look for known trait → skill mappings.
 */
const TRAIT_SKILL_MAP: Record<string, string> = {
  'keen-senses': 'perception',          // Elf
};

export function extractRacialSkills(traits: string[]): string[] {
  const skills: string[] = [];
  for (const trait of traits) {
    const skill = TRAIT_SKILL_MAP[trait];
    if (skill) skills.push(skill);
  }
  return skills;
}

/**
 * Extract background skill proficiencies.
 */
export function extractBackgroundSkills(bg: BackgroundData): string[] {
  return parseJson<string[]>(bg.skill_prof_json, []);
}

/**
 * Get available skill choices for a class.
 * Returns the options array and how many can be chosen.
 */
export function getClassSkillChoices(cls: ClassData): {
  options: string[];
  count: number;
} {
  return {
    options: parseJson<string[]>(cls.skill_options_json, []),
    count: cls.skill_count,
  };
}

/**
 * Validate that chosen skills don't exceed class allowances
 * and don't overlap with already-granted proficiencies.
 */
export function validateSkillChoices(
  chosen: string[],
  classOptions: string[],
  maxCount: number,
  alreadyKnown: Set<string>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (chosen.length > maxCount) {
    errors.push(`Chose ${chosen.length} skills but max is ${maxCount}`);
  }

  for (const skill of chosen) {
    if (!classOptions.includes(skill)) {
      errors.push(`${skill} is not in the class skill options`);
    }
    if (alreadyKnown.has(skill)) {
      errors.push(`${skill} is already granted by race/background`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * A multiclass character receives saving throw proficiencies only from the
 * first class taken (PHB 2014 p.164).
 */
export function mergeSavingThrows(classes: ClassData[]): Set<AbilityKey> {
  const firstClass = classes[0];
  return new Set(parseJson<AbilityKey[]>(firstClass?.saving_throws_json, []));
}
