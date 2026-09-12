import assert from 'node:assert/strict';
import { reconcileFeatureResources } from '../shared/character-resources.js';
import { applyCharacterRuntimeAction, type CharacterRuntimeState } from '../shared/character-runtime.js';
const stats = {cha: 4, wis: 4, proficiencyBonus: 6};
for (const [cls, feature, id, high, low, spent] of [
  ['fighter', 'indomitable-3-uses', 'rule:fighter:indomitable', 17, 9, 3],
  ['monk', 'ki', 'rule:monk:ki', 14, 2, 12],
  ['sorcerer', 'font-of-magic', 'rule:sorcerer:font-of-magic', 10, 2, 8],
  ['paladin', 'lay-on-hands', 'rule:paladin:lay-on-hands', 10, 2, 40],
] as const) {
  const full = reconcileFeatureResources([{class_id: cls, level: high}], [feature], stats, {}); full[id].used = spent;
  const lower = reconcileFeatureResources([{class_id: cls, level: low}], [feature], stats, full);
  assert.equal(lower[id].used, spent, `${cls}: shrinking capacity cannot erase spending`);
  const absent = reconcileFeatureResources([], [], stats, lower);
  assert.equal(absent[id].used, spent); assert.equal(absent[id].max, 0);
  const restored = reconcileFeatureResources([{class_id: cls, level: high}], [feature], stats, absent);
  assert.equal(restored[id].used, spent);
  assert.equal(restored[id].max, full[id].max);
}
const inspiration = reconcileFeatureResources([{class_id: 'bard', level: 3}], ['bardic-inspiration-d6'], stats, {});
for (const [cls, feature, level, id] of [
  ['druid', 'wild-shape', 19, 'rule:druid:wild-shape'],
  ['barbarian', 'rage', 19, 'rule:barbarian:rage'],
] as const) {
  const finite = reconcileFeatureResources([{class_id: cls, level}], [feature], stats, {}); finite[id].used = finite[id].max;
  const unlimited = reconcileFeatureResources([{class_id: cls, level: 20}], [feature, 'archdruid'], stats, finite);
  assert.equal(unlimited[id].inactive, true);
  assert.equal(reconcileFeatureResources([{class_id: cls, level}], [feature], stats, unlimited)[id].used, finite[id].used, 'unlimited eligibility cannot erase earlier spending');
}
const foeId = 'rule:ranger:favored-foe', foeFeature = 'tcoe2020--ranger-favored-foe';
const foe = reconcileFeatureResources([{class_id: 'ranger', level: 1}], [foeFeature], stats, {});
foe[foeId].used = 6;
const lessProficient = reconcileFeatureResources([{class_id: 'ranger', level: 1}], [foeFeature], {...stats, proficiencyBonus: 2}, foe);
assert.equal(lessProficient[foeId].used, 6);
assert.equal(reconcileFeatureResources([{class_id: 'ranger', level: 1}], [foeFeature], stats, lessProficient)[foeId].used, 6);
inspiration['rule:bard:bardic-inspiration'].used = 4;
const lower = reconcileFeatureResources([{class_id: 'bard', level: 3}], ['bardic-inspiration-d6'], {...stats, cha: 1}, inspiration);
assert.equal(lower['rule:bard:bardic-inspiration'].used, 4);
const disabled = reconcileFeatureResources([], [], stats, lower);
const runtime: CharacterRuntimeState = {maxHp: 30, currentHp: 30, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 3, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: disabled};
assert.throws(() => applyCharacterRuntimeAction(runtime, {type: 'useFeatureResource', resourceId: 'rule:bard:bardic-inspiration'}));
const short = applyCharacterRuntimeAction(runtime, {type: 'shortRest'});
assert.equal(short.featureResources['rule:bard:bardic-inspiration'].used, 4);
const long = applyCharacterRuntimeAction(short, {type: 'longRest'});
assert.equal(long.featureResources['rule:bard:bardic-inspiration'].used, 0);
assert.equal(reconcileFeatureResources([{class_id: 'bard', level: 3}], ['bardic-inspiration-d6'], stats, long.featureResources)['rule:bard:bardic-inspiration'].used, 0);
console.log('PASS resource continuity: spent counts survive smaller capacity, source removal/restoration and ability modifiers; inactive spending refused and proper rest recovery');
