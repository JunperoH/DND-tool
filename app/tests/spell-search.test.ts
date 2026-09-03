import assert from 'node:assert/strict';
import { matchesSpellSearch } from '../src/lib/spell-search.js';

const fireball = {
  id: 'fireball',
  name_en: 'Fireball',
  name_zh: '火球术',
  school_id: 'evocation',
};

assert.equal(matchesSpellSearch(fireball, ''), true);
assert.equal(matchesSpellSearch(fireball, '火球'), true);
assert.equal(matchesSpellSearch(fireball, 'FIRE'), true);
assert.equal(matchesSpellSearch(fireball, 'fire-ball'), true);
assert.equal(matchesSpellSearch(fireball, '塑能'), true);
assert.equal(matchesSpellSearch(fireball, '治疗'), false);

console.log('spell-search tests passed');
