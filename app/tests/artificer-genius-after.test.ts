import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { emptyCombatState } from '../shared/combat.js';
import { currentAbilityCheckResult } from '../shared/ability-check-state.js';
import { resolveAbilityCheck, MAGICAL_GUIDANCE } from '../shared/ability-checks.js';
import { resolveGeniusAfter, preserveGeniusEvidence } from '../shared/artificer-genius.js';
import { FLASH_OF_GENIUS } from '../shared/artificer-state.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, { name: 'Genius order', level: 12, class_id: 'artificer', max_hp: 50, current_hp: 50,
  ability_scores_json: '{"str":10,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
  _classes: [{class_id: 'artificer', level: 7}, {class_id: 'sorcerer', level: 5}],
  _features: [FLASH_OF_GENIUS, MAGICAL_GUIDANCE, 'font-of-magic'].map(feature_id => ({feature_id, name: feature_id})) }), false)!;
const runtime: CharacterRuntimeState = {maxHp: 50, currentHp: 50, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 12, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
  featureResources: {'rule:sorcerer:font-of-magic': {max: 5, used: 0, reset: 'long'}}};
for (const order of ['genius-first', 'guidance-first']) {
  const combat = emptyCombatState(), checkId = crypto.randomUUID();
  resolveAbilityCheck(c, runtime, combat, {ability: 'roll-ability-check', attribute: 'int', mode: 'advantage', rolls: [1, 2], dc: 20, context: '', extraBonus: 0, extraReason: '', fearSourceVisible: false, sightOnly: false, hearingOnly: false}, checkId, () => 1);
  const check = combat.classState.abilityChecks[0], original = structuredClone(check.original);
  const after = () => resolveGeniusAfter(c, combat, {ability: 'flash-of-genius-after', stillResolving: true, source: {kind: 'check', checkId, resultId: currentAbilityCheckResult(check).id}}, crypto.randomUUID());
  const guide = () => resolveAbilityCheck(c, runtime, combat, {ability: 'magical-guidance', checkId, resultId: currentAbilityCheckResult(check).id, dieIndex: 1, stillResolving: true, roll: 12}, crypto.randomUUID(), () => 1);
  if (order === 'genius-first') { after(); assert.equal(currentAbilityCheckResult(check).total, 10); guide(); }
  else { guide(); const previous = currentAbilityCheckResult(check).id; after(); assert.equal(combat.history[0].adjustmentOf, previous); }
  assert.deepEqual(check.original, original, 'original roll is retained');
  assert.equal(currentAbilityCheckResult(check).total, 20); assert.equal(check.outcome, 'passed');
  assert.equal(check.bonus, 8); assert.equal(combat.classState.artificer.geniusUsed, 1);
  assert.equal(combat.history[0].rows.reduce((sum, row) => sum + row.total, 0), 20);
  assert.equal(combat.history[0].genius!.baseTotal, 16);
  combat.classState.reactionUsed = false;
  assert.throws(after, /no longer open/);
  const forged = structuredClone(combat); forged.classState.abilityChecks[0].geniusOpen = true; forged.classState.abilityChecks[0].original.total = 999;
  preserveGeniusEvidence(combat, forged); assert.deepEqual(forged.classState.abilityChecks, combat.classState.abilityChecks);
}
const pending = emptyCombatState(), checkId = crypto.randomUUID();
resolveAbilityCheck(c, runtime, pending, {ability: 'roll-ability-check', attribute: 'int', mode: 'normal', rolls: [5], context: '', extraBonus: 0, extraReason: '', fearSourceVisible: false, sightOnly: false, hearingOnly: false}, checkId, () => 1);
const check = pending.classState.abilityChecks[0];
resolveAbilityCheck(c, runtime, pending, {ability: 'ability-check-outcome', checkId, resultId: checkId, outcome: 'failed', adjudicated: true}, crypto.randomUUID(), () => 1);
resolveGeniusAfter(c, pending, {ability: 'flash-of-genius-after', stillResolving: true, source: {kind: 'check', checkId, resultId: checkId}}, crypto.randomUUID());
assert.equal(check.outcome, 'pending', 'unknown DC requires a fresh ruling after adjustment');
resolveAbilityCheck(c, runtime, pending, {ability: 'ability-check-outcome', checkId, resultId: currentAbilityCheckResult(check).id, outcome: 'passed', adjudicated: true}, crypto.randomUUID(), () => 1);
assert.equal(pending.history[0].genius!.outcome, 'passed');
console.log('PASS Genius follow-up rules: both Guidance orders, frozen original, one bonus and use, current result identity, row totals, duplicate protection and unknown-DC re-adjudication');
db.close();
