import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { createArcaneArmor } from '../shared/arcane-armor.js';
import { ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL } from '../shared/arcane-armor-state.js';
import { chooseArmorModel, armorWeaponById, THUNDER_GAUNTLETS as TG, LIGHTNING_LAUNCHER as LL } from '../shared/armor-model.js';
import { ARMOR_MODIFICATIONS, type ArmorComponent } from '../shared/armor-infusions.js';
import { INFUSE_ITEM, infusionKinds, type InfusionKind } from '../shared/infusion-state.js';
import { infusionFeatureId, infusionCapacity, infusionBaseCapacity, infusionTargets, infusionReplacementIds, resolveInfusion, planInfusion, infusionArmorBonus, armorWeaponInfusion } from '../shared/artificer-infusions.js';
import { planWeaponRoll, resolveWeaponRoll } from '../shared/weapon-combat.js';
import { buildRollActions } from '../shared/combat-rolls.js';
import { wornMindSharpeners } from '../shared/mind-sharpener.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';

const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Armor Infusions rules', class_id: 'artificer', level: 9, max_hp: 40, current_hp: 40,
  ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
  _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 9}],
  _features: [ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL, ARMOR_MODIFICATIONS, INFUSE_ITEM, ...infusionKinds.filter(k => ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].includes(k)).map(infusionFeatureId)].map(feature_id => ({feature_id, name: feature_id})),
  _inventory: ['plate-armor', 'smiths-tools', 'shield', 'longsword', 'handaxe', 'robes'].map((equipment_id, i) => ({equipment_id, quantity: 1, is_equipped: Number(i === 0)}))}, rules), false)!;
for (const item of c.inventory) Object.assign(item, queryOne(rules, 'SELECT category,subcategory,name_zh,name_en,properties_json FROM equipment WHERE id=?', [item.equipment_id]));
const key = c.inventory[0].instance_id!, toolKey = c.inventory[1].instance_id!;
const base = emptyCombatState(), armor = createArcaneArmor(c, base, key, toolKey, crypto.randomUUID());
chooseArmorModel(c, base, {armorId: armor.id, model: 'guardian', launcher: 'chest', toolKey});
base.classState.artificer.infusions.restId = crypto.randomUUID();
for (const [level, maximum] of [[8, 3], [9, 5], [10, 6], [14, 7], [18, 8], [20, 8]]) assert.equal(infusionCapacity({...c, classes: [{...c.classes[0], level}]}), maximum);
for (const character of [{...c, classes: [{...c.classes[0], subclass_id: 'alchemist'}]}, {...c, features: c.features.map(f => f.feature_id === ARMOR_MODIFICATIONS ? {...f, is_custom: 1} : f)}]) {
  assert.equal(infusionCapacity(character), 3); assert.ok(infusionTargets(character, base, 'enhanced-weapon').every(t => !t.component));
}
let combat = structuredClone(base);
const choice = (kind: InfusionKind, index: number, component?: ArmorComponent) => {
  const target = {itemKey: c.inventory[index].instance_id!, component};
  return {ability: 'infuse-item' as const, kind, ...target, restId: combat.classState.artificer.infusions.restId!, nonmagical: true as const, touched: true as const, endedIds: infusionReplacementIds(c, combat, kind, target)};
};
for (const component of ['boots', 'helmet'] as const) assert.throws(() => planInfusion(c, combat, choice('enhanced-defense', 0, component)), /compatible/);
assert.throws(() => planInfusion(c, combat, choice('returning-weapon', 0, 'weapon')), /compatible/);
assert.throws(() => planInfusion({...c, classes: [{...c.classes[0], level: 8}]}, combat, choice('enhanced-weapon', 0, 'weapon')), /compatible/);
resolveInfusion(c, combat, choice('enhanced-defense', 0, 'chest'), crypto.randomUUID());
assert.equal(infusionArmorBonus(c, combat), 1);
resolveInfusion(c, combat, choice('enhanced-weapon', 0, 'weapon'), crypto.randomUUID());
assert.equal(combat.classState.artificer.infusions.items.length, 2);
const weaponOnly = structuredClone(combat); weaponOnly.classState.artificer.infusions.items = weaponOnly.classState.artificer.infusions.items.filter(i => i.component === 'weapon');
const belowNine = {...c, classes: [{...c.classes[0], level: 8}]};
assert.throws(() => planInfusion(belowNine, weaponOnly, choice('mind-sharpener', 0)), /already bears/, 'ordinary-item route cannot add a component below level nine');
assert.ok(infusionTargets(belowNine, weaponOnly, 'mind-sharpener').every(t => t.itemKey !== key));
assert.throws(() => planInfusion(c, combat, choice('mind-sharpener', 0, 'chest')), /already bears/);
assert.ok(infusionTargets(c, combat, 'enhanced-weapon').every(t => t.component !== 'weapon'));
const runtime: CharacterRuntimeState = {maxHp: 40, currentHp: 40, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0, hitDiceTotal: 9, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: {}};
const attack = {ability: 'weapon-roll' as const, kind: 'attack' as const, weaponId: TG, options: {}, context: {attackTarget: {target: 'Ogre', creature: true}}, armorWeapon: {handFree: true as const}};
const result = resolveWeaponRoll(c, runtime, combat, armorWeaponById(TG)!, attack, crypto.randomUUID(), () => 10);
assert.equal(result.record.magicalAttack, true); assert.equal(result.record.rows[0].bonus, 9);
assert.equal(buildRollActions({...c, combat_state_json: JSON.stringify(combat)}).find(a => a.sourceId === TG)!.attackBonus, 9);
const higher = {...c, classes: [{...c.classes[0], level: 10}]};
assert.equal(armorWeaponInfusion(higher, combat)!.bonus, 2);
const damage = planWeaponRoll(higher, combat, armorWeaponById(TG)!, {...attack, kind: 'damage', attackId: result.record.id, hit: true});
assert.equal(damage.parts[0].bonus, 5, 'old hit keeps its +1 infusion when level rises');
const bindings = structuredClone(combat.classState.artificer.infusions.items);
combat.classState.artificer.arcaneArmor.restId = crypto.randomUUID();
chooseArmorModel(c, combat, {armorId: armor.id, model: 'infiltrator', launcher: 'chest', toolKey, restId: combat.classState.artificer.arcaneArmor.restId});
assert.deepEqual(combat.classState.artificer.infusions.items, bindings);
assert.equal(planWeaponRoll(c, combat, armorWeaponById(LL)!, {...attack, weaponId: LL}).attackBonus, 9);
const doffed = {...c, inventory: c.inventory.map(i => ({...i, is_equipped: 0}))};
assert.equal(infusionArmorBonus(doffed, combat), 0); assert.equal(armorWeaponInfusion(doffed, combat), undefined);
assert.equal(combat.classState.artificer.infusions.items.length, 2);
// Ordinary objects cannot borrow the two armor-only slots, even below total capacity.
combat = structuredClone(base);
for (const [kind, index] of [['enhanced-defense', 2], ['enhanced-weapon', 3], ['returning-weapon', 4]] as const) resolveInfusion(c, combat, choice(kind, index), crypto.randomUUID());
assert.equal(combat.classState.artificer.infusions.items.length, infusionBaseCapacity(c));
const next = choice('mind-sharpener', 5), oldest = combat.classState.artificer.infusions.items[0].id;
assert.deepEqual(next.endedIds, [oldest]);
assert.throws(() => planInfusion(c, combat, {...next, endedIds: []}), /Review/);
resolveInfusion(c, combat, choice('mind-sharpener', 0, 'chest'), crypto.randomUUID());
assert.equal(combat.classState.artificer.infusions.items.length, 4); assert.equal(wornMindSharpeners(c, combat).length, 1);
assert.equal(combat.classState.artificer.infusions.items[0].id, oldest, 'armor item leaves ordinary slots intact');
console.log('PASS Armor Infusions rules: real level/subclass gates, component compatibility and occupancy, armor-only capacity, AC/mind-sharpener, weapon bonus snapshot, model transfer and doff retention');
db.close(); rules.close();
