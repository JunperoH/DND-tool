import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import { SqlRuleDataProvider } from '../server/character-derivation.js';
import { buildCharacter } from '../src/engine/character-builder.js';
import type { CharacterInput } from '../src/engine/types.js';

const path = process.env.DND5E_DB_PATH ?? fileURLToPath(new URL('../../data/generated/dnd5e.db', import.meta.url));
const SQL = await initSqlJs();
const db = new SQL.Database(readFileSync(path));
const provider = new SqlRuleDataProvider(db);

async function build(raceId: string, subraceId?: string, level = 5, extra: Partial<CharacterInput> = {}) {
  const input: CharacterInput = {
    name: 'Ancestry variant test', raceId, subraceId, backgroundId: 'sage',
    classes: [{ classId: 'wizard', level, hitDieRolls: [] }],
    baseAbilityScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    levelChoices: [], skillProficiencies: [], toolProficiencies: [], languages: [],
    ...extra,
  };
  return buildCharacter(input, provider);
}

try {
  const halfElf = await build('half-elf');
  const woodElf = await build('half-elf', 'scag2015-half-elf-wood-elf-fleet-of-foot');
  const trained = await build('half-elf', 'scag2015-half-elf-high-elf-weapon-training');
  const aquatic = await build('half-elf', 'scag2015-half-elf-aquatic-elf-descent');
  assert.ok(halfElf.features.some(trait => trait.id === 'skill-versatility'));
  assert.ok(!woodElf.features.some(trait => trait.id === 'skill-versatility'));
  assert.equal(woodElf.speed, 35);
  assert.equal(woodElf.abilityScores.cha, 12);
  assert.ok(trained.weaponProfs.includes('longsword'));
  assert.equal(aquatic.ruleInterpretation.stats['innate speed:swim']?.numeric, 30);

  const infernal = await build('tiefling');
  const feral = await build('tiefling', 'scag2015-tiefling-feral');
  const hellfire = await build('tiefling', 'scag2015-tiefling-feral-hellfire');
  const winged = await build('tiefling', 'scag2015-tiefling-winged');
  const zariel = await build('tiefling', 'mtof2018-tiefling-zariel');
  const spells = (character: Awaited<ReturnType<typeof build>>) => character.grantedSpells.map(spell => spell.id).sort();
  assert.deepEqual(spells(infernal), ['darkness', 'hellish-rebuke', 'thaumaturgy']);
  assert.deepEqual(spells(feral), spells(infernal));
  assert.deepEqual(spells(hellfire), ['burning-hands', 'darkness', 'thaumaturgy']);
  assert.deepEqual(spells(await build('tiefling', 'scag2015-tiefling-hellfire', 2)), ['thaumaturgy']);
  assert.deepEqual(spells(winged), []);
  assert.equal(winged.ruleInterpretation.stats['innate speed:fly']?.numeric, 30);
  const armoredWinged = await build('tiefling', 'scag2015-tiefling-winged', 5, {
    inventory: [{ equipmentId: 'chain-mail', quantity: 1, isEquipped: true }],
  });
  assert.equal(armoredWinged.ruleInterpretation.stats['innate speed:fly'], undefined);
  assert.ok(winged.resistances.includes('fire'));
  assert.deepEqual(feral.abilityScores, { str: 10, dex: 12, con: 10, int: 11, wis: 10, cha: 10 });
  assert.deepEqual(hellfire.abilityScores, feral.abilityScores);
  assert.deepEqual(zariel.abilityScores, { str: 11, dex: 10, con: 10, int: 10, wis: 10, cha: 12 });
  assert.deepEqual(spells(zariel), ['branding-smite', 'searing-smite', 'thaumaturgy']);

  const draconblood = await build('dragonborn', 'egw2020-dragonborn-draconblood');
  const ravenite = await build('dragonborn', 'egw2020-dragonborn-ravenite');
  assert.deepEqual(draconblood.abilityScores, { str: 10, dex: 10, con: 10, int: 12, wis: 10, cha: 11 });
  assert.deepEqual(ravenite.abilityScores, { str: 12, dex: 10, con: 11, int: 10, wis: 10, cha: 10 });
  for (const character of [draconblood, ravenite]) {
    assert.ok(character.features.some(trait => trait.id === 'breath-weapon'));
    assert.ok(!character.features.some(trait => trait.id === 'damage-resistance'));
    assert.ok(character.visions.includes('darkvision'));
  }

  const owlinChoice = (key: string, optionType: string, optionId: string) => ({
    choiceId: `choice--legacy--owlin--${key}`, ownerId: 'owlin', ownerType: 'race', optionType, optionId,
  });
  const small = owlinChoice('size', 'size', 'small');
  const twoAndOne = owlinChoice('ability-profile', 'ability_bonus_profile', 'two-and-one');
  const threeOnes = owlinChoice('ability-profile', 'ability_bonus_profile', 'three-ones');
  const dexterity = owlinChoice('ability-plus-two', 'ability_score', 'dex');
  const wisdom = owlinChoice('ability-plus-one', 'ability_score', 'wis');
  const selected = await build('owlin', undefined, 1, { ruleChoices: [small, twoAndOne, dexterity, wisdom] });
  assert.equal(selected.size, 'Small');
  assert.deepEqual(selected.abilityScores, { str: 10, dex: 12, con: 10, int: 10, wis: 11, cha: 10 });
  const triple = await build('owlin', undefined, 1, { ruleChoices: [threeOnes, dexterity, wisdom,
    ...['str', 'con', 'int'].map(ability => owlinChoice('ability-three-ones', 'ability_score', ability))] });
  assert.equal(triple.size, 'Medium');
  assert.deepEqual(triple.abilityScores, { str: 11, dex: 10, con: 11, int: 11, wis: 10, cha: 10 });
  const duplicate = await build('owlin', undefined, 1, { ruleChoices: [twoAndOne, dexterity, { ...wisdom, optionId: 'dex' }] });
  assert.equal(duplicate.abilityScores.dex, 12);

  const feat = 'strixhaven-initiate';
  const mascot = 'strixhaven-mascot';
  const initiate = (owner: string, key: string, optionType: string, optionId: string) => ({
    choiceId: `choice--legacy--${owner}--${key}`, ownerId: owner,
    ownerType: owner === feat ? 'feat' : 'background', optionType, optionId,
  });
  const college = initiate(feat, 'college', 'college', 'strixhaven-college-prismari');
  const choices = [college, initiate(feat, 'initiate-ability', 'ability', 'wis'),
    initiate(feat, 'prismari-cantrips', 'spell', 'fire-bolt'), initiate(feat, 'prismari-cantrips', 'spell', 'ray-of-frost'),
    initiate(feat, 'prismari-spell', 'spell', 'shield'), initiate(feat, 'quandrix-cantrips', 'spell', 'guidance')];
  const prismari = await build('human', undefined, 4, { selectedFeatIds: [feat, mascot], ruleChoices: choices });
  assert.deepEqual(spells(prismari), ['find-familiar', 'fire-bolt', 'ray-of-frost', 'shield']);
  assert.ok(prismari.capabilities.includes('art-elemental-mascot'));
  assert.ok(!prismari.capabilities.includes('fractal-mascot'));
  assert.equal(prismari.grantedSpells.find(spell => spell.id === 'shield')?.spellcastingSource, 'wis');
  assert.equal(prismari.grantedSpells.find(spell => spell.id === 'shield')?.grantOwnerId, feat);

  const lorehold = 'scc2021-lorehold-student';
  const student = await build('human', undefined, 4, { backgroundId: lorehold, selectedFeatIds: [mascot],
    ruleChoices: [...choices, initiate(lorehold, 'initiate-ability', 'ability', 'cha'),
      initiate(lorehold, 'initiate-cantrips', 'spell', 'light'), initiate(lorehold, 'initiate-spell', 'spell', 'bless')] });
  assert.deepEqual(spells(student), ['bless', 'find-familiar', 'light']);
  assert.ok(student.capabilities.includes('spirit-statue-mascot'));
  assert.ok(!student.capabilities.includes('art-elemental-mascot'));
  assert.deepEqual(spells(await build('human', undefined, 4, { selectedFeatIds: [mascot], ruleChoices: choices })), []);
  assert.ok(!spells(await build('human', undefined, 3, { selectedFeatIds: [feat, mascot], ruleChoices: choices })).includes('find-familiar'));
} finally {
  db.close();
}
console.log('PASS 2014 ancestry substitutions, Owlin choices, Strixhaven grants and mascot restrictions');
