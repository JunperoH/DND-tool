import assert from 'node:assert/strict';
import {
  calculateSkillBonus,
  SKILL_PROFICIENCY_LABELS,
} from '../src/engine/skill-proficiency.js';

assert.equal(calculateSkillBonus(2, 3, 'none'), 2);
assert.equal(calculateSkillBonus(2, 3, 'proficient'), 5);
assert.equal(calculateSkillBonus(2, 3, 'expertise'), 8);
assert.equal(calculateSkillBonus(2, 3, 'half-down'), 3);
assert.equal(calculateSkillBonus(2, 3, 'half-up'), 4);
assert.equal(calculateSkillBonus(-1, 2, 'expertise', 1), 4);
assert.equal(SKILL_PROFICIENCY_LABELS.none, '无熟练');
assert.equal(SKILL_PROFICIENCY_LABELS.proficient, '有熟练');
assert.equal(SKILL_PROFICIENCY_LABELS.expertise, '双倍熟练');
assert.equal(SKILL_PROFICIENCY_LABELS['half-down'], '熟练加值的一半');

console.log('skill-proficiency tests passed');
