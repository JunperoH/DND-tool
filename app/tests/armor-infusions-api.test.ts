import { infusionReplacementIds } from '../shared/artificer-infusions.js';
import { type InfusionKind } from '../shared/infusion-state.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { THUNDER_GAUNTLETS as TG, LIGHTNING_LAUNCHER as LL } from '../shared/armor-model.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const armor = (c: {combat_state_json: string}) => state(c).classState.artificer.arcaneArmor;
const strip = (c: Awaited<ReturnType<typeof read>>) => {delete c.derived?.snapshot?.generatedAt; return c;};
async function command(id: number, body: unknown, expected = 200) {
  const before = strip(await read(id)), response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, expected, await response.clone().text());
  if (expected !== 200) assert.deepEqual(strip(await read(id)), before);
  return response.json();
}
async function action(id: number, selection: unknown, expected = 200) {
  const body = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: (await read(id)).revision, selection};
  return {record: await command(id, body, expected), body};
}
async function patch(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body); assert.equal(r.status, 200, await r.clone().text()); return r.json();}
try {
  const features = ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--armor-modifications--lvl9', 'artificer--infuse-item--lvl2', ...['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].map(k => 'tcoe2020--artificer-infusion-' + k)];
  const response = await req('/characters', 'POST', {name: 'Armor Infusions API', race_id: 'human', class_id: 'artificer', level: 10, max_hp: 50, current_hp: 50,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 9}, {class_id: 'wizard', level: 1}],
    _features: features.map(feature_id => ({feature_id, name: feature_id})),
    _inventory: ['plate-armor', 'smiths-tools', 'shield', 'longsword', 'handaxe', 'robes'].map((equipment_id, i) => ({equipment_id, quantity: 1, is_equipped: Number(i === 0)}))});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const plate = c.inventory[0].instance_id, smith = c.inventory[1].instance_id;
  const infusions = () => state(c).classState.artificer.infusions;
  c = (await action(id, {ability: 'arcane-armor', itemKey: plate, toolKey: smith, toolsHeld: true, wearingArmor: true})).record;
  const identity = armor(c).current!.id;
  c = (await action(id, {ability: 'armor-model', armorId: identity, model: 'guardian', toolKey: smith, toolsHeld: true})).record;
  c = await command(id, {type: 'longRest'});
  const choice = (kind: InfusionKind, index: number, component?: 'chest' | 'weapon' | 'boots') => {
    const target = {itemKey: c.inventory[index].instance_id, component};
    return {ability: 'infuse-item', kind, ...target, restId: infusions().restId, nonmagical: true, touched: true, endedIds: infusionReplacementIds(c, state(c), kind, target)};
  };
  await action(id, choice('enhanced-defense', 0, 'boots'), 400);
  const chest = await action(id, choice('enhanced-defense', 0, 'chest')); c = chest.record;
  assert.equal(c.derived.snapshot.armorClass, 19);
  c = (await action(id, choice('enhanced-weapon', 0, 'weapon'))).record;
  assert.equal(infusions().items.length, 2); const weaponBinding = infusions().items[1].id;
  await action(id, choice('mind-sharpener', 0, 'chest'), 400);
  await action(id, choice('returning-weapon', 0, 'weapon'), 400);
  const roll = (weaponId: string, kind: string, extra = {}) => ({ability: 'weapon-roll', weaponId, kind, options: {}, context: {attackTarget: {target: 'Ogre', creature: true}}, armorWeapon: {handFree: true}, ...extra});
  c = (await action(id, roll(TG, 'attack', {manual: [18]}))).record;
  const hit = state(c).history[0]; assert.equal(hit.rows[0].bonus, 9); assert.equal(hit.magicalAttack, true); assert.equal(hit.markAttack!.weaponInfusion!.infusionId, weaponBinding);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 10}, {class_id: 'wizard', level: 1}]});
  c = (await action(id, roll(TG, 'damage', {attackId: hit.id, hit: true, manual: [9]}))).record;
  assert.equal(state(c).history[0].rows[0].bonus, 5, 'hit retains level-9 infusion bonus');
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 9}, {class_id: 'wizard', level: 1}]});
  c = await command(id, {type: 'shortRest'}); const saved = infusions().items;
  c = (await action(id, {ability: 'armor-model', armorId: identity, model: 'infiltrator', toolKey: smith, toolsHeld: true, restId: armor(c).restId})).record;
  assert.deepEqual(infusions().items, saved);
  c = (await action(id, roll(LL, 'damage', {hit: true, manual: [8]}))).record;
  assert.equal(state(c).history[0].rows[0].bonus, 5); assert.equal(state(c).history[0].markAttack!.weaponInfusion!.infusionId, weaponBinding);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: false});
  assert.equal(c.derived.snapshot.armorClass, 12); assert.equal(infusions().items.length, 2);
  await action(id, roll(LL, 'attack'), 400);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: true}); assert.equal(c.derived.snapshot.armorClass, 19);
  c = await command(id, {type: 'longRest'}); const longWindow = infusions().restId;
  c = (await action(id, {ability: 'armor-model', armorId: identity, model: 'guardian', toolKey: smith, toolsHeld: true, restId: armor(c).restId})).record;
  assert.equal(infusions().restId, longWindow, 'rest model change preserves infusion opportunity');
  c = (await action(id, choice('returning-weapon', 4))).record;
  c = (await action(id, choice('mind-sharpener', 5))).record;
  assert.equal(infusions().items.length, 4, 'armor bonus permits more than three objects');
  const moving = await action(id, choice('enhanced-weapon', 3)); c = moving.record;
  assert.equal(infusions().items.length, 4); assert.equal((await command(id, moving.body)).revision, c.revision);
  await command(id, {...moving.body, requestId: randomUUID()}, 409);
  const returnId = infusions().items.find(i => i.kind === 'returning-weapon')!.id;
  const ordinary = choice('enhanced-defense', 2); assert.ok(ordinary.endedIds.includes(returnId));
  await action(id, {...ordinary, endedIds: []}, 400);
  c = (await action(id, ordinary)).record; assert.equal(infusions().items.length, 3);
  const forged = state(c); forged.classState.artificer.infusions.items[0].component = 'weapon';
  const beforeForge = infusions().items; c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.deepEqual(infusions().items, beforeForge);
  c = await command(id, {type: 'longRest'}); c = (await action(id, choice('enhanced-weapon', 0, 'weapon'))).record;
  const portable = await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json()); assert.equal(portable.status, 201, await portable.clone().text()); const copy = (await portable.json()).id; ids.push(copy);
  assert.deepEqual(state(await read(copy)).classState.artificer.infusions.items, infusions().items);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 8}, {class_id: 'wizard', level: 2}]});
  const preserved = infusions().items; c = await command(id, {type: 'longRest'}); await action(id, choice('mind-sharpener', 0, 'chest'), 400);
  await action(id, choice('mind-sharpener', 0), 400);
  assert.deepEqual(infusions().items, preserved);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 9}, {class_id: 'wizard', level: 1}]});
  assert.deepEqual(infusions().items, preserved);
  console.log('PASS Armor Infusions API: component occupancy, actual class levels/multiclass, restricted capacity and replacement, AC/weapon damage, model transfer, rest windows, rollback/replay, edit protection, import/reload and doff');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
