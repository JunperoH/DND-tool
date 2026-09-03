import assert from 'node:assert/strict';
import {
  buildExpertiseCandidates,
  buildProficiencyReplacementPlan,
} from '../src/lib/proficiency-selection.js';

const allSkills = [
  'acrobatics',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'religion',
];

const sageSorcerer = buildProficiencyReplacementPlan(
  allSkills,
  [
    { sourceId: 'background:sage', proficiencyIds: ['arcana', 'history'] },
    { sourceId: 'class:sorcerer', proficiencyIds: ['arcana', 'deception'] },
  ],
  [],
);

assert.equal(sageSorcerer.requiredCount, 1);
assert.deepEqual(sageSorcerer.conflicts, [{
  id: 'arcana',
  sourceIds: ['background:sage', 'class:sorcerer'],
  extraCount: 1,
}]);
assert.ok(sageSorcerer.candidateIds.includes('athletics'));
assert.ok(!sageSorcerer.candidateIds.includes('arcana'));
assert.ok(!sageSorcerer.candidateIds.includes('history'));
assert.ok(!sageSorcerer.candidateIds.includes('deception'));
assert.equal(sageSorcerer.complete, false);

const resolved = buildProficiencyReplacementPlan(
  allSkills,
  [
    { sourceId: 'background:sage', proficiencyIds: ['arcana', 'history'] },
    { sourceId: 'class:sorcerer', proficiencyIds: ['arcana', 'deception'] },
  ],
  ['athletics'],
);
assert.deepEqual(resolved.validSelectedIds, ['athletics']);
assert.equal(resolved.complete, true);

const duplicateTools = buildProficiencyReplacementPlan(
  ['thieves-tools', 'disguise-kit', 'herbalism-kit'],
  [
    { sourceId: 'class:rogue', proficiencyIds: ['thieves-tools'] },
    { sourceId: 'background:criminal', proficiencyIds: ['thieves-tools'] },
  ],
  [],
);
assert.equal(duplicateTools.requiredCount, 1);
assert.deepEqual(duplicateTools.candidateIds, ['disguise-kit', 'herbalism-kit']);

assert.deepEqual(
  buildExpertiseCandidates(
    'rogue',
    ['arcana', 'deception'],
    ['thieves-tools'],
  ),
  [
    { id: 'arcana', kind: 'skill' },
    { id: 'deception', kind: 'skill' },
    { id: 'thieves-tools', kind: 'tool' },
  ],
);
assert.deepEqual(
  buildExpertiseCandidates(
    'bard',
    ['arcana', 'deception'],
    ['thieves-tools'],
  ),
  [
    { id: 'arcana', kind: 'skill' },
    { id: 'deception', kind: 'skill' },
  ],
);

console.log('proficiency selection tests passed');
