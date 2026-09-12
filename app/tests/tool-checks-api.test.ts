import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const latest = (c: {combat_state_json: string}) => state(c).classState.abilityChecks.at(-1)!;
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
const expertise = 'artificer--tool-expertise--lvl6';
const features = [expertise, 'artificer--flash-of-genius--lvl7', 'font-of-magic', 'tcoe2020--sorcerer-magical-guidance'].map(feature_id => ({feature_id, name: feature_id}));
try {
  const response = await req('/characters', 'POST', {name: 'Tool check API', race_id: 'human', class_id: 'artificer', level: 12, max_hp: 60, current_hp: 60,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":14}', tool_prof_json: '["smiths-tools"]',
    _classes: [{class_id: 'artificer', level: 7}, {class_id: 'sorcerer', level: 5}], _features: features,
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {equipment_id: 'smiths-tools', quantity: 1}, {equipment_id: 'lute', quantity: 1}, {equipment_id: 'dagger', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const tool = {itemKey: c.inventory[0].instance_id, usable: true};
  const check = (extra = {}) => ({ability: 'roll-ability-check', attribute: 'int', tool, context: 'Disarm the chest trap', dc: 30, rolls: [2], ...extra});
  await action(id, check({skill: 'investigation'}), 400);
  await action(id, check({tool: {...tool, usable: false}}), 400);
  await action(id, check({tool: {...tool, itemKey: c.inventory[3].instance_id}}), 400);
  const first = await action(id, check()); c = first.record; const original = latest(c);
  assert.equal(original.bonus, 12); assert.equal(original.original.total, 14); assert.equal(original.tool!.contribution, 8);
  assert.equal(original.outcome, 'failed'); assert.equal(state(c).history[0].tool!.equipmentId, 'thieves-tools');
  assert.equal((await command(id, first.body)).revision, c.revision); await command(id, {...first.body, requestId: randomUUID()}, 409);
  // Rebuilding after the check cannot change the saved tool modifier used by a reroll.
  c = await patch(id, {_classes: [{class_id: 'artificer', level: 5}, {class_id: 'sorcerer', level: 5}], level: 10, custom_ability_scores_json: '{"int":10}'});
  c = (await action(id, {ability: 'magical-guidance', checkId: original.id, resultId: original.original.id, dieIndex: 0, stillResolving: true, roll: 20})).record;
  assert.equal(latest(c).guidance!.total, 32); assert.deepEqual(latest(c).tool, original.tool); assert.equal(state(c).history[0].tool!.contribution, 8);
  c = (await action(id, check())).record; assert.equal(latest(c).bonus, 4); // total level 10 PB4, no expertise
  c = await patch(id, {_classes: [{class_id: 'artificer', level: 7}, {class_id: 'sorcerer', level: 5}], level: 12, custom_ability_scores_json: '{}'});
  c = (await action(id, check())).record; const forGenius = latest(c);
  c = (await action(id, {ability: 'flash-of-genius-after', source: {kind: 'check', checkId: forGenius.id, resultId: forGenius.original.id}, stillResolving: true})).record;
  assert.equal(latest(c).bonus, 16); assert.equal(latest(c).tool!.contribution, 8); assert.equal(state(c).classState.artificer.geniusUsed, 1);
  // Unknown DC keeps explicit adjudication and cannot be overwritten.
  c = (await action(id, check({dc: undefined, tool: {...tool, itemKey: c.inventory[2].instance_id}}))).record;
  assert.equal(latest(c).bonus, 4); assert.equal(latest(c).outcome, 'pending');
  const ruling = {ability: 'ability-check-outcome', checkId: latest(c).id, resultId: latest(c).original.id, outcome: 'passed', adjudicated: true};
  c = (await action(id, ruling)).record; await action(id, ruling, 400);
  const saved = state(c).classState.abilityChecks;
  const forged = state(c); forged.classState.abilityChecks[0].tool!.contribution = 999;
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.deepEqual(state(c).classState.abilityChecks, saved);
  for (const type of ['shortRest', 'longRest']) {c = await command(id, {type}); assert.deepEqual(state(c).classState.abilityChecks.map(x => x.tool), saved.map(x => x.tool));}
  const inventory = c.inventory;
  c = await patch(id, {_inventory: []}); await action(id, check(), 400); assert.deepEqual(state(c).classState.abilityChecks.map(x => x.tool), saved.map(x => x.tool));
  c = await patch(id, {_inventory: inventory, _features: features.map(f => f.feature_id === expertise ? {...f, is_custom: 1} : f)});
  c = (await action(id, check())).record; assert.equal(latest(c).bonus, 8);
  c = await patch(id, {_features: features, _classes: [{class_id: 'sorcerer', level: 12}], class_id: 'sorcerer', tool_prof_json: '[]'});
  c = (await action(id, check())).record; assert.equal(latest(c).bonus, 4); assert.equal(latest(c).tool!.proficient, false);
  const exported = await req(`/characters/${id}/export`); assert.equal(exported.status, 200);
  const imported = await req('/characters/import', 'POST', await exported.json()); assert.equal(imported.status, 201, await imported.clone().text()); const copy = await imported.json(); ids.push(copy.id);
  assert.deepEqual(state(copy).classState.abilityChecks, state(c).classState.abilityChecks);
  console.log('PASS tool checks API: actual INT/PB expertise, multiclass downgrade, fixed reroll snapshot, Genius resource/effect, adjudication, missing tools, forged-state rejection, replay/rollback, rest and import');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
