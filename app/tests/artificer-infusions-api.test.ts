import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { INFUSE_ITEM, infusionKinds, type InfusionKind } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision ? {'If-Match': String(revision)} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (r: {combat_state_json: string}) => readCombatState(r.combat_state_json).classState.artificer.infusions;
const featureRows = [INFUSE_ITEM, ...infusionKinds.filter(k => ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].includes(k)).map(infusionFeatureId)].map(feature_id => ({feature_id, name: feature_id}));
async function action(id: number, body: unknown, status = 200) {
  const before = await read(id), r = await req(`/characters/${id}/actions`, 'POST', body); assert.equal(r.status, status, await r.clone().text());
  if (status !== 200) {const after = await read(id); for (const key of ['revision', 'current_hp', 'combat_state_json']) assert.equal(after[key], before[key], key); assert.deepEqual(after.inventory, before.inventory);}
  return r.json();
}
async function command(id: number, selection: unknown, status = 200) {return action(id, {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: (await read(id)).revision, selection}, status);}
async function put(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body, (await read(id)).revision); assert.equal(r.status, 200, await r.clone().text()); return read(id);}
async function create(level = 2, features = featureRows) {
  const r = await req('/characters', 'POST', {name: 'Infusion acceptance', class_id: 'artificer', race_id: 'human', level, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":14,"dex":14,"con":14,"int":16,"wis":13,"cha":10}', _classes: [{class_id: 'artificer', level}], _features: features,
    _inventory: [{equipment_id: 'longsword', quantity: 2, is_equipped: 1}, {equipment_id: 'shield', quantity: 1, is_equipped: 1}, {equipment_id: 'handaxe', quantity: 1, is_equipped: 0}]});
  assert.equal(r.status, 201, await r.clone().text()); const id = (await r.json()).id as number; ids.push(id); return id;
}
async function selection(id: number, kind: InfusionKind, itemKey: string, endedIds: string[] = []) {return {ability: 'infuse-item', kind, itemKey, endedIds, restId: state(await read(id)).restId ?? randomUUID(), nonmagical: true, touched: true};}
try {
  const id = await create(); let r = await read(id);
  const sword = r.inventory.find((item: {equipment_id: string}) => item.equipment_id === 'longsword'), shield = r.inventory.find((item: {equipment_id: string}) => item.equipment_id === 'shield'), axe = r.inventory.find((item: {equipment_id: string}) => item.equipment_id === 'handaxe');
  const ac = r.derived.snapshot.armorClass;
  await command(id, await selection(id, 'enhanced-defense', shield.instance_id), 400);
  await action(id, {type: 'longRest'});
  const defend = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: (await read(id)).revision, selection: await selection(id, 'enhanced-defense', shield.instance_id)};
  r = await action(id, defend); assert.equal(r.derived.snapshot.armorClass, ac + 1); assert.equal(state(r).items.length, 1);
  assert.equal((await action(id, defend)).revision, r.revision);
  await action(id, {...defend, requestId: randomUUID()}, 409);
  const enhance = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: r.revision, selection: await selection(id, 'enhanced-weapon', sword.instance_id)};
  r = await action(id, enhance); const weaponBinding = state(r).items.find((i: {kind: string}) => i.kind === 'enhanced-weapon');
  assert.equal(r.inventory.length, 4); assert.equal(r.inventory.find((i: {instance_id: string}) => i.instance_id === sword.instance_id).quantity, 1);
  const infused = r.inventory.find((i: {instance_id: string}) => i.instance_id === weaponBinding.itemKey); assert.equal(infused.quantity, 1); assert.equal(infused.is_equipped, 1);
  assert.equal((await action(id, enhance)).inventory.length, 4);
  await action(id, {type: 'updateInventory', itemId: infused.id, quantity: 2}, 400);
  await command(id, await selection(id, 'enhanced-weapon', shield.instance_id), 400);
  await command(id, await selection(id, 'returning-weapon', axe.instance_id), 400);
  // Copy/export preserve physical identity, both active slots and the end-of-rest window.
  const copied = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201); const copy = (await copied.json()).id; ids.push(copy);
  const portable = await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json()); assert.equal(portable.status, 201, await portable.clone().text()); const other = (await portable.json()).id; ids.push(other);
  for (const target of [copy, other]) {const saved = await read(target); assert.equal(state(saved).items[1].itemKey, weaponBinding.itemKey); assert.ok(saved.inventory.some((i: {instance_id: string}) => i.instance_id === weaponBinding.itemKey));}
  await action(copy, {type: 'takeDamage', amount: 80});
  await command(copy, {ability: 'advance-infusion-time', seconds: 86400, elapsedInGame: true});
  await action(copy, {type: 'revive', hitPoints: 1}); await action(copy, {type: 'longRest'});
  await command(copy, await selection(copy, 'returning-weapon', axe.instance_id, [state(await read(copy)).items[0].id]));
  await command(copy, {ability: 'advance-infusion-time', seconds: 2 * 86400, elapsedInGame: true});
  assert.deepEqual(state(await read(copy)).items.map(i => i.kind), ['returning-weapon']);
  const oldest = state(r).items[0].id;
  r = await command(id, await selection(id, 'returning-weapon', axe.instance_id, [oldest])); assert.equal(state(r).items.length, 2); assert.equal(r.derived.snapshot.armorClass, ac);
  assert.deepEqual(state(r).items.map((i: {kind: string}) => i.kind), ['enhanced-weapon', 'returning-weapon']);
  await command(id, {ability: 'weapon-roll', weaponId: 'longsword', kind: 'attack', options: {}}, 400);
  const normal = await command(id, {ability: 'weapon-roll', weaponId: 'longsword', weaponItemKey: sword.instance_id, kind: 'attack', options: {}});
  const magical = await command(id, {ability: 'weapon-roll', weaponId: 'longsword', weaponItemKey: weaponBinding.itemKey, kind: 'attack', options: {}, manual: [12]});
  const ordinaryRoll = JSON.parse(normal.combat_state_json).history[0], magicRoll = JSON.parse(magical.combat_state_json).history[0];
  assert.equal(magicRoll.rows[0].bonus, ordinaryRoll.rows[0].bonus + 1); assert.equal(magicRoll.magicalAttack, true); assert.equal(magicRoll.markAttack.weaponInfusion.itemKey, weaponBinding.itemKey);
  await command(id, await selection(id, 'enhanced-defense', shield.instance_id), 400);
  const thrown = await command(id, {ability: 'weapon-roll', weaponId: 'handaxe', weaponItemKey: axe.instance_id, kind: 'attack', options: {delivery: 'ranged'}, manual: [12]});
  const returning = JSON.parse(thrown.combat_state_json).history[0]; assert.equal(returning.markAttack.weaponInfusion.returning, true); assert.match(returning.nameEn, /Weapon returned/);
  assert.equal(thrown.inventory.find((item: {instance_id: string}) => item.instance_id === axe.instance_id).quantity, 1);
  const upgraded = await put(id, {level: 10, _classes: [{class_id: 'artificer', level: 10}]}); assert.equal(state(upgraded).items.length, 2);
  const greater = await command(id, {ability: 'weapon-roll', weaponId: 'longsword', weaponItemKey: weaponBinding.itemKey, kind: 'attack', options: {}});
  assert.equal(JSON.parse(greater.combat_state_json).history[0].markAttack.weaponInfusion.bonus, 2);
  const paidDamage = await command(id, {ability: 'weapon-roll', weaponId: 'longsword', weaponItemKey: weaponBinding.itemKey, kind: 'damage', attackId: magicRoll.id, hit: true, options: {critical: true}});
  const damage = JSON.parse(paidDamage.combat_state_json).history[0];
  assert.equal(damage.markAttack.weaponInfusion.bonus, 1); assert.equal(damage.rows[0].bonus, 3); assert.equal(damage.rows[0].dice.length, 2); assert.equal(damage.weaponDamageOf, magicRoll.id);
  const forged = JSON.parse(greater.combat_state_json); forged.classState.artificer.infusions.items = [];
  assert.equal(state(await put(id, {combat_state_json: JSON.stringify(forged)})).items.length, 2);
  await put(id, {_features: featureRows.filter(f => f.feature_id !== infusionFeatureId('enhanced-weapon'))}); assert.equal(state(await read(id)).items.length, 1);
  await put(id, {_features: featureRows}); assert.equal(state(await read(id)).items.length, 1);
  const short = await action(id, {type: 'shortRest'}); assert.equal(state(short).items.length, 1); assert.equal(state(short).restId, null);
  const dead = await action(id, {type: 'takeDamage', amount: 80}); assert.equal(dead.life_status, 'dead'); assert.equal(state(dead).deathSeconds, 3 * 86400);
  await command(id, {ability: 'advance-infusion-time', seconds: 3 * 86400 - 1, elapsedInGame: true}); assert.equal(state(await read(id)).items.length, 1);
  await command(id, {ability: 'advance-infusion-time', seconds: 1, elapsedInGame: true}); assert.equal(state(await read(id)).items.length, 0);
  const unlearned = await create(2, [{feature_id: INFUSE_ITEM, name: 'Infuse Item'}]); await action(unlearned, {type: 'longRest'});
  await command(unlearned, await selection(unlearned, 'enhanced-defense', (await read(unlearned)).inventory[1].instance_id), 400);
  const tooLow = await create(1, [{feature_id: INFUSE_ITEM, name: 'Infuse Item'}]); await action(tooLow, {type: 'longRest'}); await command(tooLow, await selection(tooLow, 'enhanced-defense', (await read(tooLow)).inventory[1].instance_id), 400);
  console.log('PASS infusion API: long-rest window, equipment AC, single-item stack split, duplicate replay/rollback, same-name weapon identity and magic bonus, oldest replacement, upgrade, copy/import, knowledge loss and protected state');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
