import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { MAGICAL_TINKERING, tinkerSelectionSchema } from '../shared/tinkering-state.js';
import { tinkeringCapacity, resolveTinkering } from '../shared/magical-tinkering.js';
import { druidStateSchema } from '../shared/druid-state.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync('../data/generated/dnd5e.db'));
db.run(readFileSync('schema/characters_schema.sql', 'utf8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Tinkering rules', race_id: 'human', class_id: 'artificer', level: 3, max_hp: 30, current_hp: 30,
  ability_scores_json: '{"int":14}', _classes: [{class_id: 'artificer', level: 1}, {class_id: 'druid', level: 2}],
  _features: [{feature_id: MAGICAL_TINKERING, name: 'Magical Tinkering'}],
  _inventory: [{equipment_id: 'dagger', quantity: 1}, {equipment_id: 'thieves-tools', quantity: 1}]}, rules), false)!;
for (const item of c.inventory) Object.assign(item, queryOne(rules, 'SELECT category,subcategory FROM equipment WHERE id=?', [item.equipment_id]));
const target = c.inventory[0].instance_id!, tool = c.inventory[1].instance_id!, combat = emptyCombatState();
const choice = tinkerSelectionSchema.parse({ability: 'magical-tinkering', target: {kind: 'inventory', itemKey: target}, tools: {kind: 'inventory', itemKey: tool},
  property: {kind: 'message', content: 'Hello', seconds: 1, spoken: true}, toolsInHand: true, touched: true, tiny: true, nonmagical: true, endedIds: []});
for (const int of [1, 8, 10, 12, 18, 20, 30]) assert.equal(tinkeringCapacity({...c, ability_scores_json: JSON.stringify({int})}), Math.max(1, Math.floor((int - 10) / 2)));
assert.throws(() => resolveTinkering({...c, current_hp: 0}, combat, choice, crypto.randomUUID()), /conscious/);
assert.throws(() => resolveTinkering({...c, features: c.features.map(f => ({...f, is_custom: 1}))}, combat, choice, crypto.randomUUID()), /conscious/);
combat.selfEffects.push({id: crypto.randomUUID(), name: 'Stunned', nameEn: 'Stunned', kind: 'other', fromSpell: false, conditions: ['stunned'], expiry: null});
assert.throws(() => resolveTinkering(c, combat, choice, crypto.randomUUID()), /conscious/); combat.selfEffects = [];
const objectId = crypto.randomUUID(); resolveTinkering(c, combat, choice, objectId);
combat.classState.druid.shape = druidStateSchema.parse({shape: {id: crypto.randomUUID(), form: getWildShapeForm(rules, 'wolf')!, currentHp: 11, hitDiceUsed: 0, remainingSeconds: 3600, equipment: 'merged'}}).shape;
const snapshot = structuredClone(combat);
assert.throws(() => resolveTinkering(c, combat, {ability: 'tap-tinkering', objectId, actor: 'Friend', tapped: true}, crypto.randomUUID()), /cannot be tapped/);
assert.throws(() => resolveTinkering(c, combat, {ability: 'end-tinkering', objectId, touched: true}, crypto.randomUUID()), /cannot be touched/);
assert.deepEqual(combat, snapshot);
combat.classState.druid.shape!.equipmentChoices = [{itemKey: tool, mode: 'retained'}];
assert.throws(() => resolveTinkering(c, combat, {ability: 'tap-tinkering', objectId, actor: 'Friend', tapped: true}, crypto.randomUUID()), /unconfirmed/);
combat.classState.druid.droppedEquipment = [target];
assert.match(resolveTinkering(c, combat, {ability: 'tap-tinkering', objectId, actor: 'Friend', tapped: true}, crypto.randomUUID()).summaryEn, /Friend tapped/);
resolveTinkering(c, combat, {ability: 'end-tinkering', objectId, touched: true}, crypto.randomUUID());
combat.classState.druid.droppedEquipment = [target, tool];
assert.throws(() => resolveTinkering(c, combat, choice, crypto.randomUUID()), /Hold thieves tools/);
combat.classState.druid.droppedEquipment = [target];
resolveTinkering(c, combat, choice, crypto.randomUUID());
assert.equal(combat.classState.artificer.tinkering.objects.length, 1);
console.log('PASS Magical Tinkering rules: INT 1–30/minimum capacity, custom-copy/HP/incapacitation, merged/unconfirmed targets, dropped reachable objects, retained tools and failure state integrity');
db.close(); rules.close();
