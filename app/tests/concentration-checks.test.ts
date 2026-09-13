import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { surgeSheepForm } from '../shared/polymorph-form.js';
import { projectPolymorphCharacter } from '../shared/polymorph-view.js';
import { emptyCombatState } from '../shared/combat.js';
import { concentrationMode, queueConcentrationCheck, resolveConcentrationCheck } from '../shared/concentration-checks.js';
import { setConcentration } from '../shared/concentration.js';
import { resolveIncomingDamage } from '../shared/incoming-damage.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Concentration rules', class_id: 'warlock', level: 2, max_hp: 100, current_hp: 100,
  ability_scores_json: '{"str":10,"dex":10,"con":14,"int":10,"wis":10,"cha":14}',
  _classes: [{class_id: 'warlock', level: 2}], _features: [{feature_id: 'tcoe2020--eldritch-mind', name: 'Eldritch Mind'}],
  _spells: [{spell_id: 'hex', spellcasting_source: 'warlock'}]}), false)!;
const runtime: CharacterRuntimeState = {maxHp: 100, currentHp: 100, tempHp: 10, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 2, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 2, pactSlotsUsed: 1, featureResources: {}};
for (const [input, damage, dc] of [
  [{amount: 30}, 30, 15], [{amount: 31, resistant: true}, 15, 10],
  [{amount: 15, vulnerable: true}, 30, 15], [{amount: 30, immune: true}, 0, 0],
] as const) {
  const combat = emptyCombatState(); setConcentration(combat, 'hex', crypto.randomUUID());
  const result = resolveIncomingDamage(c, runtime, combat, {ability: 'receive-damage', ...input}, crypto.randomUUID(), () => 1);
  assert.equal(result.amount, damage);
  assert.equal(combat.classState.concentrationChecks.length, damage ? 1 : 0);
  if (damage) assert.equal(combat.classState.concentrationChecks[0].dc, dc);
}
const combat = emptyCombatState(), castId = crypto.randomUUID(); setConcentration(combat, 'hex', castId);
queueConcentrationCheck(c, combat, runtime, 30, crypto.randomUUID());
const check = combat.classState.concentrationChecks[0];
assert.equal(concentrationMode(c, combat, check, 'normal'), 'advantage');
assert.equal(concentrationMode(c, combat, check, 'disadvantage'), 'normal');
const warCaster = {...c, features: [], ruleChoices: [{choice_id: 'variant-human-feat', option_type: 'feat', option_id: 'war-caster', owner_type: 'race', owner_id: 'human', class_id: null, level: 1, name: 'War Caster', metadata_json: null}]};
assert.equal(concentrationMode(warCaster, combat, check, 'normal'), 'advantage');
assert.equal(concentrationMode(warCaster, combat, {...check, spell: false}, 'normal'), 'normal', 'spell-only feat does not cover a nonspell focus');
const rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const sheep = projectPolymorphCharacter(warCaster, surgeSheepForm(getWildShapeForm(rules, 'goat')!), 3);
const transformed = emptyCombatState(); setConcentration(transformed, 'hex', castId);
queueConcentrationCheck(sheep, transformed, runtime, 24, crypto.randomUUID());
const transformedCheck = transformed.classState.concentrationChecks[0];
assert.equal(transformed.classState.spellCasts.length, 0, 'classification survives absent recent cast history');
assert.equal(sheep.spells.length, 0);
assert.equal(transformedCheck.spell, true, 'replacement body retains the original concentration source');
assert.equal(concentrationMode(sheep, transformed, transformedCheck, 'normal'), 'normal', 'sheep cannot use original War Caster');
assert.equal(concentrationMode(warCaster, transformed, transformedCheck, 'normal'), 'advantage', 'reverted body can use its feat');
setConcentration(transformed, 'nonspell-focus', crypto.randomUUID());
queueConcentrationCheck(sheep, transformed, runtime, 10, crypto.randomUUID());
assert.equal(transformed.classState.concentrationChecks.at(-1)!.spell, false);
rules.close();
resolveConcentrationCheck(c, combat, {ability: 'roll-concentration-save', checkId: check.id, rolls: [1, 20]}, crypto.randomUUID(), () => 1);
assert.equal(check.status, 'passed'); assert.equal(combat.concentrationCastId, castId);
assert.throws(() => resolveConcentrationCheck(c, combat, {ability: 'roll-concentration-save', checkId: check.id, rolls: [20, 20]}, crypto.randomUUID(), () => 1));
queueConcentrationCheck(c, combat, runtime, 10, crypto.randomUUID());
setConcentration(combat, 'hex', crypto.randomUUID());
assert.equal(combat.classState.concentrationChecks[1].status, 'cancelled', 'same spell with new cast identity invalidates old save');
const dead = emptyCombatState(); setConcentration(dead, 'hex', castId);
queueConcentrationCheck(c, dead, {...runtime, currentHp: 0}, 100, crypto.randomUUID());
assert.equal(dead.classState.concentrationChecks.length, 0);
console.log('PASS concentration rules: mitigation, temporary HP damage DC, spell advantage and cancellation, cast identity and zero HP');
db.close();
