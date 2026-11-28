import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { castingSources } from '../shared/spell-source.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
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
async function rest(id: number, type: 'shortRest' | 'longRest') {return command(id, {type, requestId: randomUUID(), expectedRevision: (await read(id)).revision});}
async function nextActionTurn(id:number){await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});}
try {
  const response = await req('/characters', 'POST', {name: 'Artificer cantrip API', race_id: 'human', class_id: 'artificer', level: 10, max_hp: 50, current_hp: 50,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":16,"wis":13,"cha":14}',
    _classes: [{class_id: 'artificer', level: 9}, {class_id: 'sorcerer', level: 1}], _features: ['artificer--spellcasting--lvl1', 'artificer--infuse-item--lvl2', 'tcoe2020--artificer-infusion-enhanced-weapon'].map(feature_id => ({feature_id, name: feature_id})),
    _spells: [{spell_id: 'mage-hand', spellcasting_source: 'artificer'}, {spell_id: 'fire-bolt', spellcasting_source: 'sorcerer'}],
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const focus = {itemKey: c.inventory[0].instance_id, held: true};
  const learn = (spells: string[], extra = {}) => ({ability: 'learn-artificer-cantrips', spells, confirmed: true, expectedLevel: state(c).classState.artificer.cantrips!.level, ...extra});
  const cast = (spellId: string, extra = {}) => ({ability: 'cast-spell', spellId, castingClass: 'artificer', artificerFocus: focus, ...extra});
  const level = async (n: number) => {c = await patch(id, {level: n + 1, _classes: [{class_id: 'artificer', level: n}, {class_id: 'sorcerer', level: 1}]});};
  await action(id, cast('fire-bolt'), 400);
  const saved = await action(id, learn(['mage-hand', 'fire-bolt'])); c = saved.record;
  assert.equal(state(c).classState.artificer.preparation.open, true);
  const fire = c.spells.find((s: {spell_id: string}) => s.spell_id === 'fire-bolt'); assert.equal(fire.spellcasting_source, 'sorcerer'); assert.deepEqual(castingSources(c, fire), ['sorcerer', 'artificer']);
  assert.equal((await command(id, saved.body)).revision, c.revision); await command(id, {...saved.body, requestId: randomUUID()}, 409);
  await action(id, learn(['ray-of-frost', 'fire-bolt']), 400); await action(id, learn(['mage-hand', 'mage-hand']), 400);
  await action(id, {ability: 'cast-spell', spellId: 'fire-bolt'}, 400);
  c = (await action(id, cast('fire-bolt'))).record;
  const old = state(c).classState.spellRolls.find(s => s.cast.spellId === 'fire-bolt')!; assert.equal(old.profile.parts[0].count, 2);
  const castId = old.cast.id; const slotsUsed = c.spell_slots_used_json;
  await level(10); assert.deepEqual(state(c).classState.artificer.cantrips!.pendingLevels, [10]);
  await action(id, learn(['ray-of-frost', 'mending', 'guidance']), 400);
  c = (await action(id, learn(['ray-of-frost', 'fire-bolt', 'guidance']))).record;
  assert.equal(state(c).classState.artificer.infusions.learning!.pendingLevel, 10);
  assert.deepEqual(state(c).classState.artificer.cantrips!.usedLevels, [10]); assert.deepEqual(state(c).classState.artificer.cantrips!.slots, ['ray-of-frost', 'fire-bolt', 'guidance']);
  await action(id, cast('mage-hand'), 400); await action(id, learn(['light', 'fire-bolt', 'guidance']), 400);
  // A prior cast uses its original level snapshot even after cantrip learning and level-up.
  c = (await action(id, {ability: 'spell-roll-attack', castId, index: 0, target: 'Goblin', rolls: [12]})).record;
  const hit = state(c).classState.spellRolls.find(s => s.cast.id === castId)!.instances[0].attack!; assert.equal(hit.total, 19);
  await action(id, {ability: 'spell-roll-outcome', castId, index: 0, attackId: hit.id, outcome: 'hit'});
  c = (await action(id, {ability: 'spell-roll-damage', castId, index: 0, rolls: [[4, 5]]})).record;
  assert.equal(state(c).classState.spellRolls.find(s => s.cast.id === castId)!.instances[0].damage!.total, 9); assert.equal(c.spell_slots_used_json, slotsUsed);
  await nextActionTurn(id);
  c = (await action(id, cast('ray-of-frost'))).record; assert.equal(state(c).classState.spellRolls.find(s => s.cast.spellId === 'ray-of-frost')!.profile.parts[0].count, 3);
  // A raw unassigned spell row cannot fall back to classless casting after removing artificer availability.
  assert.equal((await req(`/characters/${id}/spells`, 'POST', {spell_id: 'thorn-whip'})).status, 201);
  await action(id, {ability: 'cast-spell', spellId: 'thorn-whip'}, 400);
  const forged = state(await read(id)); forged.classState.artificer.cantrips!.pendingLevels = [10]; forged.classState.artificer.cantrips!.slots = ['light', 'mending', 'guidance'];
  c = await patch(id, {combat_state_json: JSON.stringify(forged), _spells: [{spell_id: 'fire-bolt', spellcasting_source: 'sorcerer'}]});
  assert.deepEqual(state(c).classState.artificer.cantrips!.slots, ['ray-of-frost', 'fire-bolt', 'guidance']); assert.ok(c.spells.some((s: {spell_id: string}) => s.spell_id === 'ray-of-frost'));
  assert.equal((await req(`/characters/${id}/spells/ray-of-frost`, 'DELETE')).status, 400);
  await level(9); await action(id, cast('guidance'), 400); await level(10); await action(id, learn(['light', 'fire-bolt', 'guidance']), 400);
  await level(11); c = (await action(id, learn(['ray-of-frost', 'mending', 'guidance']))).record;
  const remainingSource = c.spells.find((s: {spell_id: string}) => s.spell_id === 'fire-bolt'); assert.deepEqual(castingSources(c, remainingSource), ['sorcerer']);
  await action(id, cast('fire-bolt'), 400); await nextActionTurn(id);await action(id, {ability: 'cast-spell', spellId: 'fire-bolt', castingClass: 'sorcerer'});
  await level(12); c = await rest(id, 'shortRest'); assert.deepEqual(state(c).classState.artificer.cantrips!.pendingLevels, []);
  await action(id, learn(['light', 'mending', 'guidance']), 400); c = await rest(id, 'longRest'); await action(id, learn(['light', 'mending', 'guidance']), 400);
  await level(14); c = (await action(id, learn(['ray-of-frost', 'mending', 'guidance', 'light']))).record;
  assert.deepEqual(state(c).classState.artificer.cantrips!.pendingLevels, [13, 14]);
  for (const res of [await req(`/characters/${id}/copy`, 'POST'), await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json())]) {
    assert.equal(res.status, 201, await res.clone().text()); const copy = await res.json(); ids.push(copy.id); assert.deepEqual(state(copy).classState.artificer.cantrips, state(c).classState.artificer.cantrips);
  }
  await action(id, {ability: 'next-turn'}); c = await read(id); assert.deepEqual(state(c).classState.artificer.cantrips!.pendingLevels, []);
  c = await patch(id, {class_id: 'sorcerer', _classes: [{class_id: 'sorcerer', level: 15}], _features: []}); await action(id, cast('guidance'), 400);
  await level(14); await action(id, learn(['ray-of-frost', 'mending', 'guidance', 'message']), 400);
  console.log('PASS artificer cantrips API: learn/replace, 9/10/11/12/14 levels and loss, independent source, actual attack and frozen damage, no slot cost, protected records, raw-route bypass prevention, rollback/replay, rest and portability');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
