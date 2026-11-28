import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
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
const features = ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'artificer--spellcasting--lvl1'].map(feature_id => ({feature_id, name: feature_id}));
try {
  const response = await req('/characters', 'POST', {name: 'Arcane Armor API', race_id: 'human', class_id: 'artificer', level: 3, max_hp: 30, current_hp: 30,
    ability_scores_json: '{"str":8,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 3}], _features: features,
    _spells: ['fire-bolt', 'detect-magic', 'identify'].map(spell_id => ({spell_id, spellcasting_source: 'artificer', is_prepared: 1})),
    _inventory: [{equipment_id: 'plate-armor', quantity: 1, is_equipped: 1}, {equipment_id: 'smiths-tools', quantity: 1}, {equipment_id: 'leather-armor', quantity: 1}, {equipment_id: 'shield', quantity: 1}, {custom_name: '100 gp pearl and owl feather', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const plate = c.inventory[0].instance_id, smith = c.inventory[1].instance_id, leather = c.inventory[2].instance_id;
  const convert = (itemKey = plate) => ({ability: 'arcane-armor', itemKey, toolKey: smith, toolsHeld: true, wearingArmor: true});
  const cast = (itemKey = plate, extra = {}) => ({ability: 'cast-spell', spellId: 'fire-bolt', castingClass: 'artificer', artificerFocus: {itemKey, held: false, worn: true}, ...extra});
  assert.equal(c.derived.snapshot.speed, 20); assert.equal(c.derived.snapshot.armorClass, 18);
  await action(id, cast(), 400); await action(id, convert(leather), 400); await action(id, convert(c.inventory[3].instance_id), 400);
  await action(id, {...convert(), toolKey: plate}, 400); await action(id, {...convert(), toolsHeld: false}, 400);
  const created = await action(id, convert()); c = created.record; const identity = armor(c).current!.id;
  assert.equal(c.derived.snapshot.speed, 30); assert.equal(c.derived.snapshot.armorClass, 18); assert.equal(c.inventory[1].quantity, 1);
  assert.equal((await command(id, created.body)).revision, c.revision); await command(id, {...created.body, requestId: randomUUID()}, 409); await action(id, convert(), 400);
  const casted = await action(id, cast()); c = casted.record;
  const receipt = state(c).classState.spellCasts[0]; assert.equal(receipt.artificerFocus!.kind, 'arcane-armor'); assert.equal(receipt.artificerFocus!.held, false); assert.equal(receipt.artificerFocus!.armorId, identity);
  assert.equal(receipt.sorceryPoints, 0); assert.equal(receipt.pool, null); assert.equal(receipt.effective.components, '["V","S","M"]');
  await action(id, cast(plate, {artificerFocus: {itemKey: plate, held: true}}), 400);
  c = (await action(id, {ability: 'arcane-armor-helmet', armorId: identity, deployed: false})).record;
  assert.equal(armor(c).current!.helmet, false); assert.equal(state(c).classState.attacks.bonusUsed, true);
  await action(id, {ability: 'arcane-armor-helmet', armorId: identity, deployed: true}, 400);
  await action(id, {ability: 'next-turn'}); await action(id, {ability: 'start-own-turn'});
  c = (await action(id, {ability: 'arcane-armor-helmet', armorId: identity, deployed: true})).record;
  c = (await action(id, {ability: 'wear-arcane-armor', armorId: identity, wear: false, voluntarily: true})).record;
  assert.equal(armor(c).current!.id, identity); assert.equal(c.inventory[0].is_equipped, 0); assert.equal(c.derived.snapshot.armorClass, 12);
  await action(id, cast(), 400);
  c = (await action(id, {ability: 'wear-arcane-armor', armorId: identity, wear: true, voluntarily: true})).record;
  assert.equal(c.derived.snapshot.armorClass, 18); assert.equal(c.derived.snapshot.speed, 30);
  // Arcane Armor is also a bound ritual focus; doffing interrupts, donning does not revive it.
  c = (await action(id, {ability: 'start-artificer-ritual', spellId: 'detect-magic', focus: {itemKey: plate, held: false, worn: true}, componentsReady: true})).record;
  const ritualId = state(c).classState.artificer.rituals[0].id;
  await action(id, {ability: 'wear-arcane-armor', armorId: identity, wear: false, voluntarily: true}, 400);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: false});
  assert.equal(state(c).classState.artificer.rituals[0].status, 'interrupted'); assert.equal(armor(c).current!.id, identity);
  c = (await action(id, {ability: 'wear-arcane-armor', armorId: identity, wear: true, voluntarily: true})).record;
  await action(id, {ability: 'finish-artificer-ritual', ritualId, maintainedCasting: true}, 400);
  for (const type of ['shortRest', 'longRest']) {c = await command(id, {type}); assert.equal(armor(c).current!.id, identity);}
  // Subclass/level loss suspends worn benefits, and old spell receipts stay bound to the original armor.
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 2}, {class_id: 'wizard', level: 1}]});
  assert.equal(c.derived.snapshot.speed, 20); await action(id, cast(), 400);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 3}]}); assert.equal(c.derived.snapshot.speed, 30);
  const forged = state(c); forged.classState.artificer.arcaneArmor.current!.helmet = false;
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.equal(armor(c).current!.helmet, true);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory.find((i: {instance_id: string}) => i.instance_id === leather).id, isEquipped: true});
  assert.equal(armor(c).current, null); assert.equal(armor(c).history[0].reason, 'another-suit-donned');
  c = (await action(id, convert(leather))).record; assert.equal(armor(c).current!.equipmentId, 'leather-armor');
  c = await patch(id, {life_status: 'dead', current_hp: 0}); assert.equal(armor(c).current, null); assert.equal(armor(c).history[0].reason, 'death');
  c = await patch(id, {life_status: 'alive', current_hp: 30}); await action(id, cast(leather), 400);
  assert.equal(state(c).classState.spellCasts.find(s => s.id === receipt.id)!.artificerFocus!.armorId, identity);
  const exported = await req(`/characters/${id}/export`); assert.equal(exported.status, 200);
  const imported = await req('/characters/import', 'POST', await exported.json()); assert.equal(imported.status, 201, await imported.clone().text()); const copy = await imported.json(); ids.push(copy.id); assert.deepEqual(armor(copy), armor(c));
  console.log('PASS Arcane Armor API: worn suit/smith tools, light/heavy armor, AC/speed, worn spell/ritual focus, helmet bonus action, don/doff continuity, another suit/death expiry, level gates, rollback/replay, rest and import');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
