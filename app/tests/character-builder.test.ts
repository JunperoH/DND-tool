import assert from 'node:assert/strict';
import { buildCharacter } from '../src/engine/character-builder.js';
import type {
  BackgroundData,
  CharacterInput,
  ClassData,
  EquipmentData,
  RaceData,
  RuleDataProvider,
} from '../src/engine/types.js';

const classes = new Map<string, ClassData>([
  ['fighter', {
    id: 'fighter', name_en: 'Fighter', name_zh: '战士', hit_die: 10,
    spellcasting_ability_id: null, spellcasting_type: 'none',
    saving_throws_json: '["str","con"]',
    armor_prof_json: '["light","medium","heavy","shields"]',
    weapon_prof_json: '["simple-weapons","martial-weapons"]',
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: '[]',
    multiclass_prereq_json: '{"str":13,"dex":13}',
  }],
  ['wizard', {
    id: 'wizard', name_en: 'Wizard', name_zh: '法师', hit_die: 6,
    spellcasting_ability_id: 'int', spellcasting_type: 'full',
    saving_throws_json: '["int","wis"]',
    armor_prof_json: '[]', weapon_prof_json: '[]',
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: '[]',
    multiclass_prereq_json: '{"int":13}',
  }],
  ['warlock', {
    id: 'warlock', name_en: 'Warlock', name_zh: '邪术师', hit_die: 8,
    spellcasting_ability_id: 'cha', spellcasting_type: 'pact',
    saving_throws_json: '["wis","cha"]',
    armor_prof_json: '["light"]', weapon_prof_json: '["simple-weapons"]',
    tool_prof_desc_zh: null, skill_count: 2, skill_options_json: '[]',
    multiclass_prereq_json: '{"cha":13}',
  }],
  ['bard', {
    id: 'bard', name_en: 'Bard', name_zh: '吟游诗人', hit_die: 8,
    spellcasting_ability_id: 'cha', spellcasting_type: 'full',
    saving_throws_json: '["dex","cha"]',
    armor_prof_json: '["light"]', weapon_prof_json: '["simple-weapons"]',
    tool_prof_desc_zh: null, skill_count: 3, skill_options_json: '[]',
    multiclass_prereq_json: '{"cha":13}',
  }],
]);

const races = new Map<string, RaceData>([
  ['human', {
    id: 'human', name_en: 'Human', name_zh: '人类', speed: 30, size: 'Medium',
    ability_bonuses_json: '[]', languages_json: '["common"]',
    traits_json: '[]', subraces_json: '[]',
  }],
  ['dwarf', {
    id: 'dwarf', name_en: 'Dwarf', name_zh: '矮人', speed: 25, size: 'Medium',
    ability_bonuses_json: '[]', languages_json: '["common","dwarvish"]',
    traits_json: '[]', subraces_json: '[]',
  }],
]);

const equipment = new Map<string, EquipmentData>([
  ['chain-mail', {
    id: 'chain-mail', name_en: 'Chain Mail', name_zh: '链甲',
    category: 'armor', subcategory: 'Heavy', cost_cp: 7500, weight: 55,
    damage_dice: null, damage_type_id: null, properties_json: null,
    armor_class: 16, dex_bonus_max: 0, stealth_disadvantage: 1, str_minimum: 13,
  }],
  ['shield', {
    id: 'shield', name_en: 'Shield', name_zh: '盾牌',
    category: 'armor', subcategory: 'Shield', cost_cp: 1000, weight: 6,
    damage_dice: null, damage_type_id: null, properties_json: null,
    armor_class: 2, dex_bonus_max: 0, stealth_disadvantage: 0, str_minimum: 0,
  }],
  ['longsword', {
    id: 'longsword', name_en: 'Longsword', name_zh: '长剑',
    category: 'weapon', subcategory: 'Martial Melee', cost_cp: 1500, weight: 3,
    damage_dice: '1d8', damage_type_id: 'slashing',
    properties_json: '["versatile"]', weapon_range_json: '{"normal":5}',
    armor_class: null, dex_bonus_max: null, stealth_disadvantage: 0, str_minimum: 0,
  }],
]);

const background: BackgroundData = {
  id: 'soldier', name_en: 'Soldier', name_zh: '士兵',
  skill_prof_json: '["athletics","intimidation"]',
  tool_prof_desc_zh: null, language_count: 0, equipment_json: '[]',
  feature_name_en: 'Military Rank', feature_name_zh: '军衔',
  feature_desc_en: '', feature_desc_zh: '',
};

const provider: RuleDataProvider = {
  async getRace(id) {
    const value = races.get(id);
    if (!value) throw new Error(`race ${id}`);
    return value;
  },
  async getRaceTrait(id) { throw new Error(`trait ${id}`); },
  async getSubrace(id) { throw new Error(`subrace ${id}`); },
  async getClass(id) {
    const value = classes.get(id);
    if (!value) throw new Error(`class ${id}`);
    return value;
  },
  async getSubclass(id) { throw new Error(`subclass ${id}`); },
  async getClassFeatures(classId, maxLevel) {
    if (classId !== 'bard' || maxLevel < 2) return [];
    return [{
      id: 'jack-of-all-trades', class_id: 'bard', subclass_id: null,
      name_en: 'Jack of All Trades', name_zh: '万事通', level: 2,
      description_en: '', description_zh: '', choices_json: null,
      feature_type: 'class',
    }];
  },
  async getSubclassFeatures() { return []; },
  async getSpell(id) { throw new Error(`spell ${id}`); },
  async getEquipment(id) {
    const value = equipment.get(id);
    if (!value) throw new Error(`equipment ${id}`);
    return value;
  },
  async getBackground() { return background; },
  async getFeat(id) { throw new Error(`feat ${id}`); },
  async getSkills() {
    return [
      { id: 'athletics', name_en: 'Athletics', name_zh: '运动', ability_id: 'str' },
      { id: 'arcana', name_en: 'Arcana', name_zh: '奥秘', ability_id: 'int' },
    ];
  },
};

const baseInput: Omit<CharacterInput, 'name' | 'raceId' | 'classes'> = {
  backgroundId: 'soldier',
  baseAbilityScores: { str: 10, dex: 10, con: 10, int: 13, wis: 10, cha: 13 },
  levelChoices: [],
  skillProficiencies: [],
};

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}:`, error);
  }
}

await test('Fighter 1 / Wizard 1 uses one max hit die and first-class saves', async () => {
  const result = await buildCharacter({
    ...baseInput,
    name: 'Mage Knight',
    raceId: 'human',
    classes: [
      { classId: 'fighter', level: 1, hitDieRolls: [] },
      { classId: 'wizard', level: 1, hitDieRolls: [] },
    ],
    inventory: [
      { equipmentId: 'chain-mail', quantity: 1, isEquipped: true },
      { equipmentId: 'shield', quantity: 1, isEquipped: true },
      { equipmentId: 'longsword', quantity: 1, isEquipped: true },
    ],
  }, provider);

  assert.equal(result.maxHp, 14);
  assert.deepEqual([...result.savingThrowProfs].sort(), ['con', 'str']);
  assert.equal(result.armorClass, 18);
  assert.deepEqual(result.spellSlots, [2, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.ok(result.armorProfs.includes('heavy'));
  assert.deepEqual(result.weaponAttacks[0], {
    equipmentId: 'longsword', name: '长剑', nameEn: 'Longsword', attackType: 'melee',
    ability: 'str', proficient: true, attackBonus: 2, damageDice: '1d8',
    damageBonus: 0, damageType: 'slashing', properties: ['versatile'],
    range: { normal: 5 }, isEquipped: true,
  });
});

await test('Dwarf ignores heavy-armor Strength speed penalty', async () => {
  const result = await buildCharacter({
    ...baseInput,
    name: 'Dwarf Fighter',
    raceId: 'dwarf',
    classes: [{ classId: 'fighter', level: 1, hitDieRolls: [] }],
    inventory: [{ equipmentId: 'chain-mail', quantity: 1, isEquipped: true }],
  }, provider);
  assert.equal(result.speed, 25);
});

await test('Single-class Warlock keeps pact and regular slot pools separate', async () => {
  const result = await buildCharacter({
    ...baseInput,
    name: 'Warlock',
    raceId: 'human',
    classes: [{ classId: 'warlock', level: 5, hitDieRolls: [] }],
  }, provider);
  assert.deepEqual(result.spellSlots, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(result.pactSlots, 2);
  assert.equal(result.pactLevel, 3);
});

await test('Legacy settled ability scores are not bonused a second time', async () => {
  const result = await buildCharacter({
    ...baseInput,
    name: 'Legacy Fighter',
    raceId: 'human',
    classes: [{ classId: 'fighter', level: 1, hitDieRolls: [] }],
    baseAbilityScores: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 8 },
    racialAbilityBonuses: [{ ability: 'str', bonus: 1 }],
    abilityScoresAreFinal: true,
  }, provider);

  assert.equal(result.abilityScores.str, 16);
});

await test('skill totals distinguish no proficiency, proficiency, expertise and half proficiency', async () => {
  const expertise = await buildCharacter({
    ...baseInput,
    name: 'Expert',
    raceId: 'human',
    classes: [{ classId: 'fighter', level: 1 }],
    baseAbilityScores: { str: 14, dex: 10, con: 10, int: 12, wis: 10, cha: 10 },
    skillProficiencies: ['athletics'],
    ruleChoices: [{
      choiceId: 'fighter-expertise', optionType: 'skill_expertise',
      optionId: 'athletics', ownerType: 'class_feature', ownerId: 'expertise',
    }],
  }, provider);
  assert.equal(expertise.skillBonuses.athletics, 6);
  assert.equal(expertise.skillBonuses.arcana, 1);
  assert.deepEqual([...expertise.skillExpertise], ['athletics']);

  const rogueToolExpertise = await buildCharacter({
    ...baseInput,
    name: 'Tool Expert',
    raceId: 'human',
    classes: [{ classId: 'fighter', level: 1 }],
    toolProficiencies: ['thieves-tools'],
    ruleChoices: [{
      choiceId: 'rogue-expertise', optionType: 'tool_expertise',
      optionId: 'thieves-tools', ownerType: 'class_feature', ownerId: 'expertise',
    }],
  }, provider);
  assert.deepEqual([...rogueToolExpertise.toolExpertise], ['thieves-tools']);

  const bard = await buildCharacter({
    ...baseInput,
    name: 'Generalist',
    raceId: 'human',
    classes: [{ classId: 'bard', level: 3 }],
  }, provider);
  assert.equal(bard.skillHalfProficiency.arcana, 'down');
  assert.equal(bard.skillBonuses.arcana, 2);
});

await test('custom background contributes skills, tools, languages and borrowed feature', async () => {
  const result = await buildCharacter({
    ...baseInput,
    name: 'Custom',
    raceId: 'human',
    backgroundId: 'custom',
    customBackground: {
      name: '边境抄写员',
      skillProficiencies: ['arcana', 'athletics'],
      toolProficiencies: ['calligraphers-supplies'],
      languages: ['elvish'],
      featureBackgroundId: 'sage',
      equipmentBackgroundId: 'outlander',
    },
    classes: [{ classId: 'fighter', level: 1 }],
  }, provider);
  assert.ok(result.skillProfs.has('arcana'));
  assert.ok(result.toolProfs.includes('calligraphers-supplies'));
  assert.ok(result.languages.includes('elvish'));
  assert.ok(result.features.some((feature) => feature.source === 'custom-background'));
});

await test('Regular slots follow a lone casting class table and combine only actual Spellcasting sources', async () => {
  for (const id of ['ranger', 'paladin', 'artificer', 'rogue']) {
    classes.set(id, { ...classes.get('fighter')!, id,
      spellcasting_type: id === 'rogue' ? 'none' : id === 'artificer' ? 'artificer' : 'half',
      spellcasting_ability_id: id === 'ranger' ? 'wis' : id === 'paladin' ? 'cha' : 'int' });
  }
  const cases: [CharacterInput['classes'], number[]][] = [
    [[{ classId: 'ranger', level: 9 }], [4,3,2]],
    [[{ classId: 'paladin', level: 5 }], [4,2]],
    [[{ classId: 'fighter', subclassId: 'eldritch-knight', level: 7 }], [4,2]],
    [[{ classId: 'rogue', subclassId: 'arcane-trickster', level: 7 }], [4,2]],
    [[{ classId: 'ranger', level: 9 }, { classId: 'fighter', level: 1 }], [4,3,2]],
    [[{ classId: 'ranger', level: 9 }, { classId: 'paladin', level: 1 }], [4,3,2]],
    [[{ classId: 'ranger', level: 9 }, { classId: 'warlock', level: 1 }], [4,3,2]],
    [[{ classId: 'ranger', level: 9 }, { classId: 'wizard', level: 1 }], [4,3,2]],
    [[{ classId: 'ranger', level: 9 }, { classId: 'paladin', level: 3 }], [4,3,2]],
    [[{ classId: 'fighter', subclassId: 'eldritch-knight', level: 7 }, { classId: 'wizard', level: 1 }], [4,2]],
    [[{ classId: 'artificer', level: 3 }, { classId: 'wizard', level: 1 }], [4,2]],
    [[{ classId: 'paladin', level: 1 }], []],
  ];
  for (const [characterClasses, expected] of cases) {
    const result = await buildCharacter({ ...baseInput, name: 'Spell slot regression', raceId: 'human', classes: characterClasses }, {
      ...provider,
      async getSubclass(id) { return { id, class_id: id === 'eldritch-knight' ? 'fighter' : 'rogue', name_en: id, name_zh: null, unlock_level: 3 }; },
    });
    assert.deepEqual(result.spellSlots, [...expected, ...Array(9 - expected.length).fill(0)], JSON.stringify(characterClasses));
  }
});

await test('Shadow Magic grants 120 ft vision only through its real subclass feature', async()=>{
 const shadowProvider:RuleDataProvider={...provider,
  async getClass(id){return id==='sorcerer'?{...classes.get('wizard')!,id:'sorcerer',spellcasting_ability_id:'cha'}:provider.getClass(id);},
  async getSubclass(id){return {id,class_id:'sorcerer',name_en:id,name_zh:null,unlock_level:1};},
  async getSubclassFeatures(id){return id==='shadow-magic'?[{id:'shadow-magic--eyes-of-the-dark--lvl1',class_id:'sorcerer',subclass_id:id,name_en:'Eyes of the Dark',name_zh:null,level:1,description_en:'',description_zh:'',choices_json:null,feature_type:'subclass'}]:[];}
 };
 for(const subclassId of ['shadow-magic','draconic']){
  const result=await buildCharacter({...baseInput,name:'Shadow vision',raceId:'human',classes:[{classId:'sorcerer',subclassId,level:1}]},shadowProvider);
  assert.equal(result.visions.includes('shadow-darkvision-120'),subclassId==='shadow-magic');
  assert.ok(!result.grantedSpells.some(s=>s.id==='darkness'));
  const upgraded=await buildCharacter({...baseInput,name:'Shadow level 3',raceId:'human',classes:[{classId:'sorcerer',subclassId,level:3}]},shadowProvider);
  assert.equal(upgraded.grantedSpells.filter(s=>s.id==='darkness').length,subclassId==='shadow-magic'?1:0);
 }
});

console.log(`\nCharacter builder results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
