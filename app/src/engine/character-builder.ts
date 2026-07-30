// ============================================================
// Character Builder — Main Entry Point
// ============================================================
import {
  type AbilityKey, type CharacterInput, type ComputedCharacter,
  type ClassData, type EquipmentData, type RuleDataProvider,
  parseJson,
} from './types.js';
import { computeFinalAbilityScores, computeModifiers } from './ability-scores.js';
import { calculateMaxHp } from './hit-points.js';
import { calculateProficiencyBonus, calculateTotalLevel } from './proficiency.js';
import {
  calculateEffectiveCasterLevel, calculateMulticlassSpellSlots,
  calculatePactSlots, determineSpellcastingAbility, getSpellcastingType,
} from './spell-slots.js';
import { collectFeatures } from './features.js';
import {
  mergeSkillProficiencies, extractRacialSkills, extractBackgroundSkills,
  mergeSavingThrows,
} from './skills.js';
import { checkAllMulticlassPrereqs } from './multiclass.js';
import { getMulticlassProficiencies } from './multiclass.js';
import {
  carryingCapacity, calculateTotalWeight, calculateArmorClass,
  calculateSpeed,
} from './equipment.js';

/**
 * Build a complete computed character from input data + rule data.
 */
export async function buildCharacter(
  input: CharacterInput,
  provider: RuleDataProvider
): Promise<ComputedCharacter> {
  const warnings: string[] = [];

  // ---- Load core rule data ----
  const race = await provider.getRace(input.raceId);
  const raceAbilityBonuses = parseJson(race.ability_bonuses_json, []);

  let subraceAbilityBonuses: { ability: AbilityKey; bonus: number }[] = [];
  if (input.subraceId) {
    const subrace = await provider.getSubrace(input.subraceId);
    subraceAbilityBonuses = parseJson(subrace.ability_bonuses_json, []);
  }

  // Load all class data
  const classDataMap = new Map<string, ClassData>();
  const hitDieMap = new Map<string, number>();
  for (const cls of input.classes) {
    const baseData = await provider.getClass(cls.classId);
    const spellcastingType = getSpellcastingType(cls, baseData);
    const data = spellcastingType === 'tertiary'
      ? {
          ...baseData,
          spellcasting_type: 'tertiary',
          spellcasting_ability_id: 'int',
        }
      : baseData;
    classDataMap.set(cls.classId, data);
    hitDieMap.set(cls.classId, data.hit_die);
  }

  // ---- 1. Ability Scores ----
  const allRacialBonuses = input.racialAbilityBonuses
    ?? [...raceAbilityBonuses, ...subraceAbilityBonuses];
  const featAbilityJsons: (string | null)[] = [];
  // Fetch feat ability increases for feat-type level choices
  for (const choice of input.levelChoices) {
    if (choice.type === 'feat' && choice.featId) {
      try {
        const feat = await provider.getFeat(choice.featId);
        featAbilityJsons.push(feat.ability_increase_json);
      } catch {
        featAbilityJsons.push(null);
      }
    }
  }

  const finalAbilityScores = computeFinalAbilityScores(
    input.baseAbilityScores,
    allRacialBonuses,
    input.levelChoices,
    featAbilityJsons
  );
  const mods = computeModifiers(finalAbilityScores);

  // ---- 2. Total Level & Proficiency ----
  const totalLevel = calculateTotalLevel(input.classes);
  const proficiencyBonus = calculateProficiencyBonus(totalLevel);

  // ---- 3. Hit Points ----
  const maxHp = calculateMaxHp(input.classes, hitDieMap, finalAbilityScores);

  // ---- 4. Saving Throws ----
  const classDataArray = input.classes.map(c => classDataMap.get(c.classId)!).filter(Boolean);
  const savingThrowProfs = mergeSavingThrows(classDataArray);

  // ---- 5. Skills ----
  const raceTraits = parseJson<string[]>(race.traits_json, []);
  const racialSkills = extractRacialSkills(raceTraits);

  let backgroundSkills: string[] = [];
  try {
    const bg = await provider.getBackground(input.backgroundId);
    backgroundSkills = extractBackgroundSkills(bg);
  } catch {
    warnings.push(`Background '${input.backgroundId}' not found`);
  }

  const allSkills = mergeSkillProficiencies(
    input.skillProficiencies,
    racialSkills,
    backgroundSkills
  );

  // ---- 6. Features ----
  const features = await collectFeatures(
    input.classes,
    input.raceId,
    input.subraceId,
    input.backgroundId,
    provider
  );

  // ---- 7. Spellcasting ----
  const spellcastingAbility = determineSpellcastingAbility(input.classes, classDataMap);
  const effectiveCasterLevel = calculateEffectiveCasterLevel(input.classes, classDataMap);
  const spellSlots = calculateMulticlassSpellSlots(effectiveCasterLevel);

  // Pact magic (warlock) — separate from multiclass slots
  const warlockClass = input.classes.find(c => {
    const data = classDataMap.get(c.classId);
    return data && getSpellcastingType(c, data) === 'pact';
  });
  let pactSlots = 0;
  let pactLevel = 0;
  if (warlockClass) {
    const pact = calculatePactSlots(warlockClass.level);
    pactSlots = pact.slots;
    pactLevel = pact.slotLevel;
  }

  // ---- 8. Equipment & Encumbrance ----
  const equipmentMap = new Map<string, EquipmentData>();
  let hasShield = false;
  let equippedArmor: EquipmentData | null = null;
  let isBarbarianUnarmored = false;
  let isMonkUnarmored = false;

  // Check for special class features
  for (const cls of input.classes) {
    if (cls.classId === 'barbarian') {
      isBarbarianUnarmored = true;
    }
    if (cls.classId === 'monk') {
      isMonkUnarmored = true;
    }
  }

  // Process inventory
  if (input.inventory) {
    for (const entry of input.inventory) {
      if (entry.equipmentId && entry.isEquipped) {
        try {
          const equip = await provider.getEquipment(entry.equipmentId);
          equipmentMap.set(equip.id, equip);
          const isShield = equip.id === 'shield'
            || equip.subcategory?.toLowerCase() === 'shield';
          if (isShield) {
            hasShield = true;
          } else if (equip.category === 'armor') {
            equippedArmor = equip;
          }
        } catch {
          // equipment not found
        }
      }
    }
  }

  const armorClass = calculateArmorClass(
    equippedArmor,
    hasShield,
    mods.dex,
    mods.con,
    mods.wis,
    isBarbarianUnarmored && !equippedArmor,
    isMonkUnarmored && !equippedArmor,
  );

  const speed = calculateSpeed(
    race.speed,
    equippedArmor,
    finalAbilityScores.str,
    race.id === 'dwarf',
  );

  // Weight
  const allEquipmentMap = new Map<string, EquipmentData>();
  if (input.inventory) {
    for (const entry of input.inventory) {
      if (entry.equipmentId) {
        try {
          const equip = await provider.getEquipment(entry.equipmentId);
          allEquipmentMap.set(equip.id, equip);
        } catch {
          // skip
        }
      }
    }
  }
  const totalWeight = calculateTotalWeight(input.inventory || [], allEquipmentMap);
  const cap = carryingCapacity(finalAbilityScores.str);

  // ---- 9. Multiclass Prerequisite Check ----
  if (input.classes.length > 1) {
    const mcChecks = checkAllMulticlassPrereqs(input.classes, classDataMap, finalAbilityScores);
    for (const check of mcChecks) {
      if (!check.passed) {
        const failed = check.requirements
          .filter(r => r.actual < r.minimum)
          .map(r => `${r.ability} ${r.actual} < ${r.minimum}`)
          .join(', ');
        warnings.push(`Multiclass prereq not met for ${check.classId}: ${failed}`);
      }
    }
  }

  // ---- 10. Collect proficiencies ----
  const armorProfs: string[] = [];
  const weaponProfs: string[] = [];
  const toolProfs: string[] = [];
  const languages: string[] = parseJson(race.languages_json, []);

  for (const [classIndex, cls] of input.classes.entries()) {
    const data = classDataMap.get(cls.classId);
    if (!data) continue;
    if (classIndex === 0) {
      armorProfs.push(...parseJson<string[]>(data.armor_prof_json, []));
      weaponProfs.push(...parseJson<string[]>(data.weapon_prof_json, []));
      if (data.tool_prof_desc_zh) toolProfs.push(data.tool_prof_desc_zh);
    } else {
      const multiclassProfs = getMulticlassProficiencies(data);
      armorProfs.push(...multiclassProfs.armor);
      weaponProfs.push(...multiclassProfs.weapons);
      if (multiclassProfs.tools) toolProfs.push(multiclassProfs.tools);
    }
  }

  if (input.toolProficiencies) {
    toolProfs.push(...input.toolProficiencies);
  }
  if (input.languages) {
    languages.push(...input.languages);
  }

  // ---- Assemble output ----
  return {
    input,
    abilityScores: finalAbilityScores,
    abilityModifiers: mods,
    maxHp,
    proficiencyBonus,
    speed,
    armorClass,
    initiative: mods.dex,
    savingThrowProfs,
    skillProfs: new Set(allSkills),
    armorProfs: [...new Set(armorProfs)],
    weaponProfs: [...new Set(weaponProfs)],
    toolProfs,
    languages: [...new Set(languages)],
    features,
    spellcastingAbility,
    effectiveCasterLevel,
    spellSlots,
    pactSlots,
    pactLevel,
    totalWeight,
    carryingCapacity: cap,
    warnings,
  };
}
