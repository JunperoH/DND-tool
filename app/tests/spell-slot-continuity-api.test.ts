import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision ? {'If-Match': String(revision)} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const used = (r: {spell_slots_used_json: string}) => JSON.parse(r.spell_slots_used_json) as number[];
const combat = (r: {combat_state_json: string}) => readCombatState(r.combat_state_json);
async function put(id: number, body: unknown) {const before = await read(id), r = await req(`/characters/${id}`, 'PUT', body, before.revision); assert.equal(r.status, 200, await r.clone().text()); return read(id);}
async function action(id: number, body: unknown, status = 200) {
  const before = await read(id), r = await req(`/characters/${id}/actions`, 'POST', body); assert.equal(r.status, status, await r.clone().text());
  if (status !== 200) {const after = await read(id); for (const key of ['revision', 'spell_slots_used_json', 'pact_slots_used', 'combat_state_json']) assert.equal(after[key], before[key]);}
  return r.json();
}
const build = (wizard: number, warlock: number) => ({class_id: 'wizard', level: wizard + warlock, _classes: [{class_id: 'wizard', level: wizard}, {class_id: 'warlock', level: warlock}], _features: [{feature_id: 'arcane-recovery', name: 'Arcane Recovery'}]});
try {
  const r = await req('/characters', 'POST', {name: 'Spell slot continuity', race_id: 'human', max_hp: 100, current_hp: 100,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":14}', ...build(3, 2)});
  assert.equal(r.status, 201, await r.clone().text()); const id = (await r.json()).id as number; ids.push(id);
  for (const [level, count] of [[1, 4], [2, 2]]) for (let n = 0; n < count; n++) await action(id, {type: 'spendSpellSlot', pool: 'regular', level});
  for (let n = 0; n < 2; n++) await action(id, {type: 'spendSpellSlot', pool: 'pact'});
  const small = await put(id, build(1, 1)); assert.deepEqual(used(small).slice(0, 2), [4, 2]); assert.equal(small.pact_slots_used, 2);
  await action(id, {type: 'spendSpellSlot', pool: 'regular', level: 1}, 400); await action(id, {type: 'spendSpellSlot', pool: 'regular', level: 2}, 400); await action(id, {type: 'spendSpellSlot', pool: 'pact'}, 400);
  const copied = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201); const copy = (await copied.json()).id; ids.push(copy);
  const exported = await (await req(`/characters/${id}/export`)).json(), imported = await req('/characters/import', 'POST', exported); assert.equal(imported.status, 201, await imported.clone().text()); const portable = (await imported.json()).id; ids.push(portable);
  for (const other of [copy, portable]) {const restored = await put(other, build(3, 2)); assert.deepEqual(used(restored).slice(0, 2), [4, 2]); assert.equal(restored.pact_slots_used, 2);}
  // Unavailable recovery must reject before committing the short rest or game-day use.
  await action(id, {type: 'shortRest', requestId: crypto.randomUUID(), expectedRevision: small.revision, arcaneRecovery: {studiedSpellbook: true, slots: [{pool: 'regular', level: 2, count: 1}]}}, 400);
  const before = await read(id), command = {type: 'shortRest', requestId: crypto.randomUUID(), expectedRevision: before.revision,
    arcaneRecovery: {studiedSpellbook: true, slots: [{pool: 'regular', level: 1, count: 1}]}};
  const recovered = await action(id, command); assert.equal(used(recovered)[0], 3); assert.equal(used(recovered)[1], 2); assert.equal(recovered.pact_slots_used, 0);
  assert.equal(combat(recovered).classState.wizard.recoveries[0].spent, 1);
  const replay = await action(id, command); assert.equal(replay.revision, recovered.revision); assert.equal(used(replay)[0], 3);
  const restored = await put(id, build(3, 2)); assert.deepEqual(used(restored).slice(0, 2), [3, 2]); assert.equal(restored.pact_slots_used, 0);
  // Capacity override keeps the same spending, including ring levels omitted from the override.
  const overridden = await put(copy, {spell_slots_total_json: '[1]'}); assert.deepEqual(used(overridden).slice(0, 2), [4, 2]);
  await action(copy, {type: 'shortRest', requestId: crypto.randomUUID(), expectedRevision: overridden.revision, arcaneRecovery: {studiedSpellbook: true, slots: [{pool: 'regular', level: 2, count: 1}]}}, 400);
  assert.deepEqual(used(await put(copy, {spell_slots_total_json: null})).slice(0, 2), [4, 2]);
  // Removing casting temporarily does not erase spending; a real rest does.
  await put(portable, {class_id: 'fighter', level: 5, _classes: [{class_id: 'fighter', level: 5}], _features: []});
  assert.deepEqual(used(await read(portable)).slice(0, 2), [4, 2]); assert.equal((await read(portable)).pact_slots_used, 2);
  await action(portable, {type: 'shortRest'}); assert.deepEqual(used(await read(portable)).slice(0, 2), [4, 2]); assert.equal((await read(portable)).pact_slots_used, 0);
  await action(portable, {type: 'longRest'}); const rested = await put(portable, build(3, 2)); assert.ok(used(rested).every(n => n === 0)); assert.equal(rested.pact_slots_used, 0);
  console.log('PASS spell slot continuity API: regular/pact capacity loss, level and override restore, ownership removal, no spending while exhausted, copy/import, rest distinction, Arcane Recovery rollback/replay and exact pool accounting');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
