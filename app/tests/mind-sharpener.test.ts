import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { resolveInfusion, infusionItemEligible, infusionArmorBonus, weaponInfusion } from '../shared/artificer-infusions.js';
import { mindSharpenerIssue, wornMindSharpeners, restoreInfusionDawn } from '../shared/mind-sharpener.js';
import { queueConcentrationCheck, resolveConcentrationCheck } from '../shared/concentration-checks.js';
import { setConcentration } from '../shared/concentration.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { druidStateSchema } from '../shared/druid-state.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync('../data/generated/dnd5e.db'));
db.run(readFileSync('schema/characters_schema.sql', 'utf8'));
const mind = 'tcoe2020--artificer-infusion-mind-sharpener';
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Mind Sharpener rules', race_id: 'human', class_id: 'artificer', level: 17, max_hp: 500, current_hp: 500,
  ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}', saving_throw_prof_json: '["con"]',
  _classes: [{class_id: 'artificer', level: 7}, {class_id: 'fighter', level: 9}, {class_id: 'warlock', level: 1}],
  _features: [INFUSE_ITEM, mind, 'indomitable-1-use', 'artificer--flash-of-genius--lvl7'].map(feature_id => ({feature_id, name: feature_id})),
  _spells: [{spell_id: 'hex'}], _inventory: ['robes', 'shield', 'leather-armor', 'longsword'].map(equipment_id => ({equipment_id, quantity: 1, is_equipped: 1}))}, rules), false)!;
for (const item of c.inventory) Object.assign(item, queryOne(rules, 'SELECT category,subcategory,properties_json FROM equipment WHERE id=?', [item.equipment_id]));
assert.ok(infusionItemEligible(c.inventory[0], 'mind-sharpener')); assert.ok(infusionItemEligible(c.inventory[2], 'mind-sharpener'));
assert.ok(!infusionItemEligible(c.inventory[1], 'mind-sharpener')); assert.ok(!infusionItemEligible(c.inventory[3], 'mind-sharpener'));
const combat = emptyCombatState(), runtime: CharacterRuntimeState = {maxHp: 500, currentHp: 500, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 17, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
  featureResources: {'rule:fighter:indomitable': {max: 1, used: 0, reset: 'long'}}};
combat.classState.artificer.infusions.restId = crypto.randomUUID();
const infusionId = crypto.randomUUID();
resolveInfusion(c, combat, {ability: 'infuse-item', kind: 'mind-sharpener', itemKey: c.inventory[0].instance_id!, restId: combat.classState.artificer.infusions.restId, touched: true, nonmagical: true}, infusionId);
const item = combat.classState.artificer.infusions.items[0];
assert.equal(item.charges, 4); assert.equal(infusionArmorBonus(c, combat), 0); assert.equal(weaponInfusion(c, combat, 'longsword')?.bonus, 0);
setConcentration(combat, 'hex', crypto.randomUUID());
const pending = (spell = true) => {
  queueConcentrationCheck(c, combat, runtime, 80, crypto.randomUUID()); const check = combat.classState.concentrationChecks.at(-1)!; check.spell = spell;
  resolveConcentrationCheck(c, combat, {ability: 'roll-concentration-save', checkId: check.id, rolls: [1]}, crypto.randomUUID(), () => 1, runtime); return check;
};
const check = pending(), original = structuredClone(combat.history[0]), total = check.result!.total;
assert.equal(mindSharpenerIssue({...c, current_hp: 0}, combat, check, infusionId), 'incapacitated');
assert.equal(wornMindSharpeners({...c, classes: c.classes.map(row => row.class_id === 'artificer' ? {...row, level: 1} : row)}, combat).length, 0);
assert.equal(wornMindSharpeners({...c, features: c.features.map(row => row.feature_id === mind ? {...row, is_custom: 1} : row)}, combat).length, 0);
c.inventory[0].quantity = 2; assert.equal(wornMindSharpeners(c, combat).length, 0); c.inventory[0].quantity = 1;
c.inventory[0].is_equipped = 0; assert.equal(mindSharpenerIssue(c, combat, check, infusionId), 'equipment'); c.inventory[0].is_equipped = 1;
combat.classState.druid.droppedEquipment = [item.itemKey]; assert.equal(wornMindSharpeners(c, combat).length, 0); combat.classState.druid.droppedEquipment = [];
combat.classState.druid.shape = druidStateSchema.parse({shape: {id: crypto.randomUUID(), form: getWildShapeForm(rules, 'wolf')!, currentHp: 11, hitDiceUsed: 0, remainingSeconds: 3600, equipment: 'merged'}}).shape;
assert.equal(wornMindSharpeners(c, combat).length, 0);
combat.classState.druid.shape!.equipmentChoices = [{itemKey: item.itemKey, mode: 'retained'}]; assert.equal(wornMindSharpeners(c, combat).length, 1); combat.classState.druid.shape = null;
resolveConcentrationCheck(c, combat, {ability: 'mind-sharpener', checkId: check.id, resultId: check.result!.id, infusionId, stillResolving: true}, crypto.randomUUID(), () => 1, runtime);
assert.equal(check.status, 'passed'); assert.equal(check.result!.total, total); assert.equal(item.charges, 3); assert.equal(combat.classState.reactionUsed, true);
assert.deepEqual(combat.history[1], original); assert.equal(combat.history[0].adjustmentOf, original.id); assert.match(combat.history[0].nameEn!, /succeeds instead/);
const noSpell = pending(false); assert.equal(mindSharpenerIssue(c, combat, noSpell, infusionId), 'spell');
resolveConcentrationCheck(c, combat, {ability: 'end-concentration-check', checkId: noSpell.id, endConcentration: true}, crypto.randomUUID(), () => 1, runtime);
setConcentration(combat, 'hex', crypto.randomUUID()); combat.classState.reactionUsed = false;
c.inventory[0].is_equipped = 0; const late = pending(); c.inventory[0].is_equipped = 1;
assert.equal(mindSharpenerIssue(c, combat, late, infusionId), 'timing');
resolveConcentrationCheck(c, combat, {ability: 'reroll-concentration-save', checkId: late.id, resultId: late.result!.id, method: 'indomitable', roll: 1, acceptNewResult: true}, crypto.randomUUID(), () => 1, runtime);
assert.equal(mindSharpenerIssue(c, combat, late, infusionId), '');
resolveConcentrationCheck(c, combat, {ability: 'mind-sharpener', checkId: late.id, resultId: late.result!.id, infusionId, stillResolving: true}, crypto.randomUUID(), () => 1, runtime); assert.equal(item.charges, 2);
combat.classState.reactionUsed = false; const genius = pending();
resolveConcentrationCheck(c, combat, {ability: 'genius-concentration-save', checkId: genius.id, resultId: genius.result!.id, stillResolving: true}, crypto.randomUUID(), () => 1, runtime);
assert.equal(mindSharpenerIssue(c, combat, genius, infusionId), 'reaction');
assert.throws(() => resolveConcentrationCheck(c, combat, {ability: 'mind-sharpener', checkId: genius.id, resultId: genius.result!.id, infusionId, stillResolving: true}, crypto.randomUUID(), () => 1, runtime), /unavailable/);
const before = structuredClone(combat);
assert.throws(() => restoreInfusionDawn(combat, {ability: 'infusion-dawn', expectedDawn: 1, nextDawn: true, rolls: []}, crypto.randomUUID(), () => 1), /one d4/); assert.deepEqual(combat, before);
restoreInfusionDawn(combat, {ability: 'infusion-dawn', expectedDawn: 1, nextDawn: true, rolls: [{infusionId, roll: 4}]}, crypto.randomUUID(), () => 1);
assert.equal(item.charges, 4); assert.equal(combat.history[0].rows[0].dice[0], 4); assert.match(combat.history[0].rows[0].nameEn!, /regained 2/);
assert.throws(() => restoreInfusionDawn(combat, {ability: 'infusion-dawn', expectedDawn: 1, nextDawn: true}, crypto.randomUUID(), () => 1), /already recorded/);
console.log('PASS Mind Sharpener rules: armor/robes, wearer and form timing, spell-only failure, unchanged failed dice with success evidence, reroll/Genius reaction interaction, protected charges and dawn d4 cap');
db.close(); rules.close();
