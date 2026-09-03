import assert from 'node:assert/strict';
import {
  createEmptyCustomBackground,
  validateCustomBackground,
} from '../src/lib/custom-background.js';

const empty = createEmptyCustomBackground();
assert.equal(validateCustomBackground(empty).valid, false);

const valid = {
  ...empty,
  name: '边境抄写员',
  skillProficiencies: ['history', 'survival'],
  toolProficiencies: ['calligraphers-supplies'],
  languages: ['elvish'],
  featureBackgroundId: 'sage',
  equipmentBackgroundId: 'outlander',
};
assert.deepEqual(validateCustomBackground(valid), { valid: true });

assert.match(
  validateCustomBackground({
    ...valid,
    skillProficiencies: ['history', 'history'],
  }).message ?? '',
  /两项不同的技能/,
);
assert.match(
  validateCustomBackground({
    ...valid,
    toolProficiencies: ['calligraphers-supplies', 'disguise-kit'],
  }).message ?? '',
  /合计选择两项/,
);

console.log('custom-background tests passed');
