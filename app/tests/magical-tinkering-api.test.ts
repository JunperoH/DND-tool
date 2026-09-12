import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { MAGICAL_TINKERING } from '../shared/tinkering-state.js';
import { classCombatAbilityFor } from '../shared/class-combat.js';
import { tinkeringCapacity } from '../shared/magical-tinkering.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const objects = (c: {combat_state_json: string}) => state(c).classState.artificer.tinkering.objects;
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
const features = [MAGICAL_TINKERING, 'artificer--infuse-item--lvl2', 'tcoe2020--artificer-infusion-enhanced-weapon'].map(feature_id => ({feature_id, name: feature_id}));
async function create() {
  const response = await req('/characters', 'POST', {name: 'Magical Tinkering API', race_id: 'human', class_id: 'artificer', level: 3, max_hp: 30, current_hp: 30,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":14,"wis":13,"cha":13}', _classes: [{class_id: 'artificer', level: 2}, {class_id: 'warlock', level: 1}], _features: features,
    _inventory: [{equipment_id: 'dagger', quantity: 3}, {equipment_id: 'thieves-tools', quantity: 1}, {equipment_id: 'smiths-tools', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); const c = await response.json(); ids.push(c.id); return c;
}
try {
  let c = await create(); const id = c.id, tool = c.inventory[1].instance_id, dagger = c.inventory[0].instance_id;
  const choice = (name: string, property: unknown = {kind: 'light'}, endedIds: string[] = []) => ({ability: 'magical-tinkering', target: {kind: 'external', name, distinctObject: true},
    tools: {kind: 'inventory', itemKey: tool}, property, toolsInHand: true, touched: true, tiny: true, nonmagical: true, endedIds});
  assert.equal(classCombatAbilityFor(c, MAGICAL_TINKERING), 'magical-tinkering'); assert.equal(tinkeringCapacity(c), 2);
  await action(id, {...choice('Invalid'), tiny: false}, 400);
  await action(id, {...choice('Invalid'), toolsInHand: false}, 400);
  await action(id, {...choice('Invalid'), tools: {kind: 'inventory', itemKey: dagger}}, 400);
  await action(id, choice('Invalid', {kind: 'message', content: 'Too long', seconds: 7, spoken: true}), 400);
  await action(id, choice('Invalid', {kind: 'visual', content: 'Long inscription', textWords: 26, wordCountConfirmed: true}), 400);
  const resources = c.feature_resources_json, slots = JSON.parse(c.spell_slots_used_json || '[]').reduce((a: number, b: number) => a + b, 0);
  const first = await action(id, {...choice('unused'), target: {kind: 'inventory', itemKey: dagger}}); c = first.record;
  const light = objects(c)[0]; assert.equal(light.property.kind, 'light'); assert.notEqual(light.itemKey, dagger);
  assert.equal(c.inventory.find((i: {instance_id: string}) => i.instance_id === dagger).quantity, 2);
  const physical = c.inventory.find((i: {instance_id: string}) => i.instance_id === light.itemKey); assert.equal(physical.quantity, 1);
  assert.equal(c.feature_resources_json, resources); assert.equal(JSON.parse(c.spell_slots_used_json).reduce((a: number, b: number) => a + b, 0), slots); assert.equal(c.pact_slots_used ?? 0, 0);
  assert.match(state(c).classState.events[0].summaryEn!, /Bright light 5 ft/);
  assert.equal((await command(id, first.body)).revision, c.revision);
  await command(id, {...first.body, requestId: randomUUID()}, 409);
  const physicalCopyResponse = await req(`/characters/${id}/copy`, 'POST'); assert.equal(physicalCopyResponse.status, 201);
  const physicalCopy = await physicalCopyResponse.json(); ids.push(physicalCopy.id);
  const copiedRecord = await read(physicalCopy.id); assert.deepEqual(objects(copiedRecord), objects(c));
  const copiedItem = copiedRecord.inventory.find((i: {instance_id: string}) => i.instance_id === light.itemKey); assert.equal(copiedItem.quantity, 1);
  const removedItem = await command(physicalCopy.id, {type: 'removeInventory', itemId: copiedItem.id}); assert.deepEqual(objects(removedItem), objects(c));
  const stunned = (await action(id, {ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned']})).record;
  await action(id, choice('Cannot act'), 400);
  await action(id, {ability: 'end-tinkering', objectId: light.id, touched: true}, 400);
  await action(id, {ability: 'end-self-effect', effectId: state(stunned).selfEffects[0].id});
  await action(id, {...choice('unused'), target: {kind: 'inventory', itemKey: light.itemKey}}, 400);
  await command(id, {type: 'updateInventory', itemId: physical.id, quantity: 2}, 400);
  const rested = await command(id, {type: 'longRest'});
  await action(id, {ability: 'infuse-item', kind: 'enhanced-weapon', restId: state(rested).classState.artificer.infusions.restId, itemKey: light.itemKey, nonmagical: true, touched: true}, 400);
  const message = {kind: 'message', content: 'Look behind the door', seconds: 6, spoken: true};
  c = (await action(id, choice('Blue pebble', message))).record;
  const messageId = objects(c)[1].id; assert.equal(objects(c).length, 2);
  await action(id, choice('Blue pebble', message, [light.id]), 400);
  await action(id, choice('New pebble'), 400);
  const tap = await action(id, {ability: 'tap-tinkering', objectId: messageId, actor: 'Companion', tapped: true});
  assert.match(state(tap.record).classState.events[0].summaryEn!, /Companion tapped Blue pebble/);
  assert.equal((await command(id, tap.body)).revision, tap.record.revision);
  c = (await action(id, choice('Fragrant seed', {kind: 'sensory', phenomenon: 'odor', content: 'Pine', nonverbal: true}, [light.id]))).record;
  assert.deepEqual(objects(c).map(o => o.name), ['Blue pebble', 'Fragrant seed']);
  await action(id, {ability: 'end-tinkering', objectId: light.id, touched: true}, 400);
  await action(id, {ability: 'tap-tinkering', objectId: objects(c)[1].id, actor: 'Companion', tapped: true}, 400);
  const scent = objects(c)[1].id;
  c = (await action(id, {ability: 'end-tinkering', objectId: scent, touched: true})).record;
  const visual = {kind: 'visual', content: 'A star and a warning', textWords: 25, wordCountConfirmed: true};
  c = (await action(id, {...choice('Signet', visual), tools: {kind: 'external', toolType: 'artisan', name: 'Borrowed jewelers tools'}})).record;
  assert.equal(objects(c).length, 2);
  for (const type of ['shortRest', 'longRest']) {const r = await command(id, {type}); assert.deepEqual(objects(r), objects(c));}
  c = await patch(id, {ability_scores_json: '{"str":13,"dex":14,"con":14,"int":8,"wis":13,"cha":13}'});
  assert.equal(tinkeringCapacity(c), 1); assert.equal(objects(c).length, 2);
  await action(id, choice('Too small', {kind: 'light'}, [messageId]), 400);
  const kept = objects(c);
  const copies = [await req(`/characters/${id}/copy`, 'POST'), await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json())];
  for (const response of copies) {assert.equal(response.status, 201, await response.clone().text()); const cloned = await response.json(); ids.push(cloned.id); assert.deepEqual(objects(await read(cloned.id)), kept);}
  const forged = state(c); forged.classState.artificer.tinkering.objects = [];
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.deepEqual(objects(c), kept);
  // An indefinite object survives loss of the class and its creator; another creature can still tap it.
  c = await patch(id, {class_id: 'warlock', level: 3, _classes: [{class_id: 'warlock', level: 3}], _features: []});
  assert.deepEqual(objects(c), kept); assert.equal(classCombatAbilityFor(c, MAGICAL_TINKERING), undefined);
  await action(id, choice('No class', {kind: 'light'}, kept.map(o => o.id)), 400);
  await action(id, {ability: 'end-tinkering', objectId: messageId, touched: true}, 400);
  c = await command(id, {type: 'takeDamage', amount: 1000}); assert.equal(c.life_status, 'dead'); assert.deepEqual(objects(c), kept);
  await action(id, {ability: 'tap-tinkering', objectId: messageId, actor: 'Surviving ally', tapped: true});
  await command(id, {type: 'revive', hitPoints: 1});
  c = await patch(id, {class_id: 'artificer', level: 2, _classes: [{class_id: 'artificer', level: 1}, {class_id: 'warlock', level: 1}], _features: [{feature_id: MAGICAL_TINKERING, name: 'Magical Tinkering'}]});
  assert.deepEqual(objects(c), kept);
  c = (await action(id, {...choice('Whistling button', {kind: 'sensory', phenomenon: 'sound', content: 'Wind', nonverbal: true}, kept.map(o => o.id)), tools: {kind: 'inventory', itemKey: c.inventory.find((i: {equipment_id: string}) => i.equipment_id === 'smiths-tools').instance_id}})).record;
  assert.equal(objects(c).length, 1); assert.equal(objects(c)[0].property.kind, 'sensory');
  const end = await action(id, {ability: 'end-tinkering', objectId: objects(c)[0].id, touched: true});
  assert.equal(objects(end.record).length, 0); assert.equal((await command(id, end.body)).revision, end.record.revision);
  // Reverse incompatibility: an already infused item is not a nonmagical Tinkering target.
  const other = await create(), restedOther = await command(other.id, {type: 'longRest'});
  const infused = (await action(other.id, {ability: 'infuse-item', kind: 'enhanced-weapon', restId: state(restedOther).classState.artificer.infusions.restId, itemKey: other.inventory[0].instance_id, nonmagical: true, touched: true})).record;
  await action(other.id, {...choice('unused'), target: {kind: 'inventory', itemKey: state(infused).classState.artificer.infusions.items[0].itemKey}, tools: {kind: 'inventory', itemKey: other.inventory[1].instance_id}}, 400);
  console.log('PASS Magical Tinkering API: four properties, physical stack identity, tools and confirmations, resource-free capacity/oldest replacement, both infusion conflicts, rollback/replay, ability edits, level 1/multiclass/class loss, death, rests, copy/import, protected state and history');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
