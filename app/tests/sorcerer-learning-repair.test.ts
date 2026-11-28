import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { readCombatState } from '../shared/combat.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { initialSorcererLearning, advanceSorcererLearning } from '../shared/sorcerer-learning.js';
import { reconcileSorcererLearning, planSorcererLearningRepair, sorcererKnowledge } from '../server/sorcerer-learning.js';

const SQL = await initSqlJs();
const rules = new SQL.Database(readFileSync('../data/generated/dnd5e.db'));
const combat = readCombatState(null);
combat.classState.sorcerer.learning = initialSorcererLearning(1, [], ['Legacy spell sources']);
const spell = (spell_id: string) => ({ spell_id, casting_origin: 'class' as const, is_prepared: 0, is_always_prepared: 0 });
const original = {
  classes: [{ class_id: 'sorcerer', level: 5 }, { class_id: 'warlock', subclass_id: 'hexblade', level: 2 }],
  features: [], ruleChoices: [], combat_state_json: JSON.stringify(combat),
  spells: ['shield', 'feather-fall', 'magic-missile', 'mirror-image', 'misty-step', 'fireball', 'enemies-abound', 'hex'].map(spell),
} as CharacterRecord;
const sources = Object.fromEntries(original.spells.filter(row => row.spell_id !== 'hex').map(row => [row.spell_id, 'sorcerer']));
assert.throws(() => planSorcererLearningRepair(original, rules, sources), /count|数量/);
assert.throws(() => planSorcererLearningRepair(original, rules, { ...sources, fireball: 'warlock' }), /source|职业/);
const repaired = planSorcererLearningRepair(original, rules, { ...sources, 'enemies-abound': null });
const state = reconcileSorcererLearning({ ...original, spells: repaired }, original, rules, true)!;
assert.equal(state.level, 5);
assert.deepEqual(state.review, []);
assert.deepEqual(state.pendingLevels, []);
assert.ok(repaired.some(row => row.spell_id === 'hex'));
assert.ok(repaired.some(row => row.spell_id === 'fireball' && row.spellcasting_source === 'sorcerer'));
assert.ok(!repaired.some(row => row.spell_id === 'enemies-abound'));
const knowledge = sorcererKnowledge({ ...original, spells: repaired }, rules).knowledge;
const replacement = knowledge.map(row => row.spell === 'mirror-image'
  ? { spell: 'hypnotic-pattern', minLevel: 5, divine: false } : row);
assert.throws(() => advanceSorcererLearning(state, 5, replacement, false), /one known-spell replacement/);
const advanced = advanceSorcererLearning(state, 6, [...replacement, { spell: 'counterspell', minLevel: 5, divine: false }], false);
assert.deepEqual(advanced.replacedLevels, [6]);
console.log('PASS legacy multiclass Sorcerer repair and subsequent ordinary replacement');
