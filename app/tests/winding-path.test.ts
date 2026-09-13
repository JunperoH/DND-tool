import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { emptyCombatState } from '../shared/combat.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { infusionFeatureId, infusionTargets, resolveInfusion, planInfusion, reconcileInfusions } from '../shared/artificer-infusions.js';
import { WINDING_BOOTS, attunementCapacity, openInfusionAttunementRest, attuneInfusion, endInfusionAttunement } from '../shared/infusion-attunement.js';
import { recordBootsPosition, teleportWindingPath, wornWindingBoots } from '../shared/winding-path.js';
import { defensiveFieldBonusUsed } from '../shared/defensive-field.js';
import { buildRollActions } from '../shared/combat-rolls.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Winding Path rules', class_id: 'artificer', level: 6, max_hp: 40, current_hp: 40,
  _classes: [{class_id: 'artificer', level: 6}], _features: [INFUSE_ITEM, infusionFeatureId(WINDING_BOOTS)].map(feature_id => ({feature_id, name: feature_id})),
  _inventory: [{custom_name: 'Leather boots', quantity: 1, is_equipped: 1}]}, rules), false)!;
const key = c.inventory[0].instance_id!, base = emptyCombatState(); base.classState.artificer.infusions.restId = crypto.randomUUID();
const choice = {ability: 'infuse-item' as const, kind: WINDING_BOOTS, itemKey: key, bootsConfirmed: true as const, attuneNow: true, otherAttunedItems: ['Ring', 'Amulet'], nonmagical: true as const, touched: true as const, endedIds: [], restId: base.classState.artificer.infusions.restId!};
assert.equal(infusionTargets(c, base, WINDING_BOOTS)[0].itemKey, key);
for (const level of [2, 5]) {
  const q = {...c, classes: [{...c.classes[0], level}]};
  assert.equal(infusionTargets(q, base, WINDING_BOOTS).length, 0); assert.throws(() => planInfusion(q, base, choice), /prerequisite/);
}
for (const level of [6, 9, 10, 14, 18, 20]) assert.ok(planInfusion({...c, classes: [{...c.classes[0], level}]}, base, choice));
assert.throws(() => planInfusion(c, base, {...choice, bootsConfirmed: undefined}), /pair of boots/);
assert.throws(() => planInfusion(c, base, {...choice, otherAttunedItems: ['Ring', 'Amulet', 'Wand']}), /No free attunement/);
const adept = {...c.features[0], feature_id: 'artificer--magic-item-adept--lvl10', name: 'Magic Item Adept', is_custom: 0};
const savant = {...adept, feature_id: 'artificer--magic-item-savant--lvl14'}, master = {...adept, feature_id: 'artificer--magic-item-master--lvl18'};
for (const [level, expected] of [[9, 3], [10, 4], [14, 5], [18, 6]]) {
  const q = {...c, classes: [{...c.classes[0], level}], features: [...c.features, adept, savant, master]};
  assert.equal(attunementCapacity(q), expected);
  assert.ok(planInfusion(q, base, {...choice, otherAttunedItems: Array.from({length: expected - 1}, (_, i) => `Item ${i}`)}));
  assert.throws(() => planInfusion(q, base, {...choice, otherAttunedItems: Array.from({length: expected}, (_, i) => `Item ${i}`)}), /No free attunement/);
}
assert.equal(attunementCapacity({...c, classes: [{...c.classes[0], level: 20}], features: [...c.features, {...master, is_custom: 1}]}), 3);
let combat = structuredClone(base); const id = crypto.randomUUID(); resolveInfusion(c, combat, choice, id);
assert.equal(wornWindingBoots(c, combat)[0].id, id); assert.equal(combat.classState.artificer.infusions.attunement.bonds.length, 1);
const extraItem = {...c.inventory[0], instance_id: crypto.randomUUID()}, reassigned = structuredClone(combat), replacement = crypto.randomUUID();
resolveInfusion({...c, inventory: [...c.inventory, extraItem]}, reassigned, {...choice, itemKey: extraItem.instance_id, endedIds: [id]}, replacement);
assert.deepEqual(reassigned.classState.artificer.infusions.attunement.bonds.map(b => b.infusionId), [replacement]);
assert.equal(reassigned.classState.artificer.infusions.attunement.events[1].reason, 'infusion-ended');

assert.equal(buildRollActions({...c, combat_state_json: JSON.stringify(combat)}).find(a => a.sourceId === 'item:winding-path')!.category, 'bonus');
assert.equal(wornWindingBoots({...c, inventory: c.inventory.map(i => ({...i, is_equipped: 0}))}, combat).length, 0);
const a = crypto.randomUUID(), b = crypto.randomUUID();
recordBootsPosition(c, combat, {ability: 'record-boots-position', label: 'Door', occupiedNow: true}, a);
recordBootsPosition(c, combat, {ability: 'record-boots-position', label: 'Pillar', occupiedNow: true}, b);
const teleport = {ability: 'winding-path' as const, infusionId: id, positionId: a, distance: 15, visible: true as const, unoccupied: true as const};
for (const invalid of [{...teleport, distance: 16}, {...teleport, distance: 0}, {...teleport, positionId: b}, {...teleport, positionId: crypto.randomUUID()}]) {
  const before = structuredClone(combat); assert.throws(() => teleportWindingPath(c, combat, invalid, crypto.randomUUID())); assert.deepEqual(combat, before);
}
for (const flag of ['spell', 'monk', 'weapon', 'class'] as const) {
  const blocked = structuredClone(combat);
  if (flag === 'spell') blocked.classState.spellTiming.bonus = true;
  if (flag === 'monk') blocked.classState.monk.bonusUsed = true;
  if (flag === 'weapon') blocked.classState.attacks.bonusUsed = true;
  if (flag === 'class') blocked.classState.usedThisTurn.push('action:class-bonus-spent');
  assert.throws(() => teleportWindingPath(c, blocked, teleport, crypto.randomUUID()), /bonus action/);
}
const old = structuredClone(combat); old.classState.turn++;
assert.throws(() => teleportWindingPath(c, old, teleport, crypto.randomUUID()), /earlier this turn/);
// A plane transition invalidates old destinations, including legacy unlabelled positions.
const planar=structuredClone(combat);planar.classState.sorcerer.surge={records:[],planarPosition:{plane:'Astral',location:null,eventId:crypto.randomUUID(),reason:'astral-departure'}};
const unchanged=structuredClone(planar);assert.throws(()=>teleportWindingPath(c,planar,teleport,crypto.randomUUID()),/current plane/);assert.deepEqual(planar,unchanged);
const astralDoor=crypto.randomUUID();recordBootsPosition(c,planar,{ability:'record-boots-position',label:'Door',occupiedNow:true},astralDoor);recordBootsPosition(c,planar,{ability:'record-boots-position',label:'Astral pillar',occupiedNow:true},crypto.randomUUID());assert.equal(planar.classState.artificer.infusions.windingPath.visited.filter(p=>p.label==='Door').length,2);
assert.throws(()=>teleportWindingPath(c,planar,teleport,crypto.randomUUID()),/current plane/);
const astralMove=teleportWindingPath(c,planar,{...teleport,positionId:astralDoor},crypto.randomUUID());assert.equal(astralMove.plane,'Astral');assert.equal(planar.classState.sorcerer.surge.planarPosition!.location,'Door');
const moved = teleportWindingPath(c, combat, teleport, crypto.randomUUID()); assert.equal(moved.from, 'Pillar'); assert.equal(moved.to, 'Door');
assert.equal(combat.classState.artificer.infusions.windingPath.current, 'Door'); assert.ok(defensiveFieldBonusUsed(combat));
assert.throws(() => teleportWindingPath(c, combat, {...teleport, positionId: b}, crypto.randomUUID()), /bonus action/);
// No automatic re-attunement after death or loss of the infused object.
reconcileInfusions({...c, life_status: 'dead'}, combat); assert.equal(combat.classState.artificer.infusions.attunement.bonds.length, 0); assert.equal(combat.classState.artificer.infusions.attunement.otherItems.length, 0);
reconcileInfusions(c, combat); assert.equal(wornWindingBoots(c, combat).length, 0);
combat = structuredClone(base); resolveInfusion(c, combat, {...choice, attuneNow: false}, id);
assert.equal(wornWindingBoots(c, combat).length, 0);
const attune = {ability: 'attune-infusion' as const, infusionId: id, restId: crypto.randomUUID(), focusedOnItem: true as const, otherAttunedItems: []};
assert.throws(() => attuneInfusion(c, combat, attune), /short rest/);
openInfusionAttunementRest(c, combat); attune.restId = combat.classState.artificer.infusions.attunement.rest!.id;
attuneInfusion(c, combat, attune); assert.equal(combat.classState.artificer.infusions.attunement.rest, null);
assert.throws(() => endInfusionAttunement(c, combat, {ability: 'end-infusion-attunement', infusionId: id, reason: 'released', confirmed: true}), /another short rest/);
openInfusionAttunementRest(c, combat);
endInfusionAttunement(c, combat, {ability: 'end-infusion-attunement', infusionId: id, reason: 'released', confirmed: true, restId: combat.classState.artificer.infusions.attunement.rest!.id});
assert.equal(combat.classState.artificer.infusions.attunement.bonds.length, 0); assert.equal(combat.classState.artificer.infusions.items.length, 1);
openInfusionAttunementRest(c, combat); attuneInfusion(c, combat, {...attune, restId: combat.classState.artificer.infusions.attunement.rest!.id});
reconcileInfusions({...c, features: []}, combat); assert.equal(combat.classState.artificer.infusions.attunement.bonds.length, 0);
assert.equal(combat.classState.artificer.infusions.attunement.events[0].reason, 'infusion-ended');
console.log('PASS Winding Path rules: creation level, actual boots, attunement capacity/immediate/short-rest/end/death, worn source, visited-this-turn and range, bonus conflicts, teleport receipts and stale positions');
db.close(); rules.close();
