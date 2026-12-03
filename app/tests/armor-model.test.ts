import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState, readCombatState } from '../shared/combat.js';
import { createArcaneArmor } from '../shared/arcane-armor.js';
import { ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL } from '../shared/arcane-armor-state.js';
import { chooseArmorModel, availableArmorWeapons, armorWeaponById, THUNDER_GAUNTLETS as TG, LIGHTNING_LAUNCHER as LL, LIGHTNING_EXTRA } from '../shared/armor-model.js';
import { planWeaponRoll, type CombatWeapon } from '../shared/weapon-combat.js';
import { resolveClassCombat, classCombatCommandSchema, type ClassCombatSelection } from '../shared/class-combat.js';
import { abilityCheckMode } from '../shared/ability-checks.js';
import { buildRollActions } from '../shared/combat-rolls.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
let c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Armor Model rules', class_id: 'artificer', level: 5, max_hp: 40, current_hp: 40,
  ability_scores_json: '{"str":8,"dex":14,"con":14,"int":18,"wis":10,"cha":10}', proficiency_bonus: 3,
  _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 5}], _features: [ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL, 'armorer--extra-attack--lvl5'].map(feature_id => ({feature_id, name: feature_id})),
  _inventory: [{equipment_id: 'plate-armor', quantity: 1, is_equipped: 1}, {equipment_id: 'smiths-tools', quantity: 1}]}, rules), false)!;
for (const item of c.inventory) Object.assign(item, queryOne(rules, 'SELECT category,subcategory,name_zh,name_en,stealth_disadvantage FROM equipment WHERE id=?', [item.equipment_id]));
const key = c.inventory[0].instance_id!, toolKey = c.inventory[1].instance_id!;
let combat = emptyCombatState();
combat.turnMode = 'tracked';
let runtime: CharacterRuntimeState = {maxHp: 40, currentHp: 40, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0, hitDiceTotal: 5, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: {}};
const armor = createArcaneArmor(c, combat, key, toolKey, crypto.randomUUID());
const select = {armorId: armor.id, model: 'guardian' as const, launcher: 'chest' as const, toolKey};
for (const level of [0, 1, 2]) assert.throws(() => chooseArmorModel({...c, classes: [{...c.classes[0], level}]}, structuredClone(combat), select));
for (const level of [3, 5, 9, 15, 20]) {const q = {...c, classes: [{...c.classes[0], level}]}, state = structuredClone(combat); chooseArmorModel(q, state, select); assert.equal(availableArmorWeapons(q, state)[0].id, TG);}
for (const q of [{...c, classes: [{...c.classes[0], subclass_id: 'alchemist'}]}, {...c, features: c.features.map(f => ({...f, is_custom: 1}))}]) assert.throws(() => chooseArmorModel(q, structuredClone(combat), select));
chooseArmorModel(c, combat, select); c.combat_state_json = JSON.stringify(combat);
assert.equal(buildRollActions(c).find(a => a.sourceId === TG)!.attackBonus, 7);
const markedCombat = structuredClone(combat);
markedCombat.classState.favoredFoe = {id: crypto.randomUUID(), target: 'Marked target', remainingSeconds: 60, state: 'active', endedReason: null, firstDamageTurn: null};
assert.equal(buildRollActions({...c, combat_state_json: JSON.stringify(markedCombat)}).find(a => a.sourceId === TG)!.attackBonus, 7, 'source listing must not demand a target while a mark is active');

const roll = (weaponId: string, kind: 'attack' | 'damage', extra: Record<string, unknown> = {}) => ({ability: 'weapon-roll' as const, weaponId, kind, options: {}, context: {attackTarget: {target: 'Ogre', creature: true}}, armorWeapon: {handFree: true as const}, ...extra});
const plan = planWeaponRoll(c, combat, armorWeaponById(TG)!, roll(TG, 'attack'));
const dart = {id: 'dart', name_en: 'Dart', name_zh: '飞镖', category: 'weapon', subcategory: 'Simple Ranged', damage_dice: '1d4', damage_type_id: 'piercing', properties_json: '["finesse","thrown"]'} satisfies CombatWeapon;
const dartOwner = {...c, inventory: [...c.inventory, {...c.inventory[0], equipment_id: 'dart'}]};
assert.equal(planWeaponRoll(dartOwner, combat, dart, {...roll('dart', 'attack'), armorWeapon: undefined, options: {ability: 'str'}}).attackAbility, 'str');
assert.throws(() => planWeaponRoll(dartOwner, combat, dart, {...roll('dart', 'attack'), armorWeapon: undefined, options: {ability: 'int'}}), /support that ability/);
assert.equal(plan.attackAbility, 'int'); assert.equal(plan.attackBonus, 7); assert.equal(plan.parts[0].die, 8); assert.equal(plan.parts[0].bonus, 4);
assert.throws(() => planWeaponRoll(c, combat, armorWeaponById(TG)!, roll(TG, 'attack', {options: {ability: 'dex'}})), /support that ability/);
assert.throws(() => chooseArmorModel(c, combat, {...select, model: 'infiltrator'}), /short or long rest/);
function run(selection: ClassCombatSelection, die = () => 10) {
  const before = JSON.stringify({c, runtime});
  try {
    const result = resolveClassCombat(c, runtime, classCombatCommandSchema.parse({type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: c.revision, selection}), die);
    runtime = result.runtime; combat = result.combat; c = {...c, revision: c.revision + 1, combat_state_json: JSON.stringify(combat)};
    return result;
  } catch (e) {assert.equal(JSON.stringify({c, runtime}), before); throw e;}
}
assert.throws(() => run(roll(TG, 'attack', {armorWeapon: undefined})), /holds nothing/);
assert.throws(() => run(roll(TG, 'attack', {context: {}})), /actual armor weapon target/);
run({ability: 'start-attack-action', actionAvailable: true}); const sequenceId = combat.classState.attacks.action!.id;
assert.equal(combat.classState.attacks.action!.strikes.length, 2);
run({...roll(TG, 'attack'), ability: 'sequence-strike', source: 'action', sequenceId, index: 0}, () => 20);
assert.equal(combat.history[0].markAttack!.armorWeapon!.modifier, 4);
assert.throws(() => run({...roll(TG, 'damage'), ability: 'sequence-strike', source: 'action', sequenceId, index: 0, hit: true}), /recorded attack is a critical hit/);
run({...roll(TG, 'damage'), ability: 'sequence-strike', source: 'action', sequenceId, index: 0, hit: true, options: {critical: true}}, () => 3);
assert.equal(combat.history[0].total, 10); assert.deepEqual(combat.history[0].rows[0].dice, [3, 3]);
let effect = combat.classState.artificer.arcaneArmor.thunder[0]; assert.equal(effect.target, 'Ogre'); assert.ok(effect.active);
run({ability: 'armor-thunder-applied', effectId: effect.id, appliedInScene: true}); assert.ok(combat.classState.artificer.arcaneArmor.thunder[0].applied);
assert.throws(() => run({ability: 'armor-thunder-applied', effectId: effect.id, appliedInScene: true}));
run({ability: 'next-turn'}); assert.ok(combat.classState.artificer.arcaneArmor.thunder[0].active);
run({ability: 'start-own-turn'}); assert.equal(combat.classState.artificer.arcaneArmor.thunder[0].active, false);
combat.classState.artificer.arcaneArmor.restId = crypto.randomUUID();
chooseArmorModel(c, combat, {...select, model: 'infiltrator', restId: combat.classState.artificer.arcaneArmor.restId!}); c.combat_state_json = JSON.stringify(combat);
assert.equal(abilityCheckMode(c, combat, 'dex', 'normal', false, 'stealth'), 'normal', 'plate disadvantage cancels advantage');
const light = {...c, inventory: c.inventory.map(i => ({...i, stealth_disadvantage: 0}))};
assert.equal(abilityCheckMode(light, combat, 'dex', 'normal', false, 'stealth'), 'advantage');
assert.equal(abilityCheckMode(light, combat, 'wis', 'normal', false, 'stealth'), 'normal');
assert.throws(() => run(roll(TG, 'attack')), /matching Arcane Armor model/);
const extra = {armorWeapon: {extraLightning: true}, hit: true};
run(roll(LL, 'damage', extra), () => 2); assert.equal(combat.history[0].total, 8); assert.equal(combat.history[0].rows.length, 2); assert.ok(combat.classState.usedThisTurn.includes(LIGHTNING_EXTRA));
assert.throws(() => run(roll(LL, 'damage', extra)), /once per turn/);
run({ability: 'next-turn'}); assert.throws(() => run(roll(LL, 'damage', extra)), /own turn/);
run({ability: 'start-own-turn'});
assert.throws(() => run(roll(LL, 'damage', {...extra, manual: [6, 7]})), /dice range/);
assert.throws(() => run(roll(LL, 'damage', {...extra, context: {attackTarget: {target: 'Door', creature: false}}})), /creature hit/);
run(roll(LL, 'damage', {...extra, options: {critical: true}, manual: [10, 12]})); assert.equal(combat.history[0].total, 22);
// Old attack modifiers stay frozen through a score edit; a new roll uses the new modifier.
run(roll(LL, 'attack')); const hitId = combat.history[0].id;
c.ability_scores_json = '{"str":8,"dex":10,"int":10}';
run(roll(LL, 'damage', {attackId: hitId, hit: true}), () => 2); assert.equal(combat.history[0].total, 6);
run(roll(LL, 'attack')); assert.equal(combat.history[0].rows[0].bonus, 3);
effect = readCombatState(c.combat_state_json).classState.artificer.arcaneArmor.thunder[0]; assert.equal(effect.applied, true); assert.equal(effect.active, false);
console.log('PASS Armor Model rules: actual levels/subclass, INT weapon attacks and critical dice, two-attack sequence, frozen modifiers, thunder target receipt/expiry, launcher once-per-own-turn, manual range, stealth cancellation');
db.close(); rules.close();
