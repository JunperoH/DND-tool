import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import initSqlJs from 'sql.js';
import { combatStateSchema, readCombatState, emptyCombatState } from '../shared/combat.js';
import { classCombatCommandSchema, type ClassCombatSelection } from '../shared/class-combat.js';
import { buildCombatActions } from '../src/lib/combat-presets.js';

const fixtureDir = mkdtempSync(join(tmpdir(), 'dnd-class-combat-'));
const priorDatabasePath = process.env.CHARACTERS_DB_PATH;
process.env.CHARACTERS_DB_PATH = join(fixtureDir, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
try {
await initDatabases();
const { applyCharacterAction, createCharacterRecord, loadCharacterRecord, updateCharacterRecord, toPortablePayload } = await import('../server/character-store.js');
const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const create = (classId: string, level: number, features: string[]) => createCharacterRecord(db, {
  combat_state_json: JSON.stringify({ ...emptyCombatState(), turnMode: 'tracked' }),
  name: `Class combat ${classId}`, class_id: classId, level, max_hp: 50, current_hp: 10,
  ability_scores_json: '{"str":16,"dex":14,"con":14,"int":8,"wis":12,"cha":16}',
  saving_throw_prof_json: '["str","con"]', proficiency_bonus: 4,
  _classes: [{ class_id: classId, level }],
  _features: features.map((id) => ({ feature_id: id, name: id, source_type: `class:${classId}` })),
});
const read = (id: number) => loadCharacterRecord(db, id, false)!;
const command = (id: number, selection: ClassCombatSelection) => classCombatCommandSchema.parse({
  type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: read(id).revision, selection,
});
const execute = (id: number, selection: ClassCombatSelection) => { applyCharacterAction(db, id, command(id, selection)); return read(id); };

for(const route of ['damage','edit']){
 const id=create('sorcerer',3,[]),plantCombat=readCombatState(read(id).combat_state_json);
 plantCombat.classState.sorcerer.surge={records:[],plant:{sourceId:crypto.randomUUID(),active:true}};
 db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(plantCombat),id]);
 assert.equal(readCombatState(read(id).combat_state_json).classState.sorcerer.surge!.plant!.active,true);
 if(route==='damage')applyCharacterAction(db,id,{type:'takeDamage',amount:10});
 else updateCharacterRecord(db,id,{current_hp:0});
 assert.equal(read(id).current_hp,0);
 assert.equal(readCombatState(read(id).combat_state_json).classState.sorcerer.surge!.plant!.active,false,route);
 assert.equal(readCombatState(read(id).combat_state_json).classState.sorcerer.surge!.plant!.ended,'zero-hp',route);
 applyCharacterAction(db,id,{type:'heal',amount:5});
 assert.equal(read(id).current_hp,5);assert.equal(readCombatState(read(id).combat_state_json).classState.sorcerer.surge!.plant!.active,false);
}

const fighter = create('fighter', 17, ['second-wind', 'action-surge-1-use', 'action-surge-2-uses', 'indomitable-3-uses']);
const first = command(fighter, { ability: 'second-wind', roll: 6 });
applyCharacterAction(db, fighter, first);
assert.equal(read(fighter).current_hp, 33);
assert.equal(JSON.parse(read(fighter).feature_resources_json!)['rule:fighter:second-wind'].used, 1);
let state = readCombatState(read(fighter).combat_state_json);
assert.equal(state.history[0].total, 23);
assert.equal(state.history[0].purpose, 'healing');
assert.equal(state.classState.events.length, 1);
assert.ok(combatStateSchema.safeParse(state).success);
const revision = read(fighter).revision;
applyCharacterAction(db, fighter, first);
assert.equal(read(fighter).revision, revision, 'a replay cannot heal, spend, reroll or increment revision twice');
assert.equal(readCombatState(read(fighter).combat_state_json).history.length, 1);
assert.throws(() => execute(fighter, { ability: 'second-wind', roll: 9 }), /No feature resource/);
assert.equal(read(fighter).current_hp, 33, 'exhausted resource rolls back healing');
applyCharacterAction(db, fighter, { type: 'shortRest' });
execute(fighter, { ability: 'second-wind', roll: 10 });
assert.equal(read(fighter).current_hp, 50, 'healing caps at maximum HP');
assert.equal(readCombatState(read(fighter).combat_state_json).history[0].total, 27, 'history preserves uncapped rolled healing');

execute(fighter, { ability: 'action-surge' });
const surgeState = read(fighter).combat_state_json;
assert.throws(() => execute(fighter, { ability: 'action-surge' }), /already been used/);
assert.equal(read(fighter).combat_state_json, surgeState, 'failed action does not append a history entry');
assert.equal(JSON.parse(read(fighter).feature_resources_json!)['rule:fighter:action-surge'].used, 1);
execute(fighter, { ability: 'next-turn' });
assert.throws(() => execute(fighter, { ability: 'action-surge' }), /own turn/);
execute(fighter, { ability: 'start-own-turn' });
execute(fighter, { ability: 'action-surge' });
assert.equal(JSON.parse(read(fighter).feature_resources_json!)['rule:fighter:action-surge'].used, 2);
const actions = buildCombatActions(read(fighter));
assert.equal(actions.filter((action) => action.classAbility === 'action-surge').length, 1, 'upgrade records do not duplicate a linked action');
assert.equal(actions.find((action) => action.classAbility === 'second-wind')?.category, 'bonus');
execute(fighter, { ability: 'indomitable', save: 'str', failedSave: true, roll: 7 });
assert.equal(readCombatState(read(fighter).combat_state_json).history[0].total, 14, 'save reroll includes proficiency and current modifier');
updateCharacterRecord(db, fighter, { custom_ability_scores_json: '{"str":20}', custom_overrides_json: '{"proficiencyBonus":6}' });
execute(fighter, { ability: 'indomitable', save: 'str', failedSave: true, roll: 7 });
assert.equal(readCombatState(read(fighter).combat_state_json).history[0].total, 18, 'overrides change the next roll');
execute(fighter, { ability: 'indomitable', save: 'int', failedSave: true, roll: 1 });
assert.equal(readCombatState(read(fighter).combat_state_json).history[0].total, 0);

const stale = command(fighter, { ability: 'next-turn' });
applyCharacterAction(db, fighter, { type: 'gainTempHp', amount: 5 });
assert.throws(() => applyCharacterAction(db, fighter, stale), /Character changed/);
assert.equal(read(fighter).temp_hp, 5);
assert.equal(classCombatCommandSchema.safeParse({ ...first, selection: { ability: 'second-wind', roll: 11 } }).success, false);
assert.equal(classCombatCommandSchema.safeParse({ ...first, selection: { ability: 'indomitable', save: 'str', failedSave: false } }).success, false);

const paladin = create('paladin', 2, ['lay-on-hands']);
execute(paladin, { ability: 'lay-on-hands', mode: 'heal-self', amount: 4, target: 'Self', eligibleTarget: true });
assert.equal(read(paladin).current_hp, 14);
execute(paladin, { ability: 'lay-on-hands', mode: 'heal-other', amount: 1, target: 'Ally', eligibleTarget: true });
assert.equal(read(paladin).current_hp, 14, 'healing another creature cannot heal the caster');
assert.throws(() => execute(paladin, { ability: 'lay-on-hands', mode: 'cure', amount: 4, target: 'Ally', eligibleTarget: true }), /costs 5/);
assert.equal(JSON.parse(read(paladin).feature_resources_json!)['rule:paladin:lay-on-hands'].used, 5);
execute(paladin, { ability: 'lay-on-hands', mode: 'cure', amount: 5, target: 'Ally', eligibleTarget: true });
assert.equal(JSON.parse(read(paladin).feature_resources_json!)['rule:paladin:lay-on-hands'].used, 10);

const rogue = create('rogue', 5, ['uncanny-dodge', 'cunning-action']);
applyCharacterAction(db, rogue, { type: 'gainTempHp', amount: 3 });
execute(rogue, { ability: 'uncanny-dodge', damage: 11, visibleAttacker: true });
assert.equal(read(rogue).current_hp, 8);
assert.equal(read(rogue).temp_hp, 0, 'halve before absorbing temporary HP');
execute(rogue, { ability: 'cunning-action', maneuver: 'hide' });
assert.match(readCombatState(read(rogue).combat_state_json).classState.events[0].summaryEn, /Stealth/);
assert.throws(() => execute(rogue, { ability: 'second-wind' }), /does not have/);
updateCharacterRecord(db, rogue, { current_hp: 0 });
assert.throws(() => execute(rogue, { ability: 'cunning-action', maneuver: 'dash' }), /conscious/);
const lowFighter = create('fighter', 1, ['action-surge-1-use']);
assert.throws(() => execute(lowFighter, { ability: 'action-surge' }), /does not have/);
const custom = create('fighter', 2, []);
updateCharacterRecord(db, custom, { _features: [{ feature_id: 'second-wind', name: 'Copied name', is_custom: 1 }] });
assert.throws(() => execute(custom, { ability: 'second-wind' }), /does not have/);

const copied = createCharacterRecord(db, toPortablePayload(read(fighter)));
state = readCombatState(read(copied).combat_state_json);
assert.deepEqual(state, readCombatState(read(fighter).combat_state_json), 'copy preserves the completed resolution and its receipts');
console.log('PASS class combat: atomic healing/cost/history, idempotent replay, stale revision, per-turn limit, current saves, target isolation, rollback, ownership and copy');
db.close();

} finally {
  closeDatabases();
  if (priorDatabasePath === undefined) delete process.env.CHARACTERS_DB_PATH; else process.env.CHARACTERS_DB_PATH = priorDatabasePath;
  assert.equal(dirname(resolve(fixtureDir)), resolve(tmpdir()));
  assert.ok(basename(fixtureDir).startsWith('dnd-class-combat-'));
  rmSync(fixtureDir, {recursive: true, force: true});
}
