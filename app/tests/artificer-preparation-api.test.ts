import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { castingSources } from '../shared/spell-source.js';
import { isArtificerPrepared } from '../shared/artificer-preparation.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const strip = (c: Awaited<ReturnType<typeof read>>) => {delete c.derived?.snapshot?.generatedAt; return c;};
async function command(id: number, body: unknown, expected = 200) {
  const before = strip(await read(id)), response = await req(`/characters/${id}/actions`, 'POST', body);
  const text = await response.text();
  assert.equal(response.status, expected, text);
  if (expected !== 200) assert.deepEqual(strip(await read(id)), before);
  return text ? JSON.parse(text) : null;
}
async function action(id: number, selection: unknown, expected = 200) {
  const body = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: (await read(id)).revision, selection};
  return {record: await command(id, body, expected), body};
}
async function patch(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body); assert.equal(r.status, 200, await r.clone().text()); return r.json();}
async function rest(id: number, type = 'longRest') {return command(id, {type, requestId: randomUUID(), expectedRevision: (await read(id)).revision});}
const features = ['artificer--spellcasting--lvl1', 'alchemist--alchemist-spells--lvl3', 'artificer--infuse-item--lvl2', 'tcoe2020--artificer-infusion-enhanced-weapon'].map(feature_id => ({feature_id, name: feature_id}));
try {
  const response = await req('/characters', 'POST', {name: 'Artificer preparation API', race_id: 'human', class_id: 'artificer', level: 8, max_hp: 45, current_hp: 45,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":14,"wis":13,"cha":16}',
    _classes: [{class_id: 'artificer', subclass_id: 'alchemist', level: 5}, {class_id: 'sorcerer', level: 3}], _features: features,
    _spells: [{spell_id: 'web', spellcasting_source: 'sorcerer', is_prepared: 0}],
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {equipment_id: 'dagger', quantity: 1}, {equipment_id: 'handaxe', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); ids.push(c.id); const id = c.id;
  assert.ok(c.spells.some((s: {spell_id: string}) => s.spell_id === 'healing-word')); assert.ok(isArtificerPrepared(c, 'healing-word'));
  const focus = {itemKey: c.inventory[0].instance_id, held: true};
  const prepare = (spells: string[], extra = {}) => ({ability: 'prepare-artificer-spells', spells, focus, tinkered: true, expectedRest: state(c).classState.artificer.preparation.rests, ...extra});
  for (const spells of [['fireball'], ['web', 'web'], ['fire-bolt'], ['web', 'cure-wounds', 'alarm', 'identify', 'catapult']]) await action(id, prepare(spells), 400);
  await action(id, prepare(['web'], {focus: {...focus, held: false}}), 400);
  await action(id, prepare(['web'], {focus: {itemKey: c.inventory[1].instance_id, held: true}}), 400);
  const saved = await action(id, prepare(['web', 'cure-wounds', 'healing-word'])); c = saved.record;
  assert.deepEqual(state(c).classState.artificer.preparation.prepared, ['web', 'cure-wounds']);
  assert.equal(state(c).classState.artificer.preparation.last!.minutes, 3);
  const web = c.spells.find((s: {spell_id: string}) => s.spell_id === 'web'); assert.equal(web.spellcasting_source, 'sorcerer'); assert.equal(web.is_prepared, 0);
  assert.deepEqual(castingSources(c, web), ['sorcerer', 'artificer']); assert.ok(isArtificerPrepared(c, 'web'));
  const replay = await command(id, saved.body); assert.equal(replay.revision, c.revision);
  await command(id, {...saved.body, requestId: randomUUID()}, 409); await action(id, prepare(['alarm']), 400);
  await action(id, {ability: 'cast-spell', spellId: 'web', slotLevel: 2, pool: 'regular'}, 400);
  c = (await action(id, {ability: 'cast-spell', spellId: 'web', castingClass: 'artificer', artificerFocus: focus, slotLevel: 2, pool: 'regular'})).record;
  assert.equal(state(c).classState.spellCasts[0].castingClass, 'artificer'); assert.ok(state(c).concentration);
  // A granted spell outside the base artificer list uses INT and the real target/damage workflow.
  await action(id, {ability: 'next-turn'});await action(id, {ability: 'start-own-turn'});
  c = (await action(id, {ability: 'cast-spell', spellId: 'ray-of-sickness', castingClass: 'artificer', artificerFocus: focus, slotLevel: 1, pool: 'regular'})).record;
  const ray = (record: {combat_state_json: string}) => state(record).classState.spellRolls.find(session => session.cast.spellId === 'ray-of-sickness')!;
  const rayId = ray(c).cast.id;
  c = (await action(id, {ability: 'spell-roll-attack', castId: rayId, index: 0, target: 'Goblin', rolls: [12]})).record;
  const hit = ray(c).instances[0].attack!; assert.equal(hit.total, 17);
  await action(id, {ability: 'spell-roll-outcome', castId: rayId, index: 0, attackId: hit.id, outcome: 'hit'});
  c = (await action(id, {ability: 'spell-roll-damage', castId: rayId, index: 0, rolls: [[2, 3]]})).record;
  const damage = ray(c).instances[0].damage!; assert.equal(damage.total, 5);
  c = (await action(id, {ability: 'spell-roll-applied', castId: rayId, index: 0, damageId: damage.id, expectedDamageRevision: damage.revision})).record;
  assert.equal(ray(c).instances[0].damage!.applied, true);
  // Lower Intelligence does not erase the list; always-prepared grants remain usable.
  c = await patch(id, {custom_ability_scores_json: '{"int":1}'});
  assert.equal(isArtificerPrepared(c, 'web'), false); assert.ok(isArtificerPrepared(c, 'healing-word'));
  await action(id, {ability: 'cast-spell', spellId: 'web', castingClass: 'artificer', artificerFocus: focus, slotLevel: 2}, 400);
  c = await patch(id, {custom_ability_scores_json: '{}'}); assert.ok(isArtificerPrepared(c, 'web'));
  // Ordinary edits cannot change preparation, and cannot remove its required action rows.
  const forged = state(c); forged.classState.artificer.preparation.prepared = ['fireball']; forged.classState.artificer.preparation.open = true;
  c = await patch(id, {combat_state_json: JSON.stringify(forged), _spells: [{spell_id: 'alarm', spellcasting_source: 'artificer', is_prepared: 1, is_always_prepared: 1}]});
  assert.deepEqual(state(c).classState.artificer.preparation.prepared, ['web', 'cure-wounds']); assert.ok(c.spells.some((s: {spell_id: string}) => s.spell_id === 'web'));
  assert.equal(isArtificerPrepared(c, 'alarm'), false); await action(id, {ability: 'cast-spell', spellId: 'alarm', castingClass: 'artificer', artificerFocus: focus, slotLevel: 1}, 400);
  assert.equal((await req(`/characters/${id}/spells/web`, 'DELETE')).status, 400);
  await rest(id, 'shortRest'); await action(id, prepare(['alarm']), 400);
  c = await rest(id); const restId = state(c).classState.artificer.infusions.restId;
  c = (await action(id, prepare(['alarm']))).record; assert.equal(state(c).classState.artificer.infusions.restId, restId);
  const dagger = c.inventory[1].instance_id;
  c = (await action(id, {ability: 'infuse-item', kind: 'enhanced-weapon', itemKey: dagger, endedIds: [], restId, nonmagical: true, touched: true})).record;
  c = await rest(id);
  const axe = c.inventory[2].instance_id;
  c = (await action(id, {ability: 'infuse-item', kind: 'enhanced-weapon', itemKey: axe, endedIds: [state(c).classState.artificer.infusions.items[0].id], restId: state(c).classState.artificer.infusions.restId, nonmagical: true, touched: true})).record;
  assert.ok(state(c).classState.artificer.preparation.open);
  c = (await action(id, prepare(['web'], {focus: {itemKey: axe, held: true}}))).record;
  assert.equal(state(c).classState.artificer.preparation.last!.focus.itemKey, axe);
  c = await rest(id); await action(id, {ability: 'next-turn'}); await action(id, prepare(['web']), 400);
  // A downgrade preserves history/list but cannot prepare or cast pooled-slot higher-level spells.
  c = await patch(id, {_classes: [{class_id: 'artificer', level: 1}, {class_id: 'sorcerer', level: 7}], _features: [features[0]]});
  const history = state(c).classState.artificer.preparation.last; c = await rest(id);
  await action(id, prepare(['web']), 400); assert.deepEqual(state(await read(id)).classState.artificer.preparation.last, history);
  await action(id, {ability: 'cast-spell', spellId: 'healing-word', castingClass: 'artificer', artificerFocus: focus, slotLevel: 1}, 400);
  c = (await action(id, prepare(['alarm']))).record;
  c = await patch(id, {_classes: [{class_id: 'sorcerer', level: 8}], class_id: 'sorcerer'});
  await action(id, {ability: 'cast-spell', spellId: 'alarm', slotLevel: 1}, 400);
  assert.deepEqual(state(c).classState.artificer.preparation.prepared, ['alarm']);
  const exportResponse = await req(`/characters/${id}/export`); assert.equal(exportResponse.status, 200);
  const imported = await req('/characters/import', 'POST', await exportResponse.json()); assert.equal(imported.status, 201, await imported.clone().text()); const copy = await imported.json(); ids.push(copy.id);
  assert.deepEqual(state(copy).classState.artificer.preparation, state(c).classState.artificer.preparation);
  const copied = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201); const clone = await copied.json(); ids.push(clone.id);
  assert.deepEqual(state(clone).classState.artificer.preparation, state(c).classState.artificer.preparation);
  console.log('PASS artificer preparation API: catalog, subclass grants, multiclass source, preparation/cast/resources, long-rest window, replay/conflict/rollback, edit protection, level loss and import');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
