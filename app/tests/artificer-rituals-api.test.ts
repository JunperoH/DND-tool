import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const ritual = (c: {combat_state_json: string}) => state(c).classState.artificer.rituals[0];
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
const features = ['artificer--spellcasting--lvl1', 'spellcasting-wizard'].map(feature_id => ({feature_id, name: feature_id}));
try {
  const response = await req('/characters', 'POST', {name: 'Artificer ritual API', race_id: 'human', class_id: 'artificer', level: 8, max_hp: 45, current_hp: 45,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: 'artificer', level: 5}, {class_id: 'wizard', level: 3}], _features: features,
    _spells: [...['alarm', 'detect-magic', 'identify', 'magic-mouth'].map(spell_id => ({spell_id, spellcasting_source: 'artificer', is_prepared: 1})), {spell_id: 'comprehend-languages', spellcasting_source: 'wizard', is_prepared: 0}],
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {equipment_id: 'dagger', quantity: 1}, {custom_name: '100 gp pearl and owl feather', quantity: 1}, {custom_name: '10 gp jade dust and honeycomb', quantity: 2}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const tool = c.inventory[0].instance_id, pearl = c.inventory[2].instance_id, dust = c.inventory[3].instance_id;
  const focus = {itemKey: tool, held: true};
  const material = (itemKey: string) => ({...focus, materials: {requirementsConfirmed: true, items: [{itemKey, quantity: 1}]}});
  const begin = (spellId: string, selected = focus) => ({ability: 'start-artificer-ritual', spellId, focus: selected, componentsReady: true});
  const finish = () => ({ability: 'finish-artificer-ritual', ritualId: ritual(c).id, maintainedCasting: true});
  const cancel = () => ({ability: 'cancel-artificer-ritual', ritualId: ritual(c).id});
  for (const invalid of [begin('comprehend-languages'), begin('water-walk'), begin('identify'), begin('alarm', {itemKey: c.inventory[1].instance_id, held: true}), {...begin('alarm'), componentsReady: false}]) await action(id, invalid, 400);
  // Exhausted spell slots do not prevent rituals and cannot be refunded by them.
  const slots = c.derived.snapshot.spellSlots;
  for (let level = 1; level <= slots.length; level++) for (let count = 0; count < slots[level - 1]; count++) await command(id, {type: 'spendSpellSlot', pool: 'regular', level});
  c = await read(id); const spent = c.spell_slots_used_json;
  const started = await action(id, begin('detect-magic')); c = started.record;
  assert.equal(ritual(c).seconds, 606); assert.equal(state(c).classState.spellCasts.length, 0);
  assert.equal((await command(id, started.body)).revision, c.revision); await command(id, {...started.body, requestId: randomUUID()}, 409);
  await action(id, {ability: 'start-wizard-ritual', spellId: 'comprehend-languages', bookAndComponents: true}, 400);
  await action(id, begin('alarm'), 400);
  await action(id, {ability: 'advance-artificer-ritual', ritualId: ritual(c).id, seconds: 607, maintainedCasting: true}, 400);
  c = (await action(id, {ability: 'advance-artificer-ritual', ritualId: ritual(c).id, seconds: 60, maintainedCasting: true})).record;
  assert.equal(ritual(c).elapsed, 60); assert.equal(state(c).classState.spellCasts.length, 0);
  c = await read(id); assert.equal(ritual(c).elapsed, 60);
  const completed = await action(id, finish()); c = completed.record;
  assert.equal(ritual(c).status, 'completed'); assert.equal(ritual(c).elapsed, 606); assert.equal(c.spell_slots_used_json, spent);
  const cast = state(c).classState.spellCasts[0]; assert.equal(cast.ritual!.source, 'artificer'); assert.equal(cast.pool, null);
  assert.equal(state(c).concentrationCastId, cast.id); assert.equal(cast.artificerFocus!.itemKey, tool); assert.equal(state(c).concentrationElapsedSeconds, 0);
  assert.equal((await command(id, completed.body)).revision, c.revision); await action(id, finish(), 400);
  const outcome = {ability: 'record-artificer-ritual-effect', ritualId: ritual(c).id, target: 'Sealed chest', effect: 'DM confirmed an abjuration aura', appliedOnTarget: true};
  const recorded = await action(id, outcome); c = recorded.record; assert.equal(ritual(c).target, 'Sealed chest'); assert.match(state(c).classState.events[0].summaryEn, /abjuration aura/);
  await command(id, recorded.body); await action(id, outcome, 400);
  // Retained valuable components stay in inventory; consumed components are paid exactly once.
  c = (await action(id, begin('identify', material(pearl)))).record; assert.equal(ritual(c).seconds, 660);
  c = (await action(id, finish())).record; assert.equal(c.inventory.find((i: {instance_id: string}) => i.instance_id === pearl).quantity, 1);
  c = (await action(id, begin('magic-mouth', material(dust)))).record;
  const consume = {ability: 'consume-artificer-ritual-materials', ritualId: ritual(c).id, actuallyConsumed: true};
  const paid = await action(id, consume); c = paid.record;
  assert.equal(c.inventory.find((i: {instance_id: string}) => i.instance_id === dust).quantity, 1);
  await command(id, paid.body); await action(id, consume, 400);
  c = (await action(id, finish())).record; assert.equal(c.inventory.find((i: {instance_id: string}) => i.instance_id === dust).quantity, 1);
  c = (await action(id, begin('magic-mouth', material(dust)))).record;
  c = await command(id, {type: 'takeDamage', amount: 45}); assert.equal(ritual(c).status, 'interrupted');
  c = (await action(id, {...consume, ritualId: ritual(c).id})).record;
  assert.ok(!c.inventory.some((i: {instance_id: string}) => i.instance_id === dust));
  await action(id, finish(), 400); await action(id, begin('magic-mouth', material(dust)), 400);
  await command(id, {type: 'heal', amount: 45});
  // Wizard rituals remain available without preparation, but cannot overlap artificer casting.
  c = (await action(id, {ability: 'start-wizard-ritual', spellId: 'comprehend-languages', bookAndComponents: true})).record;
  await action(id, begin('alarm'), 400);
  await action(id, {ability: 'cancel-wizard-ritual', ritualId: state(c).classState.wizardRituals[0].id});
  for (const type of ['shortRest', 'longRest']) {
    c = (await action(id, begin('alarm'))).record;
    c = await command(id, {type}); assert.equal(ritual(c).status, 'interrupted'); await action(id, finish(), 400);
  }
  c = (await action(id, begin('alarm'))).record;
  const original = ritual(c); const forged = state(c); forged.classState.artificer.rituals[0].status = 'completed';
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.deepEqual(ritual(c), original);
  c = await patch(id, {_features: [features[1]]}); assert.equal(ritual(c).status, 'interrupted');
  c = await patch(id, {_features: features}); await action(id, finish(), 400);
  c = (await action(id, begin('alarm'))).record;
  c = (await action(id, {ability: 'receive-damage', amount: 1})).record;
  assert.equal(state(c).classState.concentrationChecks.at(-1)!.castId, ritual(c).id);
  await action(id, finish(), 400);
  c = (await action(id, cancel())).record;
  assert.equal(state(c).classState.concentrationChecks.at(-1)!.status, 'cancelled');
  c = (await action(id, begin('alarm'))).record;
  c = (await action(id, {ability: 'receive-damage', amount: 1})).record;
  const checkId = state(c).classState.concentrationChecks.at(-1)!.id;
  c = (await action(id, {ability: 'roll-concentration-save', checkId, rolls: [1]})).record;
  assert.equal(state(c).classState.concentrationChecks.at(-1)!.status, 'decision');
  c = (await action(id, {ability: 'end-concentration-check', checkId, endConcentration: true})).record;
  assert.equal(ritual(c).status, 'interrupted'); await action(id, finish(), 400);
  c = (await action(id, begin('alarm'))).record;
  c = await patch(id, {custom_ability_scores_json: '{"int":1}'}); assert.equal(ritual(c).status, 'interrupted');
  c = await patch(id, {custom_ability_scores_json: '{}'}); await action(id, finish(), 400);
  c = await patch(id, {_classes: [{class_id: 'artificer', level: 1}, {class_id: 'wizard', level: 7}]});
  await action(id, begin('magic-mouth', material(pearl)), 400);
  c = await patch(id, {_classes: [{class_id: 'artificer', level: 5}, {class_id: 'wizard', level: 3}]});
  c = (await action(id, begin('identify', material(pearl)))).record;
  c = await patch(id, {_inventory: c.inventory.map((i: {instance_id: string}) => i.instance_id === pearl ? {...i, custom_name: 'ordinary stone'} : i)});
  assert.equal(ritual(c).status, 'interrupted'); await action(id, finish(), 400);
  c = (await action(id, begin('alarm'))).record; assert.equal(ritual(c).elapsed, 0);
  const toolId = c.inventory.find((i: {instance_id: string}) => i.instance_id === tool).id;
  const removed = await req(`/characters/${id}/inventory/${toolId}`, 'DELETE'); assert.equal(removed.status, 200, await removed.clone().text());
  c = await read(id); assert.equal(ritual(c).status, 'interrupted'); assert.equal(state(c).concentration, '');
  const exportResponse = await req(`/characters/${id}/export`); assert.equal(exportResponse.status, 200);
  const imported = await req('/characters/import', 'POST', await exportResponse.json()); assert.equal(imported.status, 201, await imported.clone().text()); const copy = await imported.json(); ids.push(copy.id);
  assert.deepEqual(state(copy).classState.artificer.rituals, state(c).classState.artificer.rituals);
  console.log('PASS artificer ritual API: exhausted slots, progress/finish/concentration, retained and consumed components, replay/rollback, target history, multiclass, rest/source/focus interruption, reload and import');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
