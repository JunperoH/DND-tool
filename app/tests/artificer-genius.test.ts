import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { emptyCombatState } from '../shared/combat.js';
import { geniusLimit, ownsGenius, resolveGenius } from '../shared/artificer-genius.js';
import { FLASH_OF_GENIUS } from '../shared/artificer-state.js';
import { resolveAbilityCheck, MAGICAL_GUIDANCE } from '../shared/ability-checks.js';
import { selfEffectSchema } from '../shared/effect-state.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
function character(level = 7, score = 18) {
  return loadCharacterRecord(db, createCharacterRecord(db, { name: 'Genius', class_id: 'artificer', level, max_hp: 30, current_hp: 30,
    ability_scores_json: JSON.stringify({ str: 10, dex: 14, con: 14, int: score, wis: 13, cha: 13 }),
    skill_prof_json: '["arcana"]', saving_throw_prof_json: '["con","int"]',
    _classes: [{ class_id: 'artificer', level }], _features: [{ feature_id: FLASH_OF_GENIUS, name: 'Flash of Genius' }] }), false)!;
}
const runtime: CharacterRuntimeState = { maxHp: 30, currentHp: 30, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 7, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
  featureResources: { 'rule:sorcerer:font-of-magic': { max: 5, used: 0, reset: 'long' } } };
const self = { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'roll-ability-check', attribute: 'int', skill: 'arcana', rolls: [10], dc: 20 } } as const;
for (const level of [7, 8, 20]) assert.ok(ownsGenius(character(level)));
assert.equal(ownsGenius(character(6)), false);
const custom = character(); custom.features[0].is_custom = 1; assert.equal(ownsGenius(custom), false);
const c = character(), combat = emptyCombatState();
resolveGenius(c, runtime, combat, { ...self, roll: { ...self.roll, rolls: [10] } }, crypto.randomUUID(), () => 1);
assert.equal(combat.history[0].total, 21); assert.equal(combat.history[0].genius!.baseTotal, 17); assert.equal(combat.classState.abilityChecks[0].original.total, 21);
assert.equal(combat.classState.abilityChecks[0].outcome, 'passed'); assert.equal(combat.classState.artificer.geniusUsed, 1); assert.ok(combat.classState.reactionUsed);
assert.throws(() => resolveGenius(c, runtime, combat, { ...self, roll: { ...self.roll, rolls: [10] } }, crypto.randomUUID(), () => 1), /reaction/);
for (const score of [8, 10, 12, 20]) {
  const actor = character(7, score), state = emptyCombatState(), bonus = Math.floor((score - 10) / 2);
  assert.equal(geniusLimit(actor), Math.max(1, bonus));
  resolveGenius(actor, runtime, state, { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'external-check-or-save', kind: 'save', target: 'Ally', distance: 30, visible: true, modifier: 2, mode: 'disadvantage', rolls: [19, 3], dc: 8, context: 'Wisdom save', canRoll: true } }, crypto.randomUUID(), () => 1);
  assert.equal(state.history[0].total, 5 + bonus);
}
const blind = emptyCombatState(); blind.selfEffects.push(selfEffectSchema.parse({ id: crypto.randomUUID(), name: 'Blind', nameEn: 'Blind', kind: 'other', conditions: ['blinded'] }));
assert.throws(() => resolveGenius(c, runtime, blind, { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'external-check-or-save', kind: 'check', target: 'Ally', distance: 1, visible: true, modifier: 0, context: 'Check', canRoll: true } }, crypto.randomUUID(), () => 10), /see/);
assert.equal(blind.classState.artificer.geniusUsed, 0);
// Genius is a bonus on the check, retained when Magical Guidance rerolls a die.
const hybrid = character(); hybrid.classes.push({ class_id: 'sorcerer', level: 5 }); hybrid.features.push(...[MAGICAL_GUIDANCE, 'font-of-magic'].map(feature_id => ({ feature_id, name: feature_id })));
const state = emptyCombatState(), id = crypto.randomUUID();
resolveGenius(hybrid, runtime, state, { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'roll-ability-check', attribute: 'int', rolls: [1], dc: 15 } }, id, () => 1);
const check = state.classState.abilityChecks[0];
resolveAbilityCheck(hybrid, runtime, state, { ability: 'magical-guidance', checkId: id, resultId: id, stillResolving: true, dieIndex: 0, roll: 10 }, crypto.randomUUID(), () => 1);
assert.equal(check.guidance!.total, 18); assert.equal(state.classState.artificer.geniusUsed, 1); assert.equal(state.history[0].genius!.baseTotal, 14);
console.log('PASS Artificer Genius rules: actual levels and feature, skill/save arithmetic, negative bonus/minimum uses, reaction gate, target disadvantage and sight, shared Magical Guidance retention');
db.close();
