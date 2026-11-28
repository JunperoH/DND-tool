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
try {
  const name = 'Defensive Field API';
  const response = await req('/characters', 'POST', {name, race_id: 'human', class_id: 'artificer', level: 8, max_hp: 50, current_hp: 50,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":16}',
    _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 5}, {class_id: 'bard', subclass_id: 'glamour', level: 3}],
    _features: ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'glamour--mantle-of-inspiration--lvl3', 'bardic-inspiration-d6'].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{equipment_id: 'plate-armor', quantity: 1, is_equipped: 1}, {equipment_id: 'smiths-tools', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const plate = c.inventory[0].instance_id, smith = c.inventory[1].instance_id;
  c = (await action(id, {ability: 'arcane-armor', itemKey: plate, toolKey: smith, toolsHeld: true, wearingArmor: true})).record;
  const identity = armor(c).current!.id;
  c = (await action(id, {ability: 'armor-model', armorId: identity, model: 'guardian', toolKey: smith, toolsHeld: true})).record;
  const field = {ability: 'defensive-field', armorId: identity, replaceTemporaryHp: true};
  const next = async () => {await action(id, {ability: 'next-turn'}); return (await action(id, {ability: 'start-own-turn'})).record;};
  const wear = (value: boolean) => action(id, {ability: 'wear-arcane-armor', armorId: identity, wear: value, voluntarily: true});
  const mantle = {ability: 'mantle-of-inspiration', targets: [{name, self: true, accept: true}], visibleWithin60: true};
  await action(id, {...field, armorId: randomUUID()}, 400); await action(id, {...field, replaceTemporaryHp: false}, 400);
  await command(id, {type: 'gainTempHp', amount: 20});
  const first = await action(id, field); c = first.record; const firstId = state(c).tempHpSource!.id;
  assert.equal(c.temp_hp, 5, 'use actual artificer level, not total level 8'); assert.equal(armor(c).fieldUsed, 1); assert.equal(armor(c).fields[0].previousHp, 20);
  assert.equal(armor(c).fields[0].proficiency, 3); assert.equal(state(c).tempHpSource!.armorId, identity);
  assert.equal((await command(id, first.body)).revision, c.revision); await command(id, {...first.body, requestId: randomUUID()}, 409);
  await action(id, field, 400); await action(id, {ability: 'arcane-armor-helmet', armorId: identity, deployed: false}, 400); await action(id, mantle, 400);
  // Absorption retains the source; an unchanged full-sheet HP value also retains it.
  c = await command(id, {type: 'takeDamage', amount: 2}); assert.equal(c.temp_hp, 3); assert.equal(c.current_hp, 50); assert.equal(armor(c).fields[0].remaining, 3);
  c = await patch(id, {temp_hp: 3, notes: 'same amount, ordinary sheet save'}); assert.equal(state(c).tempHpSource!.id, firstId);
  c = (await wear(false)).record; assert.equal(c.temp_hp, 0); assert.equal(state(c).tempHpSource, undefined); assert.equal(armor(c).fields[0].status, 'doffed');
  c = (await wear(true)).record; assert.equal(c.temp_hp, 0); assert.equal(armor(c).fieldUsed, 1);
  await next(); c = (await action(id, field)).record; assert.equal(armor(c).fieldUsed, 2);
  // Another class can grant an equal amount, after respecting the shared bonus action.
  await next(); c = (await action(id, mantle)).record; assert.equal(c.temp_hp, 5); assert.equal(state(c).tempHpSource, undefined); assert.equal(armor(c).fields[0].status, 'replaced');
  await action(id, field, 400);
  c = (await wear(false)).record; assert.equal(c.temp_hp, 5, 'Mantle HP survives doffing the old field suit'); await wear(true);
  await next(); c = (await action(id, field)).record; assert.equal(armor(c).fieldUsed, 3);
  await next(); await action(id, field, 400);
  c = await command(id, {type: 'shortRest'}); assert.equal(c.temp_hp, 5); assert.equal(armor(c).fieldUsed, 3); await action(id, field, 400);
  // Shrinking/removing/restoring sources never refunds actual spending or resizes old HP.
  c = await patch(id, {custom_proficiency_bonus: 2}); assert.equal(armor(c).fieldUsed, 3); assert.equal(c.temp_hp, 5);
  c = await patch(id, {_classes: [{class_id: 'bard', subclass_id: 'glamour', level: 3}]}); assert.equal(armor(c).fieldUsed, 3); assert.equal(c.temp_hp, 5); await action(id, field, 400);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 5}, {class_id: 'bard', subclass_id: 'glamour', level: 3}], custom_proficiency_bonus: null});
  assert.equal(armor(c).fieldUsed, 3); await action(id, field, 400);
  c = await command(id, {type: 'longRest'}); assert.equal(c.temp_hp, 0); assert.equal(armor(c).fieldUsed, 0); assert.equal(armor(c).fields[0].status, 'long-rest');
  c = (await action(id, field)).record; const activeId = state(c).tempHpSource!.id;
  // Export/import includes the source and its receipts, then ordinary inventory removal clears only that source.
  const exported = await req(`/characters/${id}/export`); assert.equal(exported.status, 200);
  const imported = await req('/characters/import', 'POST', await exported.json()); assert.equal(imported.status, 201, await imported.clone().text()); let copy = await imported.json(); ids.push(copy.id);
  assert.equal(state(copy).tempHpSource!.id, activeId); assert.deepEqual(armor(copy), armor(c));
  copy = await command(copy.id, {type: 'updateInventory', itemId: copy.inventory[0].id, isEquipped: false}); assert.equal(copy.temp_hp, 0); assert.equal(armor(copy).fields[0].status, 'doffed');
  // A forged combat edit cannot delete provenance or refund uses.
  const forged = state(c); forged.classState.usedThisTurn = []; forged.classState.attacks.bonusUsed = false; delete forged.tempHpSource; forged.classState.artificer.arcaneArmor.fieldUsed = 0; forged.classState.artificer.arcaneArmor.fields = [];
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.equal(state(c).tempHpSource!.id, activeId); assert.equal(armor(c).fieldUsed, 1);
  await action(id, field, 400);
  c = await patch(id, {temp_hp: 7}); assert.equal(state(c).tempHpSource, undefined); assert.equal(armor(c).fields[0].status, 'manual-edit');
  c = (await wear(false)).record; assert.equal(c.temp_hp, 7); await wear(true);
  await next(); c = (await action(id, field)).record;
  c = await command(id, {type: 'gainTempHp', amount: 5, replace: true}); assert.equal(state(c).tempHpSource, undefined);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: false}); assert.equal(c.temp_hp, 5);
  await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: true});
  await command(id, {type: 'longRest'}); await action(id, field);
  c = await patch(id, {life_status: 'dead', current_hp: 0}); assert.equal(c.temp_hp, 0); assert.equal(armor(c).current, null); assert.equal(armor(c).fields[0].status, 'armor-ended');
  c = await patch(id, {life_status: 'alive', current_hp: 50}); assert.equal(c.temp_hp, 0); assert.equal(armor(c).fieldUsed, 1);
  console.log('PASS Defensive Field API: class-level HP/PB uses, bonus conflicts both directions, absorption, doff/re-equip, equal Mantle/manual replacement, exhaustion/rest, source removal/restoration, rollback/replay, edit protection, export/import and death');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
