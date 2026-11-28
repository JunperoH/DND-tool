import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [], MIND = 'tcoe2020--artificer-infusion-mind-sharpener';
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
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
async function create(level = 2) {
  const response = await req('/characters', 'POST', {name: 'Mind Sharpener API', race_id: 'human', class_id: 'artificer', level: level + 1, max_hp: 500, current_hp: 500,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}', _classes: [{class_id: 'artificer', level}, {class_id: 'warlock', level: 1}],
    _features: [INFUSE_ITEM, MIND, ...(level >= 7 ? ['artificer--flash-of-genius--lvl7'] : [])].map(feature_id => ({feature_id, name: feature_id})),
    _spells: [{spell_id: 'hex', spellcasting_source: 'warlock'}], _inventory: [{equipment_id: 'robes', quantity: 1, is_equipped: 1}, {equipment_id: 'shield', quantity: 1, is_equipped: 0}]});
  assert.equal(response.status, 201, await response.clone().text()); const c = await response.json(); ids.push(c.id);
  const rested = await command(c.id, {type: 'longRest'}), restId = state(rested).classState.artificer.infusions.restId;
  await action(c.id, {ability: 'infuse-item', kind: 'mind-sharpener', restId, itemKey: rested.inventory[1].instance_id, touched: true, nonmagical: true}, 400);
  await action(c.id, {ability: 'infuse-item', kind: 'mind-sharpener', restId, itemKey: rested.inventory[0].instance_id, touched: true, nonmagical: true});
  await action(c.id, {ability: 'cast-spell', spellId: 'hex', castingClass: 'warlock', pool: 'pact', slotLevel: 1, targetMark: {target: 'Guard', eligibleCreature: true, hexAbility: 'wis'}});
  return c.id;
}
async function fail(id: number, amount = 24) {
  const hit = (await action(id, {ability: 'receive-damage', amount})).record, check = state(hit).classState.concentrationChecks.at(-1)!;
  const rolled = (await action(id, {ability: 'roll-concentration-save', checkId: check.id, rolls: [1]})).record;
  return state(rolled).classState.concentrationChecks.at(-1)!;
}
const item = (c: {combat_state_json: string}) => state(c).classState.artificer.infusions.items.find(row => row.kind === 'mind-sharpener')!;
try {
  const id = await create(); const start = await read(id), castId = state(start).concentrationCastId, infusionId = item(start).id;
  assert.equal(item(start).charges, 4);
  for (let i = 0; i < 4; i++) {
    if (i) {await action(id, {ability: 'next-turn'}); await action(id, {ability: 'start-own-turn'});}
    const check = await fail(id), before = await read(id), original = state(before).history[0];
    const selection = {ability: 'mind-sharpener', checkId: check.id, resultId: check.result!.id, infusionId, stillResolving: true};
    await action(id, {...selection, resultId: randomUUID()}, 400);
    const success = await action(id, selection), after = state(success.record);
    assert.equal(item(success.record).charges, 3 - i); assert.equal(after.classState.reactionUsed, true);
    assert.equal(after.classState.concentrationChecks.at(-1)!.status, 'passed'); assert.equal(after.classState.concentrationChecks.at(-1)!.result!.total, check.result!.total);
    assert.equal(after.concentrationCastId, castId); assert.equal(after.classState.targetMark!.state, 'active'); assert.equal(success.record.pact_slots_used, 1);
    assert.deepEqual(after.history[1], original); assert.equal(after.history[0].adjustmentOf, original.id);
    const replay = await command(id, success.body); assert.equal(replay.revision, success.record.revision); assert.equal(item(replay).charges, 3 - i);
    await action(id, selection, 400);
  }
  await action(id, {ability: 'next-turn'}); await action(id, {ability: 'start-own-turn'}); const exhausted = await fail(id);
  await action(id, {ability: 'mind-sharpener', checkId: exhausted.id, resultId: exhausted.result!.id, infusionId, stillResolving: true}, 400);
  await action(id, {ability: 'end-concentration-check', checkId: exhausted.id, endConcentration: true});
  assert.equal(item(await command(id, {type: 'shortRest'})).charges, 0);
  assert.equal(item(await command(id, {type: 'longRest'})).charges, 0);
  const dawn = {ability: 'infusion-dawn', expectedDawn: 1, nextDawn: true, rolls: [{infusionId, roll: 2}]};
  await action(id, {...dawn, rolls: [{infusionId, roll: 5}]}, 400);
  await action(id, {...dawn, rolls: [{infusionId: randomUUID(), roll: 2}]}, 400);
  const recovered = await action(id, dawn); assert.equal(item(recovered.record).charges, 2); assert.equal(state(recovered.record).classState.artificer.infusions.dawn, 2);
  assert.equal((await command(id, recovered.body)).revision, recovered.record.revision); await action(id, dawn, 400);
  const forged = state(recovered.record); forged.classState.artificer.infusions.items[0].charges = 4; forged.classState.artificer.infusions.dawn = 1;
  const edited = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.equal(item(edited).charges, 2); assert.equal(state(edited).classState.artificer.infusions.dawn, 2);
  for (const level of [10, 2, 10]) {const changed = await patch(id, {level: level + 1, _classes: [{class_id: 'artificer', level}, {class_id: 'warlock', level: 1}]}); assert.equal(item(changed).charges, 2);}
  const exported = await (await req(`/characters/${id}/export`)).json(), imported = await req('/characters/import', 'POST', exported);
  assert.equal(imported.status, 201, await imported.clone().text()); const copy = await imported.json(); ids.push(copy.id);
  assert.equal(item(copy).charges, 2); assert.equal(state(copy).classState.artificer.infusions.dawn, 2); assert.equal(state(copy).classState.concentrationChecks[0].result!.mindSharpener!.chargesRemaining, 3);
  const copied = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201, await copied.clone().text()); const duplicate = await copied.json(); ids.push(duplicate.id);
  assert.equal(item(duplicate).charges, 2); assert.equal(state(duplicate).classState.artificer.infusions.dawn, 2);
  assert.deepEqual(state(duplicate).classState.concentrationChecks, state(copy).classState.concentrationChecks);
  const lateId = await create(), c = await read(lateId);
  await patch(lateId, {_inventory: c.inventory.map((row: {is_equipped: number}) => ({...row, is_equipped: 0}))});
  const late = await fail(lateId); await patch(lateId, {_inventory: c.inventory});
  await action(lateId, {ability: 'mind-sharpener', checkId: late.id, resultId: late.result!.id, infusionId: item(c).id, stillResolving: true}, 400);
  assert.equal(item(await read(lateId)).charges, 4);
  const geniusId = await create(7), geniusCheck = await fail(geniusId, 80);
  const genius = (await action(geniusId, {ability: 'genius-concentration-save', checkId: geniusCheck.id, resultId: geniusCheck.result!.id, stillResolving: true})).record;
  await action(geniusId, {ability: 'mind-sharpener', checkId: geniusCheck.id, resultId: state(genius).classState.concentrationChecks.at(-1)!.result!.id, infusionId: item(genius).id, stillResolving: true}, 400);
  assert.equal(item(await read(geniusId)).charges, 4);
  const beforeForget = await read(id);
  const forgotten = await patch(id, {_features: beforeForget.features.filter((row: {feature_id: string}) => row.feature_id !== MIND)}); assert.equal(state(forgotten).classState.artificer.infusions.items.length, 0);
  const relearned = await patch(id, {_features: beforeForget.features}); assert.equal(state(relearned).classState.artificer.infusions.items.length, 0);
  console.log('PASS Mind Sharpener API: real infused robes, four reaction successes, unchanged failed dice and Hex, exhaustion, no rest refund, dawn dice/replay, forged edits, level changes, late equipment, Genius conflict, import and knowledge loss');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
