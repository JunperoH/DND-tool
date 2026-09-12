import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import {tmpdir} from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';


const fixtureDir=mkdtempSync(resolve(tmpdir(),'dnd-character-store-'));
const priorDatabasePath=process.env.CHARACTERS_DB_PATH;
process.env.CHARACTERS_DB_PATH=resolve(fixtureDir,'characters.db');
const {initDatabases,closeDatabases,queryAll}=await import('../server/db.js');
try{
await initDatabases();
const {createCharacterRecord,loadCharacterRecord,makeExportDocument,toPortablePayload,updateCharacterRecord}=await import('../server/character-store.js');
const here = dirname(fileURLToPath(import.meta.url));
const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(resolve(here, '../schema/characters_schema.sql'), 'utf8'));

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  FAIL ${name}: ${error instanceof Error ? error.message : error}`);
  }
}

console.log('\n=== Character Persistence ===');

const basePayload = {
  name: 'Persistence Test',
  portrait_data_url: 'data:image/png;base64,iVBORw0KGgo=',
  race_id: 'human',
  class_id: 'fighter',
  background_id: 'soldier',
  level: 6,
  data_version: 1,
  ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":8}',
  input_json: '{"version":1,"characterName":"Persistence Test"}',
  computed_snapshot_json: '{"version":1,"totalLevel":6}',
  _classes: [{ class_id: 'fighter', level: 6 }],
  _level_choices: [{
    class_id: 'fighter', level: 6, choice_type: 'feat', feat_id: 'alert',
  }],
  _features: [{ feature_id: 'alert', name: '警觉', source_type: 'feat', level_gained: 6 }],
  _rule_choices: [{
    choice_id: 'fighter-feat-6', option_type: 'feat', option_id: 'alert',
    class_id: 'fighter', level: 6,
  }],
  _spells: [{
    spell_id: 'magic-missile',
    is_prepared: 0,
    is_always_prepared: 0,
    casting_origin: 'class' as const,
    spellcasting_source: 'Wizard',
    grant_owner_type: null,
    grant_owner_id: null,
  }],
  _inventory: [{ equipment_id: 'chain-mail', quantity: 1, is_equipped: 1 }],
};

await test('create and load preserve the complete versioned document', () => {
  const id = createCharacterRecord(db, basePayload);
  const character = loadCharacterRecord(db, id, false);
  assert.ok(character);
  assert.equal(character.data_version, 1);
  assert.equal(character.portrait_data_url, basePayload.portrait_data_url);
  assert.equal(character.input_json, basePayload.input_json);
  assert.equal((character.classes as unknown[]).length, 1);
  assert.equal((character.levelChoices as unknown[]).length, 1);
  assert.equal((character.features as unknown[]).length, 1);
  assert.equal((character.ruleChoices as unknown[]).length, 1);
  assert.equal((character.spells as unknown[]).length, 1);
  assert.equal(character.spells[0].casting_origin, 'class');
  assert.equal(character.spells[0].spellcasting_source, 'Wizard');
  assert.equal((character.inventory as unknown[]).length, 1);
});

await test('full downgrade replacement removes stale related rows', () => {
  const id = createCharacterRecord(db, { ...basePayload, name: 'Downgrade Test' });
  updateCharacterRecord(db, id, {
    level: 3,
    computed_snapshot_json: '{"version":1,"totalLevel":3}',
    _classes: [{ class_id: 'fighter', level: 3 }],
    _level_choices: [],
    _features: [],
    _rule_choices: [],
    _spells: [],
    _inventory: basePayload._inventory,
  });
  const character = loadCharacterRecord(db, id, false);
  assert.ok(character);
  assert.equal(character.level, 3);
  assert.deepEqual((character.classes as Array<{ level: number }>).map((row) => row.level), [3]);
  assert.deepEqual(character.levelChoices, []);
  assert.deepEqual(character.features, []);
  assert.deepEqual(character.ruleChoices, []);
  assert.deepEqual(character.spells, []);
  assert.equal((character.inventory as unknown[]).length, 1);
});

await test('partial relation replacement leaves unrelated collections intact', () => {
  const id = createCharacterRecord(db, { ...basePayload, name: 'Partial Test' });
  updateCharacterRecord(db, id, { _spells: [] });
  const character = loadCharacterRecord(db, id, false);
  assert.ok(character);
  assert.deepEqual(character.spells, []);
  assert.equal((character.classes as unknown[]).length, 1);
  assert.equal((character.features as unknown[]).length, 1);
  assert.equal((character.inventory as unknown[]).length, 1);
});

await test('portable export can create an independent complete copy', () => {
  const sourceId = createCharacterRecord(db, { ...basePayload, name: 'Portable Test' });
  const source = loadCharacterRecord(db, sourceId, false);
  assert.ok(source);
  const document = makeExportDocument(source);
  assert.equal(document.format, 'dnd5e-character');
  assert.equal(document.version, 2);
  const copyId = createCharacterRecord(db, toPortablePayload(source));
  const copy = loadCharacterRecord(db, copyId, false);
  assert.ok(copy);
  assert.notEqual(copyId, sourceId);
  assert.equal(copy.name, source.name);
  assert.equal(document.character.portrait_data_url, basePayload.portrait_data_url);
  assert.equal(copy.portrait_data_url, source.portrait_data_url);
  assert.deepEqual(
    (copy.classes as Array<{ class_id: string; level: number }>).map((row) => [row.class_id, row.level]),
    (source.classes as Array<{ class_id: string; level: number }>).map((row) => [row.class_id, row.level]),
  );
  assert.equal((copy.spells as unknown[]).length, 1);
  assert.equal((copy.inventory as unknown[]).length, 1);
});

await test('failed related-row insert rolls the whole character back', () => {
  const before = queryAll(db, 'SELECT id FROM characters').length;
  assert.throws(() => createCharacterRecord(db, {
    ...basePayload,
    name: 'Rollback Test',
    _rule_choices: [
      basePayload._rule_choices[0],
      basePayload._rule_choices[0],
    ],
  }));
  assert.equal(queryAll(db, 'SELECT id FROM characters').length, before);
});

db.close();
console.log(`\nCharacter persistence results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode=1;

}finally{closeDatabases();if(priorDatabasePath===undefined)delete process.env.CHARACTERS_DB_PATH;else process.env.CHARACTERS_DB_PATH=priorDatabasePath;unlinkSync(resolve(fixtureDir,'characters.db'));rmdirSync(fixtureDir);}
