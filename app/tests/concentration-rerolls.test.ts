import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { emptyCombatState } from '../shared/combat.js';
import { queueConcentrationCheck, resolveConcentrationCheck, concentrationRerollIssue } from '../shared/concentration-checks.js';
import { setConcentration } from '../shared/concentration.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Reroll combination', class_id: 'fighter', level: 16, max_hp: 100, current_hp: 100,
  ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}', saving_throw_prof_json: '["con"]',
  _classes: [{class_id: 'fighter', level: 9}, {class_id: 'artificer', level: 7}],
  _features: ['indomitable-1-use', 'artificer--flash-of-genius--lvl7'].map(feature_id => ({feature_id, name: feature_id}))}), false)!;
const runtime: CharacterRuntimeState = {maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 16, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
  featureResources: {'rule:fighter:indomitable': {max: 1, used: 0, reset: 'long'}}};
for (const first of ['genius', 'reroll']) {
  const combat = emptyCombatState(); setConcentration(combat, 'Test focus', crypto.randomUUID());
  queueConcentrationCheck(c, combat, runtime, 30, crypto.randomUUID()); const check = combat.classState.concentrationChecks[0];
  resolveConcentrationCheck(c, combat, {ability: 'roll-concentration-save', checkId: check.id, rolls: [1], genius: first === 'genius'}, crypto.randomUUID(), () => 1, runtime);
  assert.equal(check.status, 'decision'); const original = structuredClone(combat.history[0]);
  const updated = resolveConcentrationCheck(c, combat, {ability: 'reroll-concentration-save', checkId: check.id, resultId: check.result!.id, method: 'indomitable', roll: 4, acceptNewResult: true}, crypto.randomUUID(), () => 1, runtime);
  assert.equal(updated.runtime!.featureResources['rule:fighter:indomitable'].used, 1);
  assert.deepEqual(combat.history[1], original, 'reroll cannot mutate original dice or Genius evidence');
  if (first === 'reroll') resolveConcentrationCheck(c, combat, {ability: 'genius-concentration-save', checkId: check.id, resultId: check.result!.id, stillResolving: true}, crypto.randomUUID(), () => 1, updated.runtime);
  assert.equal(check.status, 'passed'); assert.equal(check.result!.total, 15);
  assert.equal(combat.classState.artificer.geniusUsed, 1); assert.equal(check.result!.genius!.baseTotal, 11);
  assert.equal(combat.history[0].rows.reduce((sum, row) => sum + row.total, 0), 15);
  assert.match(concentrationRerollIssue(c, combat, check, 'indomitable', runtime.featureResources), /already rerolled/);
}
const combat = emptyCombatState(); setConcentration(combat, 'Test focus'); queueConcentrationCheck(c, combat, runtime, 40, crypto.randomUUID());
const check = combat.classState.concentrationChecks[0];
resolveConcentrationCheck(c, combat, {ability: 'roll-concentration-save', checkId: check.id, mode: 'advantage', rolls: [1, 2]}, crypto.randomUUID(), () => 1, runtime);
const originalId = check.result!.id;
resolveConcentrationCheck(c, combat, {ability: 'reroll-concentration-save', checkId: check.id, resultId: originalId, method: 'indomitable', dieIndex: 1, roll: 20, acceptNewResult: true}, crypto.randomUUID(), () => 1, runtime);
assert.deepEqual(check.result!.dice, [1, 20]); assert.equal(check.result!.mode, 'advantage');
assert.deepEqual(combat.history[1].rows[0].dice, [1, 2]); assert.equal(combat.history[0].adjustmentOf, originalId);
console.log('PASS concentration rerolls: Genius both orders, retained bonus and original history, one cost, fixed other die, result identity and feature reuse guard');
db.close();
