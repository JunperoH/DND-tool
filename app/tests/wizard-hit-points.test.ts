import assert from 'node:assert/strict';
import { calculateMaxHp } from '../src/engine/hit-points.ts';
import { hitPointMethod, hitPointValidation, rollHitDie } from '../src/lib/wizard-hit-points.ts';
import type { WizardClass, WizardSnapshot } from '../src/lib/wizard-snapshot.ts';
import { restoreCharacterDocument } from '../src/lib/character-document.ts';

const dice = new Map([['sorcerer', 6], ['warlock', 8]]);
const sorcerer: WizardClass = { classId: 'sorcerer', level: 3 };
const warlock: WizardClass = { classId: 'warlock', level: 2 };
const classes = [sorcerer, warlock];
const con16 = { str: 10, dex: 10, con: 16, int: 10, wis: 10, cha: 10 };
assert.equal(calculateMaxHp(classes, dice, con16), 39);

sorcerer.hitPointMethods = ['fixed', 'manual', 'roll'];
sorcerer.hitDieRolls = [0, 0, 0];
for (const value of [0, -1, 1.5, 7, NaN]) {
  sorcerer.hitDieRolls[1] = value;
  assert.match(hitPointValidation(classes, dice)!, /2 级的 d6 生命骰/);
}
sorcerer.hitDieRolls[1] = 6;
assert.match(hitPointValidation(classes, dice)!, /3 级的 d6 生命骰/);
sorcerer.hitDieRolls[2] = 5;
warlock.hitPointMethods = ['fixed', 'manual'];
warlock.hitDieRolls = [0, 1];
assert.equal(hitPointValidation(classes, dice), null);
assert.equal(calculateMaxHp(classes, dice, con16), 38);
assert.equal(calculateMaxHp(classes, dice, { ...con16, con: 20 }), 48);

warlock.hitPointMethods[0] = 'manual';
assert.ok(hitPointValidation(classes, dice));
warlock.hitDieRolls[0] = 1;
assert.equal(calculateMaxHp(classes, dice, con16), 34);
warlock.hitPointMethods[0] = 'fixed';
warlock.hitDieRolls[0] = 0;
assert.equal(calculateMaxHp(classes, dice, con16), 38);
assert.equal(calculateMaxHp(classes, dice, { ...con16, con: 1 }), 5);

const snapshot: WizardSnapshot = {
  version: 2, raceId: 'human', subraceId: '', classes, backgroundId: 'sage',
  abilityMode: 'manual', baseAbilityScores: con16, abilityScoresAreFinal: false,
  racialBonusMode: 'default', customRacialBonuses: [], skillProficiencies: [],
  selectedSpells: [], levelChoices: [], featureChoices: {}, inventory: [],
  gold: 0, silver: 0, copper: 0, characterName: 'Dice HP', playerName: '',
};
const restored = restoreCharacterDocument({
  name: 'Dice HP', race_id: 'human', background_id: 'sage',
  gold: 0, silver: 0, copper: 0, classes: [], spells: [], inventory: [],
  input_json: JSON.stringify(snapshot),
});
assert.deepEqual(restored.classes, snapshot.classes);
restored.classes[0].level = 4;
assert.equal(hitPointMethod(restored.classes[0], 4), 'fixed');
assert.equal(calculateMaxHp(restored.classes, dice, con16), 45);

assert.equal(hitPointMethod({ classId: 'sorcerer', level: 2, hitDieRolls: [0, 3] }, 2), 'manual');
assert.equal(hitPointMethod({ classId: 'sorcerer', level: 2, hitDieRolls: [0, 0] }, 2), 'fixed');
const random = Math.random;
try {
  Math.random = () => 0;
  assert.equal(rollHitDie(6), 1);
  Math.random = () => 0.999999;
  assert.equal(rollHitDie(8), 8);
} finally { Math.random = random; }
console.log('PASS level HP: fixed/rolled/manual, validation, multiclass, CON recalculation, persistence and advancement');
