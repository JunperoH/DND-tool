import assert from 'node:assert/strict';
import type { ComputedCharacter } from '../src/engine/types.ts';
import type { WizardSnapshot } from '../src/stores/character-creation.ts';
import {
  buildCharacterDocument,
  restoreCharacterDocument,
  prepareLegacyCharacterForEditing,
} from '../src/lib/character-document.ts';
import { computeFinalAbilityScores } from '../src/engine/ability-scores.ts';
import { emptyCombatState } from '../shared/combat.ts';

const snapshot: WizardSnapshot = {
  version: 2,
  raceId: 'human',
  subraceId: '',
  classes: [{ classId: 'fighter', level: 2, hitDieRolls: [7] }],
  backgroundId: 'soldier',
  abilityMode: 'manual',
  baseAbilityScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
  abilityScoresAreFinal: false,
  racialBonusMode: 'default',
  customRacialBonuses: [],
  skillProficiencies: ['athletics'],
  selectedSpells: [],
  levelChoices: [],
  featureChoices: {},
  inventory: [],
  equipmentMode: 'free',
  equipmentPackageChoices: {},
  equipmentCategoryChoices: {},
  gold: 10,
  silver: 0,
  copper: 0,
  characterName: '受伤的战士',
  playerName: '',
};

const computed: ComputedCharacter = {
  input: {
    name: snapshot.characterName,
    raceId: snapshot.raceId,
    backgroundId: snapshot.backgroundId,
    classes: snapshot.classes,
    baseAbilityScores: snapshot.baseAbilityScores,
    levelChoices: [],
    skillProficiencies: ['athletics'],
  },
  abilityScores: snapshot.baseAbilityScores,
  abilityModifiers: { str: 3, dex: 1, con: 2, int: 0, wis: 0, cha: -1 },
  maxHp: 20,
  proficiencyBonus: 2,
  speed: 30,
  armorClass: 16,
  initiative: 1,
  savingThrowProfs: new Set(['str', 'con']),
  skillProfs: new Set(['athletics']),
  armorProfs: ['light', 'medium', 'heavy', 'shield'],
  weaponProfs: ['simple', 'martial'],
  toolProfs: ['thieves-tools'],
  toolExpertise: new Set(['thieves-tools']),
  languages: ['common'],
  skillExpertise: new Set(),
  skillHalfProficiency: {},
  skillBonuses: { athletics: 5 },
  features: [],
  ruleInterpretation: {
    grants: [], effects: [], stats: {}, features: [], spells: [],
    skillProficiencies: [], armorProficiencies: [], weaponProficiencies: [],
    toolProficiencies: [], languages: [], conditions: [], resistances: [],
    visions: [], sizes: [], capabilities: [], diagnostics: [],
  },
  resistances: [],
  visions: [],
  capabilities: [],
  grantedSpells: [],
  spellcastingAbility: null,
  effectiveCasterLevel: 0,
  spellSlots: [],
  pactSlots: 0,
  pactLevel: 0,
  totalWeight: 0,
  carryingCapacity: 240,
  weaponAttacks: [],
  warnings: [],
};

const document = buildCharacterDocument({
  snapshot,
  computed,
  selectedSpells: [],
  existing: {
    current_hp: 7,
    temp_hp: 3,
    death_save_successes: 0,
    death_save_failures: 0,
    hit_dice_used: 1,
    spell_slots_used_json: '[1,0,0,0,0,0,0,0,0]',
    custom_overrides_json: '{"armorClass":18}',
    combat_state_json: '{"version":1,"presets":[],"favorites":["spell:eldritch-blast"],"history":[],"concentration":"hex"}',
    pact_slots_used: 1,
    feature_resources_json: '{"second-wind":{"max":1,"used":1,"reset":"short"}}',
  },
  generatedAt: '2026-09-01T00:00:00.000Z',
});

assert.equal(document.max_hp, 20);
assert.equal(document.current_hp, 7);
assert.equal(document.temp_hp, 3);
assert.equal(document.death_save_successes, 0);
assert.equal(document.death_save_failures, 0);
assert.equal(document.hit_dice_used, 1);
assert.equal(document.spell_slots_used_json, '[1,0,0,0,0,0,0,0,0]');
assert.equal(document.custom_overrides_json, '{"armorClass":18}');
assert.equal(document.combat_state_json, '{"version":1,"presets":[],"favorites":["spell:eldritch-blast"],"history":[],"concentration":"hex"}');
assert.equal(document.pact_slots_used, 1);
assert.equal(document.feature_resources_json, '{"second-wind":{"max":1,"used":1,"reset":"short"}}');

console.log('PASS editing preserves character runtime state');

const clamped = buildCharacterDocument({
  snapshot,
  computed: { ...computed, spellSlots: [2, 1], pactSlots: 2, pactLevel: 2 },
  selectedSpells: [],
  existing: {
    current_hp: 99,
    temp_hp: 3,
    death_save_successes: 2,
    death_save_failures: 2,
    hit_dice_used: 15,
    spell_slots_used_json: '[4,3,2]',
    pact_slots_used: 4,
    feature_resources_json: '{}',
    custom_overrides_json: '{"maxHp":15}',
  },
});
assert.equal(clamped.max_hp, 15);
assert.equal(clamped.current_hp, 15);
assert.equal(clamped.death_save_successes, 0);
assert.equal(clamped.death_save_failures, 0);
assert.equal(clamped.hit_dice_used, 15);
assert.equal(clamped.spell_slots_used_json, '[4,3,2]');
assert.equal(clamped.pact_slots_used, 4);
const noCasting = buildCharacterDocument({snapshot, computed: {...computed, spellSlots: [], pactSlots: 0}, selectedSpells: [], existing: clamped});
assert.equal(noCasting.hit_dice_used, 15);
assert.equal(noCasting.spell_slots_used_json, '[4,3,2]');
assert.equal(noCasting.pact_slots_used, 4);
console.log('PASS rebuild caps current HP but preserves spent Hit Dice and ordinary/Pact slots across capacity or casting removal');

const cleared = buildCharacterDocument({
  snapshot,
  computed,
  selectedSpells: [],
  generatedAt: '2026-09-01T00:00:00.000Z',
});

assert.equal(cleared.player_name, null);
assert.equal(cleared.subrace_id, null);
assert.equal(cleared.subclass_id, null);
assert.equal(cleared.spellcasting_ability_id, null);
assert.equal(cleared.spell_slots_total_json, null);

console.log('PASS optional character fields use explicit null clearing semantics');

assert.deepEqual(cleared._classes, [{
  class_id: 'fighter',
  subclass_id: null,
  level: 2,
  hit_die_rolls: '[7]',
  spellcasting_ability: null,
}]);
assert.equal(Object.hasOwn(cleared, 'hit_die_rolls_json'), false);

console.log('PASS hit die rolls are stored on each class relation');

const restored = restoreCharacterDocument({
  name: '旧版运动员',
  player_name: null,
  race_id: 'human',
  subrace_id: null,
  background_id: 'soldier',
  ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":10,"cha":8}',
  skill_prof_json: '["athletics"]',
  input_json: null,
  gold: 0,
  silver: 0,
  copper: 0,
  classes: [{
    class_id: 'fighter', subclass_id: null, level: 4, hit_die_rolls: '[7,6,8]',
  }],
  levelChoices: [{
    class_id: 'fighter', level: 4, choice_type: 'feat',
    ability_scores_json: null, feat_id: 'athlete',
  }],
  ruleChoices: [],
  spells: [],
  inventory: [],
});

assert.equal(restored.version, 2);
assert.equal(restored.abilityScoresAreFinal, true);
assert.deepEqual(restored.baseAbilityScores, {
  str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 8,
});
assert.deepEqual(restored.classes[0]?.hitDieRolls, [7, 6, 8]);
assert.equal(restored.levelChoices[0]?.featId, 'athlete');

console.log('PASS legacy documents preserve settled ability scores without reapplying bonuses');

assert.equal(cleared.rule_version, 'phb2014');
assert.equal(cleared.data_version, 2);
assert.equal(cleared.level, 2);
assert.deepEqual(JSON.parse(cleared.input_json), snapshot);
assert.deepEqual(JSON.parse(cleared.ability_scores_json), computed.abilityScores);
assert.deepEqual(JSON.parse(cleared.skill_prof_json), ['athletics']);
assert.deepEqual(JSON.parse(cleared.saving_throw_prof_json), ['str', 'con']);
assert.deepEqual(JSON.parse(cleared.computed_snapshot_json), {
  version: 2,
  generatedAt: '2026-09-01T00:00:00.000Z',
  totalLevel: 2,
  abilityScores: computed.abilityScores,
  abilityModifiers: computed.abilityModifiers,
  maxHp: 20,
  proficiencyBonus: 2,
  speed: 30,
  armorClass: 16,
  initiative: 1,
  savingThrowProficiencies: ['str', 'con'],
  skillProficiencies: ['athletics'],
  skillExpertise: [],
  skillHalfProficiency: {},
  skillBonuses: { athletics: 5 },
  armorProficiencies: computed.armorProfs,
  weaponProficiencies: computed.weaponProfs,
  toolProficiencies: ['thieves-tools'],
  toolExpertise: ['thieves-tools'],
  languages: ['common'],
  resistances: [],
  visions: [],
  capabilities: [],
  spellcastingAbility: null,
  effectiveCasterLevel: 0,
  spellSlots: [],
  pactSlots: 0,
  pactLevel: 0,
  totalWeight: 0,
  carryingCapacity: 240,
  weaponAttacks: [],
  warnings: [],
});
assert.deepEqual(cleared._level_choices, []);
assert.deepEqual(cleared._spells, []);
assert.deepEqual(cleared._inventory, []);
assert.deepEqual(cleared._features, []);
assert.deepEqual(cleared._rule_choices, []);

const grantedSpellDocument = buildCharacterDocument({
  snapshot,
  computed: {
    ...computed,
    grantedSpells: [{
      id: 'misty-step',
      prepared: false,
      spellcastingSource: null,
      grantOwnerType: 'race_trait',
      grantOwnerId: 'motm2022-githyanki-psionics',
    }],
  },
  selectedSpells: [],
  generatedAt: '2026-09-01T00:00:00.000Z',
});
assert.deepEqual(grantedSpellDocument._spells, [{
  spell_id: 'misty-step',
  is_prepared: 0,
  is_always_prepared: 0,
  casting_origin: 'feature',
  spellcasting_source: null,
  grant_owner_type: 'race_trait',
  grant_owner_id: 'motm2022-githyanki-psionics',
}]);
console.log('PASS granted spells retain their feature casting origin');

console.log('PASS character document serializes the complete persistence contract');

const liveCharacter = {
  ...cleared,
  classes: cleared._classes,
  levelChoices: cleared._level_choices,
  ruleChoices: cleared._rule_choices,
  spells: cleared._spells,
  gold: 37, silver: 3, copper: 4,
  inventory: [
    { equipment_id: 'chain-mail', custom_weight: null, quantity: 1, is_equipped: 0, notes: 'Repaired' },
    { equipment_id: null, custom_name: 'Session loot', custom_weight: 1.5, quantity: 2, is_equipped: 0, notes: 'Keep this' },
  ],
};
const liveInput = restoreCharacterDocument(liveCharacter);
assert.deepEqual([liveInput.gold, liveInput.silver, liveInput.copper], [37, 3, 4]);
const resavedLive = buildCharacterDocument({ snapshot: liveInput, computed, selectedSpells: [] });
assert.deepEqual(resavedLive._inventory, liveCharacter.inventory);
console.log('PASS edit roundtrip retains live currency, custom loot, notes and equipped state');
const keyedInput = restoreCharacterDocument({ ...liveCharacter, inventory: [
  { ...liveCharacter.inventory[0], id: 51, instance_id: 'saved-item-key' },
  { ...liveCharacter.inventory[1], id: 52, instance_id: null },
] });
const keyedDocument = buildCharacterDocument({ snapshot: keyedInput, computed, selectedSpells: [] });
assert.deepEqual(keyedDocument._inventory.map(item => item.instance_id), ['saved-item-key', 'legacy:52']);
console.log('PASS editing retains portable inventory identities and supplies legacy row references');


const editableLegacy = await prepareLegacyCharacterForEditing({
  ...restored,
  levelChoices: [{ classId: 'fighter', level: 4, type: 'asi', abilityIncreases: { str: 2 } }],
}, async () => { throw new Error('No feat should be fetched'); });
assert.equal(editableLegacy.abilityScoresAreFinal, false);
assert.equal(editableLegacy.baseAbilityScores.str, 14);
assert.equal(computeFinalAbilityScores(editableLegacy.baseAbilityScores, [], editableLegacy.levelChoices, []).str, 16);
assert.equal(computeFinalAbilityScores(editableLegacy.baseAbilityScores, [], [], []).str, 14);
assert.equal(computeFinalAbilityScores(editableLegacy.baseAbilityScores, [], [
  ...editableLegacy.levelChoices,
  { classId: 'fighter', level: 6, type: 'asi', abilityIncreases: { str: 2 } },
], []).str, 18);
assert.strictEqual(await prepareLegacyCharacterForEditing(editableLegacy, async () => null), editableLegacy);
console.log('PASS legacy migration preserves settled scores and enables subsequent ASI gains/removal');

const legacyWithRace = await prepareLegacyCharacterForEditing({
  ...restored,
  levelChoices: [{ classId: 'fighter', level: 4, type: 'asi', abilityIncreases: { str: 2 } }],
}, async () => null, [{ ability: 'str', bonus: 1 }]);
assert.equal(legacyWithRace.racialBonusMode, 'default');
assert.equal(legacyWithRace.baseAbilityScores.str, 13);
assert.equal(computeFinalAbilityScores(legacyWithRace.baseAbilityScores, [{ ability: 'str', bonus: 1 }], legacyWithRace.levelChoices, []).str, 16);
console.log('PASS legacy racial rebase uses a valid allocation without double-applying its bonus');

const divineOwner = 'divine-soul--option--good';
const divineSpellChoice = 'choice--class-feature--divine-soul-option-good--1--1';
const divineDocument = buildCharacterDocument({
 snapshot: {...snapshot, classes:[{classId:'sorcerer',subclassId:'divine-soul',level:3}], selectedSpells:['healing-word'],
  featureChoices:{[divineSpellChoice]:[{id:'aid',choiceId:divineSpellChoice,ownerType:'class_feature',ownerId:divineOwner,optionType:'spell',classId:'sorcerer',level:1,name_en:'Aid',name_zh:'援助术',metadata_json:null}]}},
 computed:{...computed,features:['divine-soul--divine-magic--lvl1',divineOwner].map(id=>({id,name:id,nameEn:id,description:'',descriptionEn:'',source:'class',level:1}))},
 selectedSpells:['healing-word','aid'],
});
assert.equal(divineDocument._spells?.find(spell=>spell.spell_id==='aid')?.grant_owner_id,divineOwner);
assert.equal(divineDocument._spells?.find(spell=>spell.spell_id==='aid')?.spellcasting_source,'sorcerer');
assert.equal(divineDocument._spells?.find(spell=>spell.spell_id==='aid')?.casting_origin,'feature');
assert.deepEqual(restoreCharacterDocument({...divineDocument, classes:divineDocument._classes ?? [], levelChoices:divineDocument._level_choices ?? [], ruleChoices:divineDocument._rule_choices ?? [], spells:divineDocument._spells ?? [], inventory:[]}).selectedSpells,['healing-word']);
console.log('PASS Divine Magic bonus spell keeps class casting provenance outside the normal known-spell budget');

for (const [subclassId, owner, key, defaultSpell, replacement] of [
  ['aberrant-mind', 'aberrant-mind--psionic-spells--lvl1', 'psionic', 'sending', 'catnap'],
  ['clockwork-soul', 'clockwork-soul--clockwork-magic--lvl1', 'clockwork', 'dispel-magic', 'counterspell'],
] as const) {
  const classes = [{ classId: 'sorcerer', subclassId, level: 5 }];
  const choice = {
    id: 'enemies-abound', choiceId: 'old-bonus-choice', ownerType: 'class_feature',
    ownerId: owner, optionType: 'spell', level: 5, name_en: 'Enemies Abound',
    name_zh: null, metadata_json: null,
  };
  const selectedSpells = ['hypnotic-pattern', defaultSpell];
  const draft = { ...snapshot, classes, selectedSpells, featureChoices: { [choice.choiceId]: [choice] } };
  const combat = emptyCombatState();
  combat.classState.sorcerer[key] = {
    level: 5, initialLevel: 1, highestLevel: 5, pending: [],
    changes: [{ at: 5, slot: defaultSpell, from: defaultSpell, to: replacement }],
  };
  const existing = { combat_state_json: JSON.stringify(combat) };
  const saved = buildCharacterDocument({
    snapshot: draft,
    computed: {
      ...computed,
      grantedSpells: [{
        id: defaultSpell, prepared: false, spellcastingSource: 'sorcerer',
        grantOwnerType: 'class_feature', grantOwnerId: owner,
      }],
    },
    selectedSpells: [...selectedSpells, choice.id, replacement],
    existing,
  });
  assert.deepEqual(saved._rule_choices, []);
  assert.equal(saved._spells.find(spell => spell.spell_id === 'hypnotic-pattern')?.casting_origin, 'class');
  assert.equal(saved._spells.find(spell => spell.spell_id === defaultSpell)?.grant_owner_id, null);
  assert.equal(saved._spells.find(spell => spell.spell_id === replacement)?.grant_owner_id, owner);
  assert.ok(!saved._spells.some(spell => spell.spell_id === choice.id));
  const restored = restoreCharacterDocument({
    ...saved, input_json: JSON.stringify(draft), classes: saved._classes,
    levelChoices: [], ruleChoices: [], spells: saved._spells, inventory: [],
  });
  assert.deepEqual(restored.featureChoices, {});
  assert.deepEqual(restored.selectedSpells, selectedSpells);
}
console.log('PASS wizard discards obsolete bonus choices and retains ordinary spells and confirmed subclass gifts');
