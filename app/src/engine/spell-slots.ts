// ============================================================
// Spell Slot Calculation (Multiclass Spellcasting)
// ============================================================
import type { AbilityKey, CharacterClass, ClassData } from './types.js';

// ---- Full caster spell slot table (PHB p.164) ----
// Index 0 = level 1, values = [1st, 2nd, 3rd, 4th, 5th, 6th, 7th, 8th, 9th]
const FULL_CASTER_SLOTS: number[][] = [
  [2, 0, 0, 0, 0, 0, 0, 0, 0],  // Lv 1
  [3, 0, 0, 0, 0, 0, 0, 0, 0],  // Lv 2
  [4, 2, 0, 0, 0, 0, 0, 0, 0],  // Lv 3
  [4, 3, 0, 0, 0, 0, 0, 0, 0],  // Lv 4
  [4, 3, 2, 0, 0, 0, 0, 0, 0],  // Lv 5
  [4, 3, 3, 0, 0, 0, 0, 0, 0],  // Lv 6
  [4, 3, 3, 1, 0, 0, 0, 0, 0],  // Lv 7
  [4, 3, 3, 2, 0, 0, 0, 0, 0],  // Lv 8
  [4, 3, 3, 3, 1, 0, 0, 0, 0],  // Lv 9
  [4, 3, 3, 3, 2, 0, 0, 0, 0],  // Lv 10
  [4, 3, 3, 3, 2, 1, 0, 0, 0],  // Lv 11
  [4, 3, 3, 3, 2, 1, 0, 0, 0],  // Lv 12
  [4, 3, 3, 3, 2, 1, 1, 0, 0],  // Lv 13
  [4, 3, 3, 3, 2, 1, 1, 0, 0],  // Lv 14
  [4, 3, 3, 3, 2, 1, 1, 1, 0],  // Lv 15
  [4, 3, 3, 3, 2, 1, 1, 1, 0],  // Lv 16
  [4, 3, 3, 3, 2, 1, 1, 1, 1],  // Lv 17
  [4, 3, 3, 3, 3, 1, 1, 1, 1],  // Lv 18
  [4, 3, 3, 3, 3, 2, 1, 1, 1],  // Lv 19
  [4, 3, 3, 3, 3, 2, 2, 1, 1],  // Lv 20
];

// ---- Half caster spell slot table (PHB p.164) ----
// Paladin, Ranger — no slots at level 1
const HALF_CASTER_SLOTS: number[][] = [
  [0, 0, 0, 0, 0],  // Lv 1
  [2, 0, 0, 0, 0],  // Lv 2
  [3, 0, 0, 0, 0],  // Lv 3
  [3, 0, 0, 0, 0],  // Lv 4
  [4, 2, 0, 0, 0],  // Lv 5
  [4, 2, 0, 0, 0],  // Lv 6
  [4, 3, 0, 0, 0],  // Lv 7
  [4, 3, 0, 0, 0],  // Lv 8
  [4, 3, 2, 0, 0],  // Lv 9
  [4, 3, 2, 0, 0],  // Lv 10
  [4, 3, 3, 0, 0],  // Lv 11
  [4, 3, 3, 0, 0],  // Lv 12
  [4, 3, 3, 1, 0],  // Lv 13
  [4, 3, 3, 1, 0],  // Lv 14
  [4, 3, 3, 2, 0],  // Lv 15
  [4, 3, 3, 2, 0],  // Lv 16
  [4, 3, 3, 3, 1],  // Lv 17
  [4, 3, 3, 3, 1],  // Lv 18
  [4, 3, 3, 3, 2],  // Lv 19
  [4, 3, 3, 3, 2],  // Lv 20
];

// Eldritch Knight / Arcane Trickster class tables (PHB 2014).
const TERTIARY_CASTER_SLOTS: number[][] = [
  [0,0,0,0,0,0,0,0,0], [0,0,0,0,0,0,0,0,0],
  [2,0,0,0,0,0,0,0,0], [3,0,0,0,0,0,0,0,0],
  [3,0,0,0,0,0,0,0,0], [3,0,0,0,0,0,0,0,0],
  [4,2,0,0,0,0,0,0,0], [4,2,0,0,0,0,0,0,0],
  [4,2,0,0,0,0,0,0,0], [4,3,0,0,0,0,0,0,0],
  [4,3,0,0,0,0,0,0,0], [4,3,0,0,0,0,0,0,0],
  [4,3,2,0,0,0,0,0,0], [4,3,2,0,0,0,0,0,0],
  [4,3,2,0,0,0,0,0,0], [4,3,3,0,0,0,0,0,0],
  [4,3,3,0,0,0,0,0,0], [4,3,3,0,0,0,0,0,0],
  [4,3,3,1,0,0,0,0,0], [4,3,3,1,0,0,0,0,0],
];

export function getSpellcastingType(
  characterClass: Pick<CharacterClass, 'classId' | 'subclassId'>,
  classData: ClassData,
): string | null {
  if (
    (characterClass.classId === 'fighter' && characterClass.subclassId === 'eldritch-knight')
    || (characterClass.classId === 'rogue' && characterClass.subclassId === 'arcane-trickster')
  ) {
    return 'tertiary';
  }
  return classData.spellcasting_type === 'third'
    ? 'tertiary'
    : classData.spellcasting_type;
}

// ---- Pact Magic table (Warlock) — PHB p.106 ----
// Format: { slots, slotLevel }
const PACT_MAGIC: { slots: number; slotLevel: number }[] = [
  { slots: 1, slotLevel: 1 },  // Lv 1
  { slots: 2, slotLevel: 1 },  // Lv 2
  { slots: 2, slotLevel: 2 },  // Lv 3
  { slots: 2, slotLevel: 2 },  // Lv 4
  { slots: 2, slotLevel: 3 },  // Lv 5
  { slots: 2, slotLevel: 3 },  // Lv 6
  { slots: 2, slotLevel: 4 },  // Lv 7
  { slots: 2, slotLevel: 4 },  // Lv 8
  { slots: 2, slotLevel: 5 },  // Lv 9
  { slots: 2, slotLevel: 5 },  // Lv 10
  { slots: 3, slotLevel: 5 },  // Lv 11
  { slots: 3, slotLevel: 5 },  // Lv 12
  { slots: 3, slotLevel: 5 },  // Lv 13
  { slots: 3, slotLevel: 5 },  // Lv 14
  { slots: 3, slotLevel: 5 },  // Lv 15
  { slots: 3, slotLevel: 5 },  // Lv 16
  { slots: 4, slotLevel: 5 },  // Lv 17
  { slots: 4, slotLevel: 5 },  // Lv 18
  { slots: 4, slotLevel: 5 },  // Lv 19
  { slots: 4, slotLevel: 5 },  // Lv 20
];

/**
 * Determine effective caster level for multiclass spell slot calculation.
 *
 * PHB p.164 rules:
 * - Full casters (bard, cleric, druid, sorcerer, wizard): count full level
 * - Half casters (paladin, ranger): count half level (round down)
 * - Tertiary casters (eldritch knight, arcane trickster): count one-third (round down)
 * - Warlock (pact magic): NOT included in this calculation
 */
export function calculateEffectiveCasterLevel(
  classes: CharacterClass[],
  classDataMap: Map<string, ClassData>
): number {
  let effectiveLevel = 0;

  for (const cls of classes) {
    const data = classDataMap.get(cls.classId);
    if (!data) continue;

    switch (getSpellcastingType(cls, data)) {
      case 'full':
        effectiveLevel += cls.level;
        break;
      case 'half':
        effectiveLevel += Math.floor(cls.level / 2);
        break;
      case 'artificer':
        effectiveLevel += Math.ceil(cls.level / 2);
        break;
      case 'tertiary':
        effectiveLevel += Math.floor(cls.level / 3);
        break;
      // 'pact' is handled separately
      default:
        break;
    }
  }

  return effectiveLevel;
}

/**
 * Calculate combined spell slots from effective caster level.
 * Returns array of 9 values: [1st, 2nd, ..., 9th] slot counts.
 */
export function calculateMulticlassSpellSlots(
  effectiveCasterLevel: number
): number[] {
  if (effectiveCasterLevel <= 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const levelIndex = Math.min(effectiveCasterLevel, 20) - 1;
  return [...FULL_CASTER_SLOTS[levelIndex]];
}

/** Use the class table unless at least two classes actually grant Spellcasting. */
export function calculateRegularSpellSlots(
  classes: CharacterClass[],
  classDataMap: Map<string, ClassData>,
): number[] {
  const casters = classes.filter(cls => {
    const data = classDataMap.get(cls.classId);
    if (!data) return false;
    const type = getSpellcastingType(cls, data);
    return (type === 'full' || type === 'artificer') ? cls.level >= 1
      : type === 'half' ? cls.level >= 2 : type === 'tertiary' && cls.level >= 3;
  });
  if (casters.length === 1) {
    const cls = casters[0];
    return getSingleClassSlots(classDataMap.get(cls.classId)!, cls.level, cls.subclassId);
  }
  return calculateMulticlassSpellSlots(calculateEffectiveCasterLevel(casters, classDataMap));
}

/**
 * Calculate pact magic slots (warlock only).
 * Returns { slots: number, slotLevel: number }
 */
export function calculatePactSlots(warlockLevel: number): {
  slots: number;
  slotLevel: number;
} {
  if (warlockLevel <= 0) return { slots: 0, slotLevel: 0 };
  const index = Math.min(warlockLevel, 20) - 1;
  return { ...PACT_MAGIC[index] };
}

/**
 * Spell slot pools for the wizard UI — kept separate per PHB p.164:
 * - regularSlots restore on Long Rest
 * - pactSlots restore on Short Rest (warlock only)
 *
 * Returns { regular: number[9], pact: { slots, slotLevel } | null }
 * Caller is responsible for rendering them as distinct UI sections.
 */
export function splitSpellSlotPools(
  regular: number[],
  pact: { slots: number; slotLevel: number } | null,
): {
  regular: number[];
  pact: { slots: number; slotLevel: number } | null;
} {
  // Pure pass-through today; centralised so the UI does not accidentally
  // re-introduce the previous "combined" array. See #2 in the bug list.
  return { regular: [...regular], pact: pact ? { ...pact } : null };
}

/**
 * Get spell slots for a single class (non-multiclass).
 */
export function getSingleClassSlots(
  classData: ClassData,
  level: number,
  subclassId?: string,
): number[] {
  if (level <= 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const levelIndex = Math.min(level, 20) - 1;

  const spellcastingType = getSpellcastingType(
    { classId: classData.id, subclassId },
    classData,
  );
  switch (spellcastingType) {
    case 'full':
      return [...FULL_CASTER_SLOTS[levelIndex]];
    case 'half':
      return [...HALF_CASTER_SLOTS[levelIndex], 0, 0, 0, 0];
    case 'artificer': {
      const effectiveLevel = Math.ceil(Math.min(level, 20) / 2);
      return [...FULL_CASTER_SLOTS[effectiveLevel - 1]];
    }
    case 'pact': {
      const pact = PACT_MAGIC[levelIndex];
      const slots = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      if (pact.slotLevel >= 1 && pact.slotLevel <= 9) {
        slots[pact.slotLevel - 1] = pact.slots;
      }
      return slots;
    }
    case 'tertiary': {
      return [...TERTIARY_CASTER_SLOTS[levelIndex]];
    }
    default:
      return [0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
}

/**
 * Determine the spellcasting ability for a multiclass character.
 * If multiple classes, uses the one with highest level.
 * If tied, uses the first one found.
 */
export function determineSpellcastingAbility(
  classes: CharacterClass[],
  classDataMap: Map<string, ClassData>
): AbilityKey | null {
  let bestAbility: AbilityKey | null = null;
  let bestLevel = 0;

  for (const cls of classes) {
    const data = classDataMap.get(cls.classId);
    if (!data) continue;
    const spellcastingType = getSpellcastingType(cls, data);
    const ability = spellcastingType === 'tertiary'
      ? 'int'
      : data.spellcasting_ability_id as AbilityKey | null;
    if (!ability || !spellcastingType || spellcastingType === 'none') continue;
    if (cls.level > bestLevel) {
      bestLevel = cls.level;
      bestAbility = ability;
    }
  }

  return bestAbility;
}

/**
 * Get cantrip count for a class at a given level.
 * Based on PHB class tables.
 */
export function getCantripCount(
  classId: string,
  level: number,
  subclassId?: string,
): number {
  if (level <= 0) return 0;
  const lvl = Math.min(level, 20);
  switch (classId) {
    // Full casters with cantrips
    case 'bard':
    case 'druid':
      return [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4][lvl - 1] ?? 0;
    case 'cleric':
      return [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5][lvl - 1] ?? 0;
    case 'sorcerer':
      return [4,4,4,5,5,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6][lvl - 1] ?? 0;
    case 'wizard':
      return [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5][lvl - 1] ?? 0;
    case 'warlock':
      return [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4][lvl - 1] ?? 0;
    case 'artificer':
      return [2,2,2,2,2,2,2,2,2,3,3,3,3,4,4,4,4,4,4,4][lvl - 1] ?? 0;
    // Half casters — no cantrips
    case 'paladin':
    case 'ranger':
      return 0;
    // Third casters (fighter Eldritch Knight / rogue Arcane Trickster)
    case 'fighter':
      if (subclassId !== 'eldritch-knight') return 0;
      return [0,0,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3][lvl - 1] ?? 0;
    case 'rogue':
      if (subclassId !== 'arcane-trickster') return 0;
      return [0,0,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3][lvl - 1] ?? 0;
    default:
      return 0;
  }
}

/**
 * Get spells known/prepared count for a class at a given level.
 * Based on PHB class descriptions.
 */
export function getSpellsKnownCount(
  classId: string,
  level: number,
  abilityMod: number
): number {
  switch (classId) {
    // Known-spell casters (fixed count by level)
    case 'bard':
      return [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22][level - 1] ?? 0;
    case 'sorcerer':
      return [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15][level - 1] ?? 0;
    case 'warlock':
      return [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15][level - 1] ?? 0;
    case 'ranger':
      return [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11][level - 1] ?? 0;

    // Prepared-spell casters (mod + level)
    case 'cleric':
    case 'druid':
      return Math.max(abilityMod + level, 1);
    case 'paladin':
      if (level < 2) return 0;
      return Math.max(abilityMod + Math.floor(level / 2), 1);
    case 'wizard':
      // Wizard: 6 + level spells in spellbook, can prepare mod + level
      return Math.max(abilityMod + level, 1);
    case 'artificer':
      return Math.max(abilityMod + Math.floor(level / 2), 1);

    default:
      return 0;
  }
}

/**
 * Centralized spellcasting ability mapping for D&D 5e classes.
 * Paladins use Charisma (PHB p.84), not Wisdom.
 * SpellStep.tsx should import this in Wave 2 instead of its hardcoded map.
 */
export const SPELLCASTING_ABILITY_MAP: Record<string, AbilityKey> = {
  bard: 'cha',
  cleric: 'wis',
  druid: 'wis',
  paladin: 'cha',
  ranger: 'wis',
  sorcerer: 'cha',
  warlock: 'cha',
  wizard: 'int',
  artificer: 'int',
};

/**
 * Return accessibility by spell level. D&D 5e does not cap the number of
 * spells known/prepared at a level by the number of slots at that level.
 */
export function getSpellsPerLevelLimit(slots: number[]): number[] {
  return slots.map((count) => count > 0 ? Number.POSITIVE_INFINITY : 0);
}
