// ============================================================
// D&D 5e Character Engine — Unit Tests
// ============================================================
import assert from 'node:assert/strict';
import {
  defaultAbilityScores, rollAbilityScores, validatePointBuy,
  applyRacialBonuses, applyLevelChoiceBonuses, computeFinalAbilityScores,
  computeModifiers, standardArrayScores, applyFeatBonuses,
} from '../src/engine/ability-scores.js';
import { calculateClassHp, calculateMaxHp, calculateHitDicePool } from '../src/engine/hit-points.js';
import { calculateProficiencyBonus, calculateTotalLevel } from '../src/engine/proficiency.js';
import {
  calculateEffectiveCasterLevel, calculateMulticlassSpellSlots,
  calculatePactSlots, getSingleClassSlots, determineSpellcastingAbility,
  getSpellsKnownCount, getSpellsPerLevelLimit,
} from '../src/engine/spell-slots.js';
import { mergeSkillProficiencies, extractRacialSkills, mergeSavingThrows } from '../src/engine/skills.js';
import { checkMulticlassPrereq, getMulticlassProficiencies } from '../src/engine/multiclass.js';
import {
  carryingCapacity, calculateTotalWeight, currencyToCopper, copperToCurrency,
  calculateArmorClass, calculateSpeed,
} from '../src/engine/equipment.js';
import type {
  AbilityScores,
  CharacterClass,
  ClassData,
  EquipmentData,
  InventoryEntry,
} from '../src/engine/types.js';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err: unknown) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  ✗ ${name}: ${msg}`);
  }
}

// ============================================================
console.log('\n=== Ability Scores ===');
// ============================================================

test('defaultAbilityScores returns all 10s', () => {
  const scores = defaultAbilityScores();
  assert.equal(scores.str, 10);
  assert.equal(scores.cha, 10);
});

test('validatePointBuy: standard 27-point buy passes', () => {
  const scores: AbilityScores = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, true);
  assert.equal(result.totalCost, 9 + 7 + 5 + 4 + 2 + 0); // 27
});

test('validatePointBuy: over-spending fails', () => {
  const scores: AbilityScores = { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, false);
  assert.ok(result.totalCost > 27);
});

test('validatePointBuy: score below 8 fails', () => {
  const scores: AbilityScores = { str: 7, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, false);
});

test('validatePointBuy: all 8s (0 points) fails', () => {
  const scores: AbilityScores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, false);
  assert.equal(result.totalCost, 0);
});

test('validatePointBuy: 25 points fails (underspend)', () => {
  const scores: AbilityScores = { str: 14, dex: 13, con: 13, int: 12, wis: 10, cha: 8 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, false);
});

test('validatePointBuy: single score above 15 fails', () => {
  const scores: AbilityScores = { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, false);
});

test('validatePointBuy: 27 points exactly still passes', () => {
  const scores: AbilityScores = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  const result = validatePointBuy(scores);
  assert.equal(result.valid, true);
  assert.equal(result.totalCost, 27);
});

test('rollAbilityScores returns 6 values in 3-18 range', () => {
  const rolls = rollAbilityScores();
  assert.equal(rolls.length, 6);
  for (const r of rolls) {
    assert.ok(r >= 3 && r <= 18, `Roll ${r} out of range`);
  }
  // Should be sorted descending
  for (let i = 1; i < rolls.length; i++) {
    assert.ok(rolls[i] <= rolls[i - 1]);
  }
});

test('standardArrayScores assigns correctly', () => {
  const scores = standardArrayScores(['str', 'dex', 'con', 'int', 'wis', 'cha']);
  assert.equal(scores.str, 15);
  assert.equal(scores.dex, 14);
  assert.equal(scores.con, 13);
  assert.equal(scores.int, 12);
  assert.equal(scores.wis, 10);
  assert.equal(scores.cha, 8);
});

test('applyRacialBonuses: elf +2 DEX', () => {
  const base: AbilityScores = { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 };
  const result = applyRacialBonuses(base, [{ ability: 'dex', bonus: 2 }]);
  assert.equal(result.dex, 16);
  assert.equal(result.str, 10);
});

test('applyLevelChoiceBonuses: ASI +2 STR', () => {
  const base: AbilityScores = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 8 };
  const result = applyLevelChoiceBonuses(base, [
    { classId: 'fighter', level: 4, type: 'asi', abilityIncreases: { str: 2 } },
  ]);
  assert.equal(result.str, 18);
});

test('ASI and feat bonuses cannot raise an ability above 20', () => {
  const base: AbilityScores = { str: 19, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const afterAsi = applyLevelChoiceBonuses(base, [
    { classId: 'fighter', level: 4, type: 'asi', abilityIncreases: { str: 3 } },
  ]);
  assert.equal(afterAsi.str, 20);
  assert.equal(applyFeatBonuses(afterAsi, '{"str":1}').str, 20);
});

test('computeFinalAbilityScores: full pipeline', () => {
  const base: AbilityScores = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  const result = computeFinalAbilityScores(
    base,
    [{ ability: 'dex', bonus: 2 }, { ability: 'int', bonus: 1 }],  // high elf
    [{ classId: 'wizard', level: 4, type: 'asi', abilityIncreases: { int: 2 } }],
    [null]
  );
  assert.equal(result.str, 15);
  assert.equal(result.dex, 16);
  assert.equal(result.con, 13);
  assert.equal(result.int, 15); // 12 + 1(race) + 2(ASI)
});

test('computeModifiers: 10 → +0, 16 → +3, 8 → -1', () => {
  const mods = computeModifiers({ str: 16, dex: 14, con: 10, int: 8, wis: 12, cha: 10 });
  assert.equal(mods.str, 3);
  assert.equal(mods.dex, 2);
  assert.equal(mods.con, 0);
  assert.equal(mods.int, -1);
  assert.equal(mods.wis, 1);
  assert.equal(mods.cha, 0);
});

// ============================================================
console.log('\n=== Hit Points ===');
// ============================================================

test('calculateClassHp: Fighter Lv1 (d10, CON +2) = 12', () => {
  const hp = calculateClassHp(10, 1, [], 2);
  assert.equal(hp, 12); // 10 + 2
});

test('calculateClassHp: Fighter Lv4 average (d10, CON +2) = 36', () => {
  // Lv1: 10 + 2 = 12
  // Lv2: 6 + 2 = 8 (avg = 10/2+1 = 6)
  // Lv3: 6 + 2 = 8
  // Lv4: 6 + 2 = 8
  // Total: 36
  const hp = calculateClassHp(10, 4, [], 2);
  assert.equal(hp, 36);
});

test('calculateClassHp: Barbarian Lv1 (d12, CON +3) = 15', () => {
  const hp = calculateClassHp(12, 1, [], 3);
  assert.equal(hp, 15);
});

test('calculateClassHp: with custom rolls', () => {
  // Lv1: 10 (max) + 2
  // Lv2: roll=7 + 2
  // Lv3: roll=4 + 2
  const hp = calculateClassHp(10, 3, [10, 7, 4], 2);
  assert.equal(hp, 12 + 9 + 6); // 27
});

test('calculateMaxHp: multiclass Fighter5/Cleric3', () => {
  const classes: CharacterClass[] = [
    { classId: 'fighter', level: 5, hitDieRolls: [] },
    { classId: 'cleric', level: 3, hitDieRolls: [] },
  ];
  const hitDice = new Map([['fighter', 10], ['cleric', 8]]);
  const scores: AbilityScores = { str: 14, dex: 12, con: 14, int: 10, wis: 16, cha: 10 };
  const hp = calculateMaxHp(classes, hitDice, scores);
  // Fighter: Lv1=12, Lv2-5: 4×(6+2)=32 → 44
  // Cleric was entered after level 1, so all 3 levels use average: 3×(5+2)=21
  // Total: 44 + 21 = 65
  assert.equal(hp, 65);
});

test('calculateMaxHp: only the first character level uses a maximum hit die', () => {
  const classes: CharacterClass[] = [
    { classId: 'fighter', level: 1, hitDieRolls: [] },
    { classId: 'wizard', level: 1, hitDieRolls: [] },
  ];
  const hitDice = new Map([['fighter', 10], ['wizard', 6]]);
  const scores: AbilityScores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  assert.equal(calculateMaxHp(classes, hitDice, scores), 14);
});

test('calculateHitDicePool: Fighter5/Cleric3', () => {
  const classes: CharacterClass[] = [
    { classId: 'fighter', level: 5, hitDieRolls: [] },
    { classId: 'cleric', level: 3, hitDieRolls: [] },
  ];
  const hitDice = new Map([['fighter', 10], ['cleric', 8]]);
  const pool = calculateHitDicePool(classes, hitDice);
  assert.equal(pool[10], 5);
  assert.equal(pool[8], 3);
});

// ============================================================
console.log('\n=== Proficiency Bonus ===');
// ============================================================

test('proficiency bonus at each level bracket', () => {
  assert.equal(calculateProficiencyBonus(1), 2);
  assert.equal(calculateProficiencyBonus(4), 2);
  assert.equal(calculateProficiencyBonus(5), 3);
  assert.equal(calculateProficiencyBonus(8), 3);
  assert.equal(calculateProficiencyBonus(9), 4);
  assert.equal(calculateProficiencyBonus(13), 5);
  assert.equal(calculateProficiencyBonus(17), 6);
  assert.equal(calculateProficiencyBonus(20), 6);
});

test('calculateTotalLevel: Fighter5/Wizard3 = 8', () => {
  const total = calculateTotalLevel([
    { classId: 'fighter', level: 5, hitDieRolls: [] },
    { classId: 'wizard', level: 3, hitDieRolls: [] },
  ]);
  assert.equal(total, 8);
});

// ============================================================
console.log('\n=== Spell Slots ===');
// ============================================================

test('single class Wizard Lv5 slots = [4,3,2,0,0,0,0,0,0]', () => {
  const slots = calculateMulticlassSpellSlots(5);
  assert.deepEqual(slots, [4, 3, 2, 0, 0, 0, 0, 0, 0]);
});

test('single class Wizard Lv20 slots', () => {
  const slots = calculateMulticlassSpellSlots(20);
  assert.deepEqual(slots, [4, 3, 3, 3, 3, 2, 2, 1, 1]);
});

test('half caster Paladin Lv5 effective level = 2', () => {
  const classDataMap = new Map<string, ClassData>();
  classDataMap.set('paladin', {
    id: 'paladin', name_en: 'Paladin', name_zh: null, hit_die: 10,
    spellcasting_ability_id: 'wis', spellcasting_type: 'half',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  const eff = calculateEffectiveCasterLevel(
    [{ classId: 'paladin', level: 5, hitDieRolls: [] }],
    classDataMap
  );
  assert.equal(eff, 2); // floor(5/2) = 2
});

test('multiclass Cleric5/Wizard3 effective level = 8', () => {
  const classDataMap = new Map<string, ClassData>();
  classDataMap.set('cleric', {
    id: 'cleric', name_en: 'C', name_zh: null, hit_die: 8,
    spellcasting_ability_id: 'wis', spellcasting_type: 'full',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  classDataMap.set('wizard', {
    id: 'wizard', name_en: 'W', name_zh: null, hit_die: 6,
    spellcasting_ability_id: 'int', spellcasting_type: 'full',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  const eff = calculateEffectiveCasterLevel(
    [
      { classId: 'cleric', level: 5, hitDieRolls: [] },
      { classId: 'wizard', level: 3, hitDieRolls: [] },
    ],
    classDataMap
  );
  assert.equal(eff, 8); // 5 + 3
});

test('pact magic Warlock Lv5 = 2 slots at 3rd level', () => {
  const pact = calculatePactSlots(5);
  assert.equal(pact.slots, 2);
  assert.equal(pact.slotLevel, 3);
});

test('pact magic Warlock Lv11 = 3 slots at 5th level', () => {
  const pact = calculatePactSlots(11);
  assert.equal(pact.slots, 3);
  assert.equal(pact.slotLevel, 5);
});

test('getSpellsKnownCount: Bard Lv5 = 8', () => {
  assert.equal(getSpellsKnownCount('bard', 5, 3), 8);
});

test('getSpellsKnownCount: Cleric Lv5 WIS +3 = 8 prepared', () => {
  assert.equal(getSpellsKnownCount('cleric', 5, 3), 8);
});

test('getSpellsKnownCount: Paladin Lv1 cannot prepare spells', () => {
  assert.equal(getSpellsKnownCount('paladin', 1, 2), 0);
});

test('determineSpellcastingAbility: single Wizard → int', () => {
  const classDataMap = new Map<string, ClassData>();
  classDataMap.set('wizard', {
    id: 'wizard', name_en: 'W', name_zh: null, hit_die: 6,
    spellcasting_ability_id: 'int', spellcasting_type: 'full',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  const ability = determineSpellcastingAbility(
    [{ classId: 'wizard', level: 5, hitDieRolls: [] }],
    classDataMap
  );
  assert.equal(ability, 'int');
});

test('tertiary caster Eldritch Knight Lv7 effective level = 2', () => {
  const classDataMap = new Map<string, ClassData>();
  classDataMap.set('fighter', {
    id: 'fighter', name_en: 'Fighter', name_zh: null, hit_die: 10,
    spellcasting_ability_id: 'int', spellcasting_type: 'tertiary',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  const eff = calculateEffectiveCasterLevel(
    [{ classId: 'fighter', level: 7, hitDieRolls: [] }],
    classDataMap
  );
  assert.equal(eff, 2);
});

test('tertiary caster single-class slots EK Lv7', () => {
  const classData: ClassData = {
    id: 'fighter', name_en: 'Fighter', name_zh: null, hit_die: 10,
    spellcasting_ability_id: 'int', spellcasting_type: 'tertiary',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  };
  const slots = getSingleClassSlots(classData, 7);
  assert.deepEqual(slots, [4, 2, 0, 0, 0, 0, 0, 0, 0]);
});

test('multiclass Cleric5 + EK Lv7 effective level = 7', () => {
  const classDataMap = new Map<string, ClassData>();
  classDataMap.set('cleric', {
    id: 'cleric', name_en: 'C', name_zh: null, hit_die: 8,
    spellcasting_ability_id: 'wis', spellcasting_type: 'full',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  classDataMap.set('fighter', {
    id: 'fighter', name_en: 'Fighter', name_zh: null, hit_die: 10,
    spellcasting_ability_id: 'int', spellcasting_type: 'tertiary',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: null,
  });
  const eff = calculateEffectiveCasterLevel(
    [
      { classId: 'cleric', level: 5, hitDieRolls: [] },
      { classId: 'fighter', level: 7, hitDieRolls: [] },
    ],
    classDataMap
  );
  assert.equal(eff, 7);
});

test('getSpellsPerLevelLimit marks accessible levels without a slot-count cap', () => {
  const input = [4, 3, 3, 3, 2, 1, 0, 0, 0];
  const result = getSpellsPerLevelLimit(input);
  assert.deepEqual(result, [
    Infinity, Infinity, Infinity, Infinity, Infinity, Infinity, 0, 0, 0,
  ]);
});

test('getSpellsPerLevelLimit handles empty slots', () => {
  const input = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const result = getSpellsPerLevelLimit(input);
  assert.deepEqual(result, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

// ============================================================
console.log('\n=== Skills ===');
// ============================================================

test('mergeSkillProficiencies deduplicates', () => {
  const result = mergeSkillProficiencies(
    ['athletics', 'intimidation'],
    ['perception'],
    ['athletics', 'deception']
  );
  assert.deepEqual(result.sort(), ['athletics', 'deception', 'intimidation', 'perception']);
});

test('extractRacialSkills: elf keen-senses → perception', () => {
  const skills = extractRacialSkills(['keen-senses', 'darkvision', 'fey-ancestry']);
  assert.deepEqual(skills, ['perception']);
});

test('mergeSavingThrows: multiclass keeps only first-class saves', () => {
  const saves = mergeSavingThrows([
    { saving_throws_json: '["str","con"]' } as ClassData,
    { saving_throws_json: '["int","wis"]' } as ClassData,
  ]);
  assert.ok(saves.has('str'));
  assert.ok(saves.has('con'));
  assert.ok(!saves.has('int'));
  assert.ok(!saves.has('wis'));
  assert.equal(saves.size, 2);
});

test('Stonecunning does not grant general History proficiency', () => {
  assert.deepEqual(extractRacialSkills(['stonecunning']), []);
});

// ============================================================
console.log('\n=== Multiclass ===');
// ============================================================

test('checkMulticlassPrereq: Wizard needs INT 13', () => {
  const wizardData: ClassData = {
    id: 'wizard', name_en: 'Wizard', name_zh: null, hit_die: 6,
    spellcasting_ability_id: 'int', spellcasting_type: 'full',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: '{"int": 13}',
  };
  const pass = checkMulticlassPrereq(wizardData,
    { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 8 });
  assert.equal(pass.passed, true);

  const fail = checkMulticlassPrereq(wizardData,
    { str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 8 });
  assert.equal(fail.passed, false);
});

test('checkMulticlassPrereq: Paladin needs STR 13 + CHA 13', () => {
  const palData: ClassData = {
    id: 'paladin', name_en: 'Paladin', name_zh: null, hit_die: 10,
    spellcasting_ability_id: 'cha', spellcasting_type: 'half',
    saving_throws_json: null, armor_prof_json: null, weapon_prof_json: null,
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: null,
    multiclass_prereq_json: '{"str": 13, "cha": 13}',
  };
  const pass = checkMulticlassPrereq(palData,
    { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 15 });
  assert.equal(pass.passed, true);

  const fail = checkMulticlassPrereq(palData,
    { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 10 });
  assert.equal(fail.passed, false);
});

test('multiclass Paladin does not grant heavy armor proficiency', () => {
  const paladin = getMulticlassProficiencies({ id: 'paladin' } as ClassData);
  assert.deepEqual(paladin.armor, ['light', 'medium', 'shields']);
  assert.ok(!paladin.armor.includes('heavy'));
});

test('multiclass Wizard grants no proficiencies', () => {
  const wizard = getMulticlassProficiencies({ id: 'wizard' } as ClassData);
  assert.deepEqual(wizard, { armor: [], weapons: [], tools: '', skills: 0 });
});

// ============================================================
console.log('\n=== Equipment & Encumbrance ===');
// ============================================================

test('carryingCapacity: STR 16 = 240 lbs', () => {
  assert.equal(carryingCapacity(16), 240);
});

test('currencyToCopper: 10g 5s 3c = 1053', () => {
  assert.equal(currencyToCopper(10, 5, 3), 1053);
});

test('copperToCurrency: 1053 → 10g 5s 3c', () => {
  const result = copperToCurrency(1053);
  assert.equal(result.gold, 10);
  assert.equal(result.silver, 5);
  assert.equal(result.copper, 3);
});

test('calculateTotalWeight: longsword(3) + chainmail(55) + shield(6) = 64', () => {
  const equipMap = new Map<string, EquipmentData>([
    ['longsword', { id: 'longsword', weight: 3 } as EquipmentData],
    ['chain-mail', { id: 'chain-mail', weight: 55 } as EquipmentData],
    ['shield', { id: 'shield', weight: 6 } as EquipmentData],
  ]);
  const inv: InventoryEntry[] = [
    { equipmentId: 'longsword', quantity: 1, isEquipped: true },
    { equipmentId: 'chain-mail', quantity: 1, isEquipped: true },
    { equipmentId: 'shield', quantity: 1, isEquipped: true },
  ];
  const weight = calculateTotalWeight(inv, equipMap);
  assert.equal(weight, 64);
});

test('calculateArmorClass: heavy armor ignores negative DEX', () => {
  const chainMail = {
    armor_class: 16, dex_bonus_max: 0, subcategory: 'Heavy',
  } as unknown as EquipmentData;
  assert.equal(calculateArmorClass(chainMail, false, -1, 0, 0, false, false), 16);
});

test('calculateArmorClass: medium armor caps positive DEX at +2', () => {
  const breastplate = {
    armor_class: 14, dex_bonus_max: 2, subcategory: 'Medium',
  } as unknown as EquipmentData;
  assert.equal(calculateArmorClass(breastplate, false, 4, 0, 0, false, false), 16);
});

test('calculateArmorClass: monk cannot use Unarmored Defense with a shield', () => {
  assert.equal(calculateArmorClass(null, true, 3, 0, 4, false, true), 15);
});

test('calculateSpeed: dwarf ignores heavy-armor Strength penalty', () => {
  const chainMail = { str_minimum: 13 } as unknown as EquipmentData;
  assert.equal(calculateSpeed(25, chainMail, 8, true), 25);
  assert.equal(calculateSpeed(30, chainMail, 8, false), 20);
});

// ============================================================
// Summary
// ============================================================
console.log(`\n========================================`);
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log(`========================================\n`);

if (failed > 0) {
  process.exit(1);
}
