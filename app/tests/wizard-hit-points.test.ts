import assert from 'node:assert/strict';
import { calculateMaxHp } from '../src/engine/hit-points.ts';
import { hitPointMethod, hitPointValidation, rollHitDie } from '../src/lib/wizard-hit-points.ts';
import { useWizardStore, createWizardSnapshot } from '../src/stores/character-creation.ts';
import { restoreCharacterDocument } from '../src/lib/character-document.ts';

const dice = new Map([['sorcerer', 6], ['warlock', 8]]);
useWizardStore.getState().reset();
const store = useWizardStore.getState();
store.addClass('sorcerer');
store.setClassLevel(0, 3);
store.addClass('warlock');
store.setClassLevel(1, 2);
const state = () => useWizardStore.getState();
const con16 = { str: 10, dex: 10, con: 16, int: 10, wis: 10, cha: 10 };
assert.equal(calculateMaxHp(state().classes, dice, con16), 39);

store.setClassHitPointMethod(0, 1, 'manual');
store.setClassHitDieRoll(0, 1, 1);
assert.equal(hitPointMethod(state().classes[0], 1), 'fixed');
store.setClassHitPointMethod(0, 2, 'manual');
for (const value of [0, -1, 1.5, 7, NaN]) {
  store.setClassHitDieRoll(0, 2, value);
  assert.match(hitPointValidation(state().classes, dice)!, /2 级的 d6 生命骰/);
}
store.setClassHitDieRoll(0, 2, 6);
store.setClassHitPointMethod(0, 3, 'roll');
assert.match(hitPointValidation(state().classes, dice)!, /3 级的 d6 生命骰/);
store.setClassHitDieRoll(0, 3, 5);
store.setClassHitPointMethod(1, 2, 'manual');
store.setClassHitDieRoll(1, 2, 1);
assert.equal(hitPointValidation(state().classes, dice), null);
assert.equal(calculateMaxHp(state().classes, dice, con16), 38);
assert.equal(calculateMaxHp(state().classes, dice, { ...con16, con: 20 }), 48);

// Multiclass level one is editable and never takes the maximum die value.
store.setClassHitPointMethod(1, 1, 'manual');
assert.ok(hitPointValidation(state().classes, dice));
store.setClassHitDieRoll(1, 1, 1);
assert.equal(calculateMaxHp(state().classes, dice, con16), 34);
store.setClassHitPointMethod(1, 1, 'fixed');
assert.equal(state().classes[1].hitDieRolls?.[0], 0);
assert.equal(calculateMaxHp(state().classes, dice, con16), 38);
assert.equal(calculateMaxHp(state().classes, dice, { ...con16, con: 1 }), 5);

const snapshot = createWizardSnapshot(state());
assert.deepEqual(snapshot.classes[0].hitDieRolls, [0, 6, 5]);
assert.deepEqual(snapshot.classes[0].hitPointMethods, ['fixed', 'manual', 'roll']);
const restored = restoreCharacterDocument({
  name: 'Dice HP', race_id: 'human', background_id: 'sage',
  gold: 0, silver: 0, copper: 0, classes: [], spells: [], inventory: [],
  input_json: JSON.stringify(snapshot),
});
store.hydrate(restored);
assert.deepEqual(state().classes, snapshot.classes);
store.setClassLevel(0, 4);
assert.deepEqual(state().classes[0].hitDieRolls, [0, 6, 5]);
assert.equal(hitPointMethod(state().classes[0], 4), 'fixed');
assert.equal(calculateMaxHp(state().classes, dice, con16), 45);
store.setClassLevel(0, 2);
store.setClassLevel(0, 4);
assert.deepEqual(state().classes[0].hitDieRolls, [0, 6, 5]);
store.setClassHitDieRoll(0, 2, 4);
assert.equal(snapshot.classes[0].hitDieRolls?.[1], 6, 'snapshot must not share mutable arrays');

assert.equal(hitPointMethod({ classId: 'sorcerer', level: 2, hitDieRolls: [0, 3] }, 2), 'manual');
assert.equal(hitPointMethod({ classId: 'sorcerer', level: 2, hitDieRolls: [0, 0] }, 2), 'fixed');
const random = Math.random;
try {
  Math.random = () => 0;
  assert.equal(rollHitDie(6), 1);
  Math.random = () => 0.999999;
  assert.equal(rollHitDie(8), 8);
} finally { Math.random = random; }
store.reset();
console.log('PASS level HP: fixed/rolled/manual, validation, first level and multiclass, CON recalculation, persistence, further upgrades, dice endpoints');
