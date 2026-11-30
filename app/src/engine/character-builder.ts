import {CLOCKWORK_MAGIC,defaultClockworkSpells} from '../../shared/clockwork-spells.js';
import {PSIONIC_SPELLS,defaultPsionicSpells} from '../../shared/psionic-spells.js';
import {EYES_OF_THE_DARK,SHADOW_DARKVISION} from '../../shared/shadow-magic.js';
import { effectiveRangerChoices } from '../../shared/ranger-feature-choice.js';
import { resolveFightingStyles, duelingDamage } from '../../shared/weapon-styles.js';
// ============================================================
// Character Builder — Main Entry Point
// ============================================================
import {
  ABILITY_KEYS, type AbilityBonus, type AbilityKey,
  type CharacterInput, type ComputedCharacter,
  type ClassData, type EquipmentData, type RuleDataProvider,
  parseJson,
} from './types.js';
import { computeFinalAbilityScores, computeModifiers } from './ability-scores.js';
import { isMonkWeapon, martialArtsDie } from '../../shared/martial-arts.js';
import { calculateMaxHp } from './hit-points.js';
import { calculateProficiencyBonus, calculateTotalLevel } from './proficiency.js';
import {
  calculateEffectiveCasterLevel, calculateRegularSpellSlots,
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
  calculateWeaponAttackProfile,
  calculateSpeed,
} from './equipment.js';
import {
  abilityBonusesFromInterpretation,
  interpretRuleSources,
  type RuleEvaluationContext,
} from './rule-interpreter.js';
import { collectRuleSources } from './rule-sources.js';
import { calculateSkillBonus } from './skill-proficiency.js';
import { inheritedRaceTraitIds, selectedAncestryBonuses, selectedAncestrySize, subraceOverrides } from './ancestry.js';

/**
 * Build a complete computed character from input data + rule data.
 */
export async function buildCharacter(
  input: CharacterInput,
  provider: RuleDataProvider
): Promise<ComputedCharacter> {
  input = { ...input, ruleChoices: effectiveRangerChoices(input.ruleChoices ?? []) };
  const warnings: string[] = [];

  // ---- Load core rule data ----
  const race = await provider.getRace(input.raceId);
  const subrace = input.subraceId ? await provider.getSubrace(input.subraceId) : undefined;
  const raceAbilityBonuses = subraceOverrides(subrace).replaceAbilityBonuses
    ? [] : parseJson<AbilityBonus[]>(race.ability_bonuses_json, []);
  const subraceAbilityBonuses = parseJson<AbilityBonus[]>(subrace?.ability_bonuses_json, []);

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

  const totalLevel = calculateTotalLevel(input.classes);
  const proficiencyBonus = input.proficiencyBonusOverride ?? calculateProficiencyBonus(totalLevel);
  const classLevels = Object.fromEntries(
    input.classes.map((item) => [item.classId, item.level]),
  );
  const collectedRules = await collectRuleSources(input, provider);
  const selectedFeatIds = [
    ...new Set([
      ...collectedRules.backgroundFeatIds,
      ...(input.selectedFeatIds ?? []),
      ...input.levelChoices
        .filter((choice) => choice.type === 'feat' && choice.featId)
        .map((choice) => choice.featId!),
      ...(input.ruleChoices ?? [])
        .filter((choice) => choice.optionType === 'feat')
        .map((choice) => choice.optionId),
    ]),
  ];
  const preliminaryContext: RuleEvaluationContext = {
    totalLevel,
    classLevels,
    abilityScores: input.baseAbilityScores,
    proficiencyBonus,
    activeIds: collectedRules.activeIds,
    selectedOptions: input.ruleChoices,
  };
  const preliminaryRules = interpretRuleSources(
    collectedRules.sources,
    preliminaryContext,
  );

  // ---- 1. Ability Scores ----
  const interpretedRacialBonuses = abilityBonusesFromInterpretation(
    preliminaryRules,
    ['race', 'subrace'],
  );
  const databaseRacialBonuses = ABILITY_KEYS
    .filter((ability) => interpretedRacialBonuses[ability])
    .map((ability): AbilityBonus => ({
      ability,
      bonus: interpretedRacialBonuses[ability] ?? 0,
    }));
  const ancestryPicks: Record<string, { id: string }[]> = {};
  for (const option of input.ruleChoices ?? []) {
    if (option.ownerType !== 'race' && option.ownerType !== 'subrace') continue;
    (ancestryPicks[option.choiceId] ??= []).push({ id: option.optionId });
  }
  const allRacialBonuses = input.racialAbilityBonuses
    ?? [
      ...(databaseRacialBonuses.length > 0 ? databaseRacialBonuses : [...raceAbilityBonuses, ...subraceAbilityBonuses]),
      ...selectedAncestryBonuses([...(race.choices ?? []), ...(subrace?.choices ?? [])], ancestryPicks),
    ];
  const featAbilityJsons: (string | null)[] = [];
  for (const featId of selectedFeatIds) {
    const interpretedFeatBonuses = abilityBonusesFromInterpretation(
      preliminaryRules,
      ['feat'],
      [featId],
    );
    for (const option of input.ruleChoices ?? []) {
      if (option.ownerType !== 'feat'
          || option.ownerId !== featId
          || option.optionType !== 'ability_score') {
        continue;
      }
      const ability = option.optionId as AbilityKey;
      if (ABILITY_KEYS.includes(ability)) {
        interpretedFeatBonuses[ability] =
          (interpretedFeatBonuses[ability] ?? 0) + 1;
      }
    }
    if (Object.keys(interpretedFeatBonuses).length > 0) {
      featAbilityJsons.push(JSON.stringify(interpretedFeatBonuses));
      continue;
    }
    try {
      const feat = await provider.getFeat(featId);
      featAbilityJsons.push(feat.ability_increase_json);
    } catch {
      featAbilityJsons.push(null);
    }
  }

  const finalAbilityScores = input.abilityScoresAreFinal
    ? { ...input.baseAbilityScores }
    : computeFinalAbilityScores(
        input.baseAbilityScores,
        allRacialBonuses,
        input.levelChoices,
        featAbilityJsons
      );
  const mods = computeModifiers(finalAbilityScores);

  // ---- 2. Total Level & Proficiency ----
  // Values were calculated before ability effects so the interpreter could
  // resolve level and proficiency references.

  // ---- 3. Saving Throws ----
  const classDataArray = input.classes.map(c => classDataMap.get(c.classId)!).filter(Boolean);
  const savingThrowProfs = mergeSavingThrows(classDataArray);

  // ---- 4. Skills ----
  const raceTraits = inheritedRaceTraitIds(race, subrace);
  const racialSkills = extractRacialSkills(raceTraits);

  let backgroundSkills: string[] = [];
  if (input.customBackground) {
    backgroundSkills = input.customBackground.skillProficiencies;
  } else {
    try {
      const bg = await provider.getBackground(input.backgroundId);
      backgroundSkills = extractBackgroundSkills(bg);
    } catch {
      warnings.push(`Background '${input.backgroundId}' not found`);
    }
  }
  const knownSkillProficiencies = mergeSkillProficiencies(
    input.skillProficiencies,
    racialSkills,
    backgroundSkills,
  );
  const skillProficiencyActiveIds = knownSkillProficiencies.map((skillId) =>
    `ID_PROFICIENCY_SKILL_${skillId.replace(/[^a-z0-9]/gi, '').toUpperCase()}`,
  );

  // ---- 5. Features ----
  const features = await collectFeatures(
    input.classes,
    input.raceId,
    input.subraceId,
    input.backgroundId,
    provider,
    input.ruleChoices,
    selectedFeatIds,
    input.customBackground,
  );
  if (input.classes.some((entry) => entry.classId === 'monk' && entry.level >= 14) && features.some((feature) => feature.id === 'diamond-soul')) {
    for (const ability of ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const) {
      savingThrowProfs.add(ability);
    }
  }

  // ---- 6. Spellcasting ----
  const spellcastingAbility = determineSpellcastingAbility(input.classes, classDataMap);
  const effectiveCasterLevel = calculateEffectiveCasterLevel(input.classes, classDataMap);
  const spellSlots = calculateRegularSpellSlots(input.classes, classDataMap);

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

  // ---- 7. Equipment & Encumbrance ----
  const equipmentMap = new Map<string, EquipmentData>();
  const inventoryWeapons: Array<{
    equipment: EquipmentData;
    isEquipped: boolean;
  }> = [];
  const equippedWeapons: EquipmentData[] = [];
  let hasShield = false;
  let shieldEnhancement = 0;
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
      if (!entry.equipmentId || entry.quantity <= 0) continue;
      try {
        const rule = await provider.getEquipment(entry.equipmentId);
        const equip = entry.customName ? { ...rule, name_zh: entry.customName, name_en: entry.customName } : rule;
        equipmentMap.set(equip.id, equip);
        if (equip.category === 'weapon') {
          inventoryWeapons.push({ equipment: equip, isEquipped: entry.isEquipped });
        }
        if (!entry.isEquipped) continue;
        const isShield = equip.id === 'shield'
          || equip.subcategory?.toLowerCase() === 'shield';
        if (isShield) {
          hasShield = true;
          shieldEnhancement = equip.enhancement_bonus ?? 0;
        } else if (equip.category === 'armor') {
          equippedArmor = equip;
        } else if (equip.category === 'weapon') {
          equippedWeapons.push(equip);
        }
      } catch {
        // equipment not found
      }
    }
  }

  const equippedTags = new Set<string>();
  equippedTags.add(equippedArmor ? '[armor:any]' : '[armor:none]');
  if (equippedArmor?.subcategory) equippedTags.add(`[armor:${equippedArmor.subcategory.toLowerCase()}]`);
  if (hasShield) equippedTags.add('[secondary:shield]');
  if (equippedWeapons[0]) {
    equippedTags.add('[primary:any]');
    const properties = parseJson<string[]>(
      equippedWeapons[0].properties_json,
      [],
    ).map((property) => property.toLowerCase());
    if (properties.includes('versatile')) equippedTags.add('[primary:versatile]');
  }
  if (equippedWeapons[1]) equippedTags.add('[secondary:any]');

  const ruleInterpretation = interpretRuleSources(
    collectedRules.sources,
    {
      ...preliminaryContext,
      abilityScores: finalAbilityScores,
      equippedTags,
      activeIds: [
        ...collectedRules.activeIds,
        ...skillProficiencyActiveIds,
      ],
    },
  );
  const statNumeric = (target: string) =>
    ruleInterpretation.stats[target]?.numeric ?? 0;

  // ---- 8. Hit Points, AC, speed and initiative effects ----
  const baseMaxHp = calculateMaxHp(input.classes, hitDieMap, finalAbilityScores);
  const maxHp = Math.max(1, baseMaxHp + Math.floor(statNumeric('hp')));

  const mediumArmorDexterityCap = statNumeric('ac:armored:dexterity:cap');
  const effectiveArmor = equippedArmor && mediumArmorDexterityCap > 0
    ? {
        ...equippedArmor,
        dex_bonus_max: Math.max(
          equippedArmor.dex_bonus_max ?? 0,
          mediumArmorDexterityCap,
        ),
      }
    : equippedArmor;
  let armorClass = calculateArmorClass(
    effectiveArmor,
    hasShield,
    mods.dex,
    mods.con,
    mods.wis,
    isBarbarianUnarmored && !equippedArmor,
    isMonkUnarmored && !equippedArmor,
  );
  if (!equippedArmor && statNumeric('ac:calculation') > 0) {
    // Alternative unarmored formulas replace base AC; an equipped shield still adds its bonus.
    armorClass = Math.max(armorClass, statNumeric('ac:calculation') + (hasShield ? 2 : 0));
  }
  armorClass += statNumeric('ac:misc') + shieldEnhancement;

  const interpretedBaseSpeed = statNumeric('innate speed') || race.speed;
  const speed = calculateSpeed(
    interpretedBaseSpeed + statNumeric('innate speed:misc'),
    equippedArmor,
    finalAbilityScores.str,
    race.id === 'dwarf',
  );

  // Weight
  const totalWeight = calculateTotalWeight(input.inventory || [], equipmentMap);
  const capMultiplier = ruleInterpretation.capabilities.includes(
    'weight-capacity-doubled',
  ) ? 2 : 1;
  const cap = carryingCapacity(finalAbilityScores.str) * capMultiplier;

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

  // ---- 10. Collect proficiencies and languages ----
  const armorProfs: string[] = [...ruleInterpretation.armorProficiencies];
  const weaponProfs: string[] = [...ruleInterpretation.weaponProficiencies];
  const toolProfs: string[] = [...ruleInterpretation.toolProficiencies];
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
  if (input.customBackground) {
    toolProfs.push(...input.customBackground.toolProficiencies);
  }
  if (input.languages) {
    languages.push(...input.languages);
  }
  if (input.customBackground) {
    languages.push(...input.customBackground.languages);
  }
  languages.push(...ruleInterpretation.languages);
  if(input.classes.some(c=>c.classId==='sorcerer'&&c.subclassId==='draconic'&&c.level>=1)&&features.some(f=>f.id==='dragon-ancestor'))languages.push('draconic');
  if(input.classes.some(c=>c.classId==='sorcerer'&&c.subclassId==='storm-sorcery'&&c.level>=1)&&features.some(f=>f.id==='storm-sorcery--wind-speaker--lvl1'))languages.push('primordial');
  if (armorProfs.includes('all-armor')) {
    armorProfs.push('light', 'medium', 'heavy');
  }

  const effectSkills = ruleInterpretation.effects
    .filter((effect) =>
      effect.status === 'applied'
      && effect.category === 'skill'
      && effect.relation.target?.endsWith(':proficiency'))
    .map((effect) => effect.relation.target!.split(':')[0].replace(/ /g, '-'));
  const allSkills = mergeSkillProficiencies(
    input.skillProficiencies,
    racialSkills,
    backgroundSkills,
    ruleInterpretation.skillProficiencies,
    effectSkills,
  );
  const skillExpertise = new Set(
    [
      ...ruleInterpretation.effects
      .filter((effect) =>
        effect.status === 'applied'
        && effect.category === 'skill'
        && effect.relation.target?.endsWith(':proficiency')
        && effect.bonusGroup === 'double')
      .map((effect) => effect.relation.target!.split(':')[0].replace(/ /g, '-')),
      ...(input.ruleChoices ?? [])
        .filter((choice) => choice.optionType === 'skill_expertise')
        .map((choice) => choice.optionId),
    ],
  );
  const toolExpertise = new Set(
    (input.ruleChoices ?? [])
      .filter((choice) => choice.optionType === 'tool_expertise')
      .map((choice) => choice.optionId),
  );
  const skillMiscBonuses: Record<string, number> = {};
  const halfUpSkills = new Set<string>();
  for (const effect of ruleInterpretation.effects) {
    if (effect.status !== 'applied' || effect.category !== 'skill') continue;
    const target = effect.relation.target;
    if (!target?.endsWith(':misc')) continue;
    const skillId = target.slice(0, -':misc'.length).replace(/ /g, '-');
    if (effect.rawValue === 'proficiency:half:up') {
      halfUpSkills.add(skillId);
      continue;
    }
    if (effect.rawValue === 'proficiency:half:down') continue;
    if (typeof effect.resolvedValue === 'number') {
      skillMiscBonuses[skillId] =
        (skillMiscBonuses[skillId] ?? 0) + effect.resolvedValue;
    }
  }
  const hasJackOfAllTrades = features.some(
    (feature) => feature.id === 'jack-of-all-trades',
  );
  const skillHalfProficiency: Record<string, 'up' | 'down'> = {};
  const skillData = await provider.getSkills();
  const proficientSkillSet = new Set(allSkills);
  for (const skill of skillData) {
    if (proficientSkillSet.has(skill.id)) continue;
    if (halfUpSkills.has(skill.id)) skillHalfProficiency[skill.id] = 'up';
    else if (hasJackOfAllTrades) skillHalfProficiency[skill.id] = 'down';
  }
  const skillBonuses = Object.fromEntries(skillData.map((skill) => {
    const state = skillExpertise.has(skill.id)
      ? 'expertise'
      : proficientSkillSet.has(skill.id)
        ? 'proficient'
        : skillHalfProficiency[skill.id] === 'up'
          ? 'half-up'
          : skillHalfProficiency[skill.id] === 'down'
            ? 'half-down'
            : 'none';
    return [
      skill.id,
      calculateSkillBonus(
        mods[skill.ability_id],
        proficiencyBonus,
        state,
        skillMiscBonuses[skill.id] ?? 0,
      ),
    ];
  }));

  for (const diagnostic of ruleInterpretation.diagnostics) {
    if (diagnostic.severity === 'info') continue;
    warnings.push(
      `[${diagnostic.code}] ${diagnostic.ownerType}:${diagnostic.ownerId} — ${diagnostic.message}`,
    );
  }

  const normalizedWeaponProfs = [...new Set(weaponProfs)];
  const monkLevel = input.classes.find((entry) => entry.classId === 'monk')?.level ?? 0;
  const monkDie = monkLevel > 0 && features.some((feature) => feature.id === 'martial-arts')
    && !equippedArmor && !hasShield && equippedWeapons.every(isMonkWeapon) ? martialArtsDie(monkLevel) : 0;
  const styles = resolveFightingStyles(classLevels, new Set(features.map((entry) => entry.id)), input.ruleChoices ?? []);
  const equippedWeaponQuantity = (input.inventory ?? []).reduce((sum, entry) => sum + (entry.isEquipped && entry.quantity > 0 && equippedWeapons.some((weapon) => weapon.id === entry.equipmentId) ? entry.quantity : 0), 0);
  const weaponAttacks = inventoryWeapons.map(({ equipment, isEquipped }) =>
    calculateWeaponAttackProfile(
      equipment,
      mods,
      proficiencyBonus,
      normalizedWeaponProfs,
      isEquipped,
      monkDie,
      duelingDamage(equipment, 'one', isEquipped && equippedWeaponQuantity === 1, styles.dueling),
    ));

  // ---- Assemble output ----
  return {
    size: selectedAncestrySize(race, ancestryPicks),
    input,
    abilityScores: finalAbilityScores,
    abilityModifiers: mods,
    maxHp,
    proficiencyBonus,
    speed,
    armorClass,
    initiative: mods.dex + statNumeric('initiative'),
    savingThrowProfs,
    skillProfs: new Set(allSkills),
    armorProfs: [...new Set(armorProfs)],
    weaponProfs: normalizedWeaponProfs,
    toolProfs: [...new Set(toolProfs)],
    toolExpertise,
    languages: [...new Set(languages)],
    skillExpertise,
    skillHalfProficiency,
    skillBonuses,
    features,
    ruleInterpretation,
    resistances: ruleInterpretation.resistances,
    visions: [...new Set([...ruleInterpretation.visions,...(input.classes.some(c=>c.classId==='sorcerer'&&c.subclassId==='shadow-magic'&&c.level>=1)&&features.some(f=>f.id===EYES_OF_THE_DARK)?[SHADOW_DARKVISION]:[])])],
    capabilities: ruleInterpretation.capabilities,
    grantedSpells: [...input.classes.filter(c=>c.classId==='sorcerer'&&c.subclassId==='clockwork-soul'&&features.some(f=>f.id===CLOCKWORK_MAGIC)).flatMap(c=>defaultClockworkSpells(c.level).map(s=>({id:s.spell,prepared:false,spellcastingSource:'sorcerer',grantOwnerType:'class_feature',grantOwnerId:CLOCKWORK_MAGIC}))),...ruleInterpretation.spells.filter(s=>s.grantOwnerId!==EYES_OF_THE_DARK&&s.grantOwnerId!==PSIONIC_SPELLS&&s.grantOwnerId!==CLOCKWORK_MAGIC),
      ...collectedRules.selectedSpellGrants.map(spell => ({ ...spell, prepared: false })),
      ...input.classes.filter(c=>c.classId==='sorcerer'&&c.subclassId==='aberrant-mind'&&features.some(f=>f.id===PSIONIC_SPELLS)).flatMap(c=>defaultPsionicSpells(c.level).map(s=>({id:s.spell,prepared:false,spellcastingSource:'sorcerer',grantOwnerType:'class_feature',grantOwnerId:PSIONIC_SPELLS}))),...(input.classes.some(c=>c.classId==='sorcerer'&&c.subclassId==='shadow-magic'&&c.level>=3)&&features.some(f=>f.id===EYES_OF_THE_DARK)?[{id:'darkness',prepared:false,spellcastingSource:'sorcerer',grantOwnerType:'class_feature',grantOwnerId:EYES_OF_THE_DARK}]:[])],
    spellcastingAbility,
    spellcastingStats: input.classes.flatMap((entry) => {
      const data = classDataMap.get(entry.classId);
      const ability = data?.spellcasting_ability_id as AbilityKey | null;
      if (!ability || !data?.spellcasting_type) return [];
      const attackBonus = mods[ability] + proficiencyBonus;
      return [{ classId: entry.classId, ability, attackBonus, saveDC: 8 + attackBonus }];
    }),
    effectiveCasterLevel,
    spellSlots,
    pactSlots,
    pactLevel,
    totalWeight,
    carryingCapacity: cap,
    weaponAttacks,
    warnings,
  };
}
