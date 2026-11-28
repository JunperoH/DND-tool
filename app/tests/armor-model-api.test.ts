import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { THUNDER_GAUNTLETS as TG, LIGHTNING_LAUNCHER as LL, LIGHTNING_EXTRA } from '../shared/armor-model.js';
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
  const response = await req('/characters', 'POST', {name: 'Armor Model API', race_id: 'human', class_id: 'artificer', level: 8, max_hp: 50, current_hp: 50,
    ability_scores_json: '{"str":8,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 5}, {class_id: 'wizard', level: 3}],
    _features: ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--extra-attack--lvl5'].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{equipment_id: 'plate-armor', quantity: 1, is_equipped: 1}, {equipment_id: 'smiths-tools', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const plate = c.inventory[0].instance_id, smith = c.inventory[1].instance_id;
  c = (await action(id, {ability: 'arcane-armor', itemKey: plate, toolKey: smith, toolsHeld: true, wearingArmor: true})).record;
  const identity = armor(c).current!.id;
  const model = (value: string, extra = {}) => ({ability: 'armor-model', armorId: identity, model: value, toolKey: smith, toolsHeld: true, ...extra});
  await action(id, model('guardian', {toolsHeld: false}), 400); await action(id, model('guardian', {toolKey: plate}), 400);
  const chosen = await action(id, model('guardian')); c = chosen.record;
  assert.equal(armor(c).current!.model, 'guardian'); assert.equal(c.derived.snapshot.speed, 30);
  assert.equal((await command(id, chosen.body)).revision, c.revision); await command(id, {...chosen.body, requestId: randomUUID()}, 409);
  await action(id, model('infiltrator'), 400);
  const roll = (weaponId: string, kind: string, extra = {}) => ({ability: 'weapon-roll', weaponId, kind, options: {}, context: {attackTarget: {target: 'Ogre', creature: true}}, armorWeapon: {handFree: true}, ...extra});
  await action(id, roll(TG, 'attack', {armorWeapon: {}}), 400); await action(id, roll(TG, 'damage'), 400);
  c = (await action(id, {ability: 'start-attack-action', actionAvailable: true})).record;
  const sequenceId = state(c).classState.attacks.action!.id; assert.equal(state(c).classState.attacks.action!.strikes.length, 2);
  const strike = (kind: string, extra = {}) => ({...roll(TG, kind), ability: 'sequence-strike', source: 'action', sequenceId, index: 0, ...extra});
  c = (await action(id, strike('attack', {manual: [17]}))).record;
  assert.equal(state(c).history[0].markAttack!.armorWeapon!.modifier, 4);
  await action(id, strike('damage', {hit: true, options: {ability: 'str'}}), 400);
  const damage = await action(id, strike('damage', {hit: true, manual: [9]})); c = damage.record;
  assert.equal(state(c).history[0].rows[0].damageType, 'thunder'); assert.equal(state(c).history[0].total, 9);
  const effectId = armor(c).thunder[0].id; assert.equal(armor(c).thunder[0].target, 'Ogre');
  assert.equal((await command(id, damage.body)).revision, c.revision); await action(id, strike('damage', {hit: true, manual: [9]}), 400);
  c = (await action(id, {ability: 'armor-thunder-applied', effectId, appliedInScene: true})).record; assert.ok(armor(c).thunder[0].applied);
  c = (await action(id, {ability: 'next-turn'})).record; assert.ok(armor(c).thunder[0].active);
  c = (await action(id, {ability: 'start-own-turn'})).record; assert.equal(armor(c).thunder[0].active, false);
  c = await command(id, {type: 'shortRest'}); const restId = armor(c).restId!;
  await action(id, model('infiltrator', {restId: randomUUID()}), 400);
  c = (await action(id, model('infiltrator', {restId}))).record; assert.equal(armor(c).current!.model, 'infiltrator'); assert.equal(armor(c).restId, null);
  assert.equal(c.derived.snapshot.speed, 35); assert.equal(c.derived.defaults.speed, 35);
  c = (await action(id, {ability: 'roll-ability-check', attribute: 'dex', skill: 'stealth', rolls: [10]})).record;
  assert.equal(state(c).classState.abilityChecks.at(-1)!.mode, 'normal');
  const extra = {hit: true, armorWeapon: {extraLightning: true}, manual: [7, 4]};
  await action(id, roll(TG, 'attack'), 400); await action(id, roll(LL, 'damage', {...extra, manual: [7, 9]}), 400);
  c = (await action(id, roll(LL, 'damage', extra))).record;
  assert.equal(state(c).history[0].total, 11); assert.equal(state(c).history[0].rows[1].damageType, 'lightning'); assert.ok(state(c).classState.usedThisTurn.includes(LIGHTNING_EXTRA));
  await action(id, roll(LL, 'damage', extra), 400);
  await action(id, {ability: 'next-turn'}); await action(id, roll(LL, 'damage', extra), 400);
  await action(id, {ability: 'start-own-turn'}); c = (await action(id, roll(LL, 'damage', {...extra, options: {critical: true}, manual: [12, 8]}))).record;
  assert.equal(state(c).history[0].critical, true); assert.equal(state(c).history[0].total, 20);
  // Closed rest windows cannot be reused after combat; stale hits cannot acquire a new turn's riders.
  c = await command(id, {type: 'longRest'}); const staleRest = armor(c).restId!;
  c = (await action(id, roll(LL, 'attack', {manual: [17]}))).record; const hitId = state(c).history[0].id;
  assert.equal(armor(c).restId, null); await action(id, model('guardian', {restId: staleRest}), 400);
  c = await command(id, {type: 'shortRest'}); await action(id, roll(LL, 'damage', {attackId: hitId, hit: true}), 400);
  const forged = state(c); forged.classState.artificer.arcaneArmor.current!.model = 'guardian'; forged.classState.artificer.arcaneArmor.thunder[0].active = true;
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.equal(armor(c).current!.model, 'infiltrator'); assert.equal(armor(c).thunder[0].active, false);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: false}); assert.equal(c.derived.snapshot.speed, 30);
  await action(id, roll(LL, 'attack'), 400);
  c = await command(id, {type: 'updateInventory', itemId: c.inventory[0].id, isEquipped: true}); assert.equal(c.derived.snapshot.speed, 35);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 2}, {class_id: 'wizard', level: 6}]}); assert.equal(c.derived.snapshot.speed, 20); await action(id, roll(LL, 'attack'), 400);
  c = await patch(id, {_classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 5}, {class_id: 'wizard', level: 3}]}); assert.equal(c.derived.snapshot.speed, 35);
  c = await patch(id, {custom_overrides_json: '{"speed":50}'}); assert.equal(c.derived.snapshot.speed, 50); assert.equal(c.derived.defaults.speed, 35);
  assert.equal(armor(await read(id)).current!.id, identity);
  console.log('PASS Armor Model API: actual multiclass/level gates, choice/rest windows, sequence INT damage, thunder effect/expiry, launcher once-per-own-turn/critical/manual, failed rollback/replay/stale revision, frozen state protection, reload/doff/override');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
