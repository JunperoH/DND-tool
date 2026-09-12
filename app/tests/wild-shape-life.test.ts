import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { applyCharacterRuntimeAction as act, assumeWildShapeLife, revertWildShapeLife, advanceWildShapeLife, type CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const wolf = getWildShapeForm(db, 'wolf')!, bear = getWildShapeForm(db, 'brown-bear')!;
const original: CharacterRuntimeState = {
  maxHp: 30, currentHp: 21, lifeStatus: 'alive', tempHp: 5, deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 6, hitDiceUsed: 2, hitDicePools: { druid: { die: 8, total: 4, used: 1 }, fighter: { die: 10, total: 2, used: 1 } },
  constitutionModifier: 2, spellSlotsTotal: [4, 3], spellSlotsUsed: [1, 0], pactSlotsTotal: 0, pactSlotsUsed: 0,
  featureResources: { wild: { max: 2, used: 1, reset: 'short' } },
};
const before = structuredClone(original);
const shape = assumeWildShapeLife(original, wolf, 7200);
assert.deepEqual(original, before, 'transforming never mutates its input');
assert.deepEqual([shape.currentHp, shape.maxHp, shape.hitDiceTotal, shape.hitDiceUsed, shape.constitutionModifier], [11, 11, 2, 0, 1]);
assert.deepEqual([shape.wildShape!.original.currentHp, shape.wildShape!.original.maxHp, shape.tempHp], [21, 30, 5]);
assert.deepEqual(revertWildShapeLife(shape), original, 'voluntary reversion returns both original HP and Hit Dice');
assert.equal(act(shape, { type: 'heal', amount: 100 }).currentHp, 11, 'healing caps at form HP');
const hurt = act(shape, { type: 'takeDamage', amount: 12 });
assert.deepEqual([hurt.currentHp, hurt.tempHp, hurt.wildShape!.original.currentHp], [4, 0, 21]);
const healed = act(hurt, { type: 'heal', amount: 3 });
assert.equal(healed.currentHp, 7); assert.equal(revertWildShapeLife(healed).currentHp, 21);
const hitDie = act(hurt, { type: 'spendHitDie', classId: 'wild-shape:wolf', roll: 4 });
assert.deepEqual([hitDie.currentHp, hitDie.hitDiceUsed, hitDie.wildShape!.original.hitDiceUsed], [9, 1, 2]);
assert.deepEqual(revertWildShapeLife(hitDie).hitDicePools, original.hitDicePools);
assert.throws(() => act(hurt, { type: 'spendHitDie', classId: 'druid', roll: 4 }), /Invalid hit-die/);
const reformed = assumeWildShapeLife(hurt, bear, 10800);
assert.deepEqual([reformed.currentHp, reformed.maxHp, reformed.wildShape!.original.currentHp], [34, 34, 21]);
assert.equal(revertWildShapeLife(reformed).tempHp, 0, 'reversion does not restore spent temporary HP');
const paid = act(reformed, { type: 'spendSpellSlot', pool: 'regular', level: 2 });
assert.equal(revertWildShapeLife(paid).spellSlotsUsed[1], 1, 'reversion does not refund spell slots');

// At precisely zero, the druid is still conscious in the original body; massive damage uses that body's threshold.
const exact = act(shape, { type: 'takeDamage', amount: 16, critical: true });
assert.deepEqual([exact.currentHp, exact.maxHp, exact.tempHp, exact.lifeStatus, exact.wildShape], [21, 30, 0, 'alive', undefined]);
const overflow = act(shape, { type: 'takeDamage', amount: 20 });
assert.equal(overflow.currentHp, 17);
assert.equal(overflow.deathSaveFailures, 0);
const down = act(shape, { type: 'takeDamage', amount: 37, critical: true });
assert.deepEqual([down.currentHp, down.lifeStatus, down.deathSaveFailures], [0, 'dying', 0]);
const nearMassive = act(shape, { type: 'takeDamage', amount: 66 });
assert.equal(nearMassive.lifeStatus, 'dying');
const massive = act(shape, { type: 'takeDamage', amount: 67 });
assert.deepEqual([massive.currentHp, massive.maxHp, massive.lifeStatus, massive.deathSaveFailures], [0, 30, 'dead', 3]);
const temporary = act(shape, { type: 'takeDamage', amount: 5 });
assert.equal(temporary.currentHp, 11); assert.equal(temporary.wildShape!.original.currentHp, 21);
assert.deepEqual(shape, assumeWildShapeLife(original, wolf, 7200), 'all resolutions leave the original shape unchanged');

const time = advanceWildShapeLife(shape, 6);
assert.equal(time.wildShape!.remainingSeconds, 7194);
assert.equal(advanceWildShapeLife(time, 7194).wildShape, undefined);
assert.equal(advanceWildShapeLife(shape, 8000).currentHp, 21);
assert.throws(() => advanceWildShapeLife(shape, 0), /positive integer/);
const short = act(hitDie, { type: 'shortRest' });
assert.equal(short.wildShape!.remainingSeconds, 3600);
assert.equal(short.currentHp, 9); assert.equal(short.featureResources.wild.used, 0);
const secondShort = act(short, { type: 'shortRest' });
assert.deepEqual([secondShort.wildShape, secondShort.currentHp, secondShort.hitDiceUsed], [undefined, 21, 2]);
// The original form has two class pools, so the player must choose which dice to recover.
assert.throws(() => act(shape, { type: 'longRest' }), /Choose which hit dice/);
const long = act(shape, { type: 'longRest', recoverHitDice: { druid: 1, fighter: 1 } });
assert.deepEqual([long.wildShape, long.currentHp, long.maxHp, long.hitDiceUsed], [undefined, 30, 30, 0]);
assert.deepEqual(long.spellSlotsUsed, [0, 0]);
const lasting = assumeWildShapeLife(original, bear, 36000);
const lastingHurt = act(lasting, { type: 'takeDamage', amount: 20 });
const lastingSpent = act(lastingHurt, { type: 'spendHitDie', classId: 'wild-shape:brown-bear', roll: 1 });
const lastingRested = act(lastingSpent, { type: 'longRest' });
assert.deepEqual([lastingRested.currentHp, lastingRested.hitDiceUsed, lastingRested.wildShape!.remainingSeconds], [34, 0, 7200]);
assert.equal(revertWildShapeLife(lastingRested).currentHp, 21, 'resting in the active form does not change the frozen original HP');
assert.equal(revertWildShapeLife(lastingRested).hitDiceUsed, 2);
assert.throws(() => assumeWildShapeLife({ ...original, currentHp: 0 }, wolf, 3600), /conscious/);
assert.throws(() => assumeWildShapeLife(original, { ...wolf, maxHp: -1 }, 3600), /positive integer/);
assert.deepEqual(original, before);
for (const [formId, threshold] of [['boar', 7], ['giant-boar', 10]] as const) {
  const form = getWildShapeForm(db, formId)!;
  const fresh = assumeWildShapeLife({ ...original, tempHp: 0 }, form, 36000);
  const nearZero = act(fresh, { type: 'takeDamage', amount: form.maxHp - 1 });
  assert.equal(nearZero.currentHp, 1); assert.equal(nearZero.wildShape!.relentlessUsed, false);
  const saved = act(nearZero, { type: 'takeDamage', amount: threshold });
  assert.equal(saved.currentHp, 1); assert.equal(saved.wildShape!.relentlessUsed, true);
  assert.equal(saved.wildShape!.original.currentHp, 21); assert.equal(nearZero.wildShape!.relentlessUsed, false, 'Relentless leaves input immutable');
  const exhausted = act(saved, { type: 'takeDamage', amount: 2 });
  assert.equal(exhausted.wildShape, undefined); assert.equal(exhausted.currentHp, 20);
  for (const type of ['shortRest', 'longRest'] as const) {
    const rested = act(saved, { type }); assert.equal(rested.wildShape!.relentlessUsed, false);
  }
  const tooMuch = act({ ...nearZero, tempHp: threshold }, { type: 'takeDamage', amount: threshold + 2 });
  assert.equal(tooMuch.wildShape, undefined); assert.equal(tooMuch.currentHp, 20, 'Temporary HP does not turn an over-threshold damage event into a qualifying one');
  const absorbed = act({ ...nearZero, tempHp: threshold }, { type: 'takeDamage', amount: threshold });
  assert.equal(absorbed.wildShape!.relentlessUsed, false, 'No charge is spent when temporary HP absorbs all HP loss');
}
console.log('Relentless life: both 2014 thresholds, temp HP, immutable activation, once per rest, overflow after exhaustion and short/long recharge passed');
db.close();
console.log('Wild Shape life: two HP/Hit Dice pools, original-body preservation, healing, temporary HP, overflow, massive damage, time and rest passed');
