import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { applyCharacterRuntimeAction as act, reconcileHitDicePools as reconcile, assumeWildShapeLife, revertWildShapeLife, type CharacterRuntimeState } from '../shared/character-runtime.js';
const fighter = (level: number) => ({id: 'fighter', level, hitDie: 10});
const wizard = {id: 'wizard', level: 1, hitDie: 6};
const previous = {fighter: {die: 10, total: 17, used: 15}};
const lower = reconcile([fighter(9)], previous, 15);
assert.deepEqual(lower.fighter, {die: 10, total: 9, used: 15});
const absent = reconcile([wizard], lower, 15);
assert.deepEqual(absent.fighter, {die: 10, total: 0, used: 15, inactive: true});
assert.equal(absent.wizard.used, 0, 'a new sole class must not inherit the previous class spending');
assert.deepEqual(reconcile([fighter(17)], absent, 15).fighter, previous.fighter);
assert.equal(reconcile([fighter(2)], {}, 15).fighter.used, 15, 'empty legacy pools retain aggregate spending');
const runtime: CharacterRuntimeState = {maxHp: 100, currentHp: 10, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 1, hitDiceUsed: 15, hitDicePools: absent, constitutionModifier: 2, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: {}};
const before = structuredClone(runtime);
assert.throws(() => act(runtime, {type: 'spendHitDie', classId: 'fighter', roll: 5}));
const spent = act(runtime, {type: 'spendHitDie', classId: 'wizard', roll: 4});
assert.equal(spent.currentHp, 16); assert.equal(spent.hitDiceUsed, 16); assert.equal(spent.hitDicePools!.wizard.used, 1);
assert.throws(() => act(spent, {type: 'spendHitDie', classId: 'wizard', roll: 4}));
assert.throws(() => act(spent, {type: 'longRest', recoverHitDice: {fighter: 2}}), /Too many/);
assert.deepEqual(act(spent, {type: 'shortRest'}).hitDicePools, spent.hitDicePools);
const rested = act(spent, {type: 'longRest', recoverHitDice: {fighter: 1}});
assert.equal(rested.hitDiceUsed, 15); assert.equal(rested.hitDicePools!.fighter.used, 14); assert.equal(rested.hitDicePools!.wizard.used, 1);
assert.deepEqual(runtime, before, 'all resolutions and rejected operations leave their input intact');
const legacy = {...runtime, hitDiceUsed: 18};
assert.throws(() => act(legacy, {type: 'allocateHitDice', used: {fighter: 14, wizard: 4}}), /Preserve known/);
assert.throws(() => act(legacy, {type: 'spendHitDie', classId: 'wizard', roll: 4}), /Allocate legacy/);
const allocated = act(legacy, {type: 'allocateHitDice', used: {fighter: 17, wizard: 1}});
assert.equal(allocated.hitDicePools!.fighter.used, 17);
assert.throws(() => act(allocated, {type: 'allocateHitDice', used: {fighter: 17, wizard: 1}}), /already allocated/);
assert.throws(() => act({...runtime, hitDicePools: undefined}, {type: 'spendHitDie', healing: 4}), /No hit dice/);
assert.throws(() => act({...runtime, hitDicePools: lower}, {type: 'spendHitDie', healing: 4}), /No hit dice/);
// The form has its own spending; reversion and an expiring-form long rest use the retained body pool.
const SQL = await initSqlJs(), db = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
try {
  const wolf = getWildShapeForm(db, 'wolf')!;
  const body = {...runtime, hitDiceTotal: 2, hitDicePools: reconcile([{id: 'druid', level: 2, hitDie: 8}], previous, 15)};
  const shape = assumeWildShapeLife(body, wolf, 3600);
  const used = act(shape, {type: 'spendHitDie', classId: 'wild-shape:wolf', roll: 3});
  assert.equal(used.hitDiceUsed, 1); assert.equal(used.wildShape!.original.hitDiceUsed, 15);
  assert.deepEqual(revertWildShapeLife(used).hitDicePools, body.hitDicePools);
  const long = act(used, {type: 'longRest', recoverHitDice: {fighter: 1}});
  assert.equal(long.wildShape, undefined); assert.equal(long.hitDiceUsed, 14); assert.equal(long.hitDicePools!.fighter.used, 14); assert.equal(long.hitDicePools!.druid.used, 0);
} finally {db.close();}
console.log('PASS Hit Dice continuity: class identity, over-capacity spending, inactive pools, legacy allocation, exact rest budgets, immutable failure and independent form pools');
