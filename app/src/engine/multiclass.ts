// ============================================================
// Multiclass Prerequisite Checking
// ============================================================
import type { AbilityScores, AbilityKey, ClassData, CharacterClass } from './types.js';
import { parseJson } from './types.js';

export interface MulticlassCheck {
  classId: string;
  passed: boolean;
  requirements: { ability: AbilityKey; minimum: number; actual: number }[];
}

/**
 * Check if a character meets multiclass prerequisites for a given class.
 *
 * PHB p.163: To multiclass into a class, you must meet the ability score
 * prerequisites for BOTH your current class AND the new class.
 *
 * @param targetClass    The class data to check prerequisites for
 * @param abilityScores  Current ability scores (base + racial)
 */
export function checkMulticlassPrereq(
  targetClass: ClassData,
  abilityScores: AbilityScores
): MulticlassCheck {
  const prereqJson = parseJson<Record<string, number>>(
    targetClass.multiclass_prereq_json, {}
  );

  const requirements: MulticlassCheck['requirements'] = [];
  let passed = true;

  for (const [ability, minimum] of Object.entries(prereqJson)) {
    const actual = abilityScores[ability as AbilityKey] ?? 10;
    const met = actual >= minimum;
    if (!met) passed = false;
    requirements.push({
      ability: ability as AbilityKey,
      minimum,
      actual,
    });
  }

  return { classId: targetClass.id, passed, requirements };
}

/**
 * Check multiclass prerequisites for ALL classes the character has.
 * Returns an array of check results.
 */
export function checkAllMulticlassPrereqs(
  characterClasses: CharacterClass[],
  classDataMap: Map<string, ClassData>,
  abilityScores: AbilityScores
): MulticlassCheck[] {
  const results: MulticlassCheck[] = [];

  for (const cls of characterClasses) {
    const data = classDataMap.get(cls.classId);
    if (!data) continue;
    results.push(checkMulticlassPrereq(data, abilityScores));
  }

  return results;
}

/**
 * Get the proficiency gains when multiclassing into a new class.
 * PHB p.164: When you gain a level in a class other than your first,
 * you get only some of that class's starting proficiencies.
 */
export function getMulticlassProficiencies(classData: ClassData): {
  armor: string[];
  weapons: string[];
  tools: string;
  skills: number;  // number of skill choices (typically 1 from the class list)
} {
  // Standard multiclass proficiency rules (PHB p.164):
  const multiclassProfMap: Record<string, {
    armor: string[]; weapons: string[]; tools: string; skills: number;
  }> = {
    barbarian: {
      armor: ['shields'],
      weapons: ['simple-weapons', 'martial-weapons'],
      tools: '',
      skills: 0,
    },
    bard: {
      armor: ['light'],
      weapons: [],
      tools: 'One musical instrument',
      skills: 1,
    },
    cleric: {
      armor: ['light', 'medium', 'shields'],
      weapons: [],
      tools: '',
      skills: 0,
    },
    druid: {
      armor: ['light', 'medium', 'shields'],  // nonmetal only
      weapons: [],
      tools: '',
      skills: 0,
    },
    fighter: {
      armor: ['light', 'medium', 'shields'],
      weapons: ['simple-weapons', 'martial-weapons'],
      tools: '',
      skills: 0,
    },
    monk: {
      armor: [],
      weapons: ['simple-weapons', 'shortswords'],
      tools: 'One type of artisan\'s tools or one musical instrument',
      skills: 0,
    },
    paladin: {
      armor: ['light', 'medium', 'shields'],
      weapons: ['simple-weapons', 'martial-weapons'],
      tools: '',
      skills: 0,
    },
    ranger: {
      armor: ['light', 'medium', 'shields'],
      weapons: ['simple-weapons', 'martial-weapons'],
      tools: '',
      skills: 1,
    },
    rogue: {
      armor: ['light'],
      weapons: [],
      tools: 'Thieves\' tools',
      skills: 1,
    },
    sorcerer: {
      armor: [],
      weapons: [],
      tools: '',
      skills: 0,
    },
    warlock: {
      armor: ['light'],
      weapons: ['simple-weapons'],
      tools: '',
      skills: 0,
    },
    wizard: {
      armor: [],
      weapons: [],
      tools: '',
      skills: 0,
    },
  };

  return multiclassProfMap[classData.id] || {
    armor: [], weapons: [], tools: '', skills: 0,
  };
}
