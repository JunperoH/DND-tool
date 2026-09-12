import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const initial = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].map(infusionFeatureId);
const e = infusionFeatureId('repeating-shot'), f = infusionFeatureId('enhanced-arcane-focus');
const features = (known: string[]) => [INFUSE_ITEM, ...known].map(feature_id => ({feature_id, name: feature_id}));
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision === undefined ? {} : {'If-Match': String(revision)})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const learning = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json).classState.artificer.infusions.learning!;
async function create() {
  const response = await req('/characters', 'POST', {name: 'Infusion advancement API', race_id: 'human', class_id: 'artificer', level: 2, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":13,"dex":13,"con":14,"int":16,"wis":13,"cha":10}',
    _classes: [{class_id: 'artificer', level: 2}], _features: features(initial), _inventory: [{equipment_id: 'shield', quantity: 1, is_equipped: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); const c = await response.json(); ids.push(c.id); return c;
}
async function patch(id: number, body: unknown, expected = 200) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, expected, await response.clone().text());
  const after = await read(id);
  if (expected !== 200) {delete before.derived?.snapshot?.generatedAt; delete after.derived?.snapshot?.generatedAt; assert.deepEqual(after, before);}
  return after;
}
async function rest(id: number) {
  const response = await req(`/characters/${id}/actions`, 'POST', {type: 'longRest'}); assert.equal(response.status, 200); return response.json();
}
try {
  const c = await create(), next = [...initial.slice(1), e], second = [...initial.slice(2), e, f];
  assert.equal(learning(c).slots.length, 4);
  await patch(c.id, {gold: 77, _features: features(next)}, 400);
  await patch(c.id, {_features: features(initial.slice(1))});
  await patch(c.id, {_features: features(next)}, 400);
  await patch(c.id, {_features: features(initial)});
  const upgraded = await patch(c.id, {level: 3, _classes: [{class_id: 'artificer', level: 3}], _features: features(next)});
  assert.deepEqual(learning(upgraded).replacedLevels, [3]); assert.equal(learning(upgraded).pendingLevel, null);
  assert.ok(readCombatState(upgraded.combat_state_json).classState.events.some(event => event.nameEn === 'Infusion learning changed' && event.summaryEn.includes('replacement levels: 3')));
  await patch(c.id, {_features: features(second)}, 400);
  const forged = readCombatState(upgraded.combat_state_json); forged.classState.artificer.infusions.learning = null;
  await patch(c.id, {combat_state_json: JSON.stringify(forged), _features: features(second)}, 400);
  await patch(c.id, {level: 2, _classes: [{class_id: 'artificer', level: 2}]});
  await patch(c.id, {level: 3, _classes: [{class_id: 'artificer', level: 3}], _features: features(second)}, 400);
  await patch(c.id, {level: 3, _classes: [{class_id: 'artificer', level: 3}]});
  const fourth = await patch(c.id, {level: 4, _classes: [{class_id: 'artificer', level: 4}]}); assert.equal(learning(fourth).pendingLevel, 4);
  const replaced = await patch(c.id, {_features: features(second)}); assert.deepEqual(learning(replaced).replacedLevels, [3, 4]);
  const copied = await req(`/characters/${c.id}/copy`, 'POST'); assert.equal(copied.status, 201, await copied.clone().text()); const copy = (await copied.json()).id; ids.push(copy);
  const exported = await (await req(`/characters/${c.id}/export`)).json();
  const imported = await req('/characters/import', 'POST', exported); assert.equal(imported.status, 201, await imported.clone().text()); const portable = (await imported.json()).id; ids.push(portable);
  for (const id of [copy, portable]) { assert.deepEqual(learning(await read(id)).replacedLevels, [3, 4]); await patch(id, {_features: features(initial)}, 400); }
  const closed = await create();
  await patch(closed.id, {level: 3, _classes: [{class_id: 'artificer', level: 3}]});
  assert.equal(learning(await rest(closed.id)).pendingLevel, null); await patch(closed.id, {_features: features(next)}, 400);
  const effect = await create(), rested = await rest(effect.id);
  const infuse = await req(`/characters/${effect.id}/actions`, 'POST', {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: rested.revision,
    selection: {ability: 'infuse-item', kind: 'enhanced-defense', itemKey: rested.inventory[0].instance_id, restId: readCombatState(rested.combat_state_json).classState.artificer.infusions.restId, nonmagical: true, touched: true, endedIds: []}});
  assert.equal(infuse.status, 200, await infuse.clone().text()); const active = await infuse.json();
  const ended = await patch(effect.id, {level: 3, _classes: [{class_id: 'artificer', level: 3}], _features: features(next)});
  assert.equal(readCombatState(ended.combat_state_json).classState.artificer.infusions.items.length, 0);
  assert.equal(ended.derived.snapshot.armorClass, active.derived.snapshot.armorClass - 1);
  assert.deepEqual(learning(ended).replacedLevels, [3]);
  assert.ok(readCombatState(ended.combat_state_json).classState.events.some(event => event.nameEn === 'Infusion knowledge changed'));
  const multi = await create();
  await patch(multi.id, {level: 3, _classes: [{class_id: 'artificer', level: 2}, {class_id: 'wizard', level: 1}], _features: features(next)}, 400);
  const jump = await create();
  const high = ['boots-of-the-winding-path', 'radiant-weapon', 'repulsion-shield', 'resistant-armor'].map(infusionFeatureId);
  await patch(jump.id, {level: 6, _classes: [{class_id: 'artificer', level: 6}], _features: features([...high, e, f])}, 400);
  const legal = await patch(jump.id, {level: 6, _classes: [{class_id: 'artificer', level: 6}], _features: features([...high.slice(0, 3), e, f, infusionFeatureId('armor-of-magical-strength')])});
  assert.deepEqual(learning(legal).replacedLevels, [3, 4, 5, 6]);
  await patch(jump.id, {level: 20, _classes: [{class_id: 'wizard', level: 20}], _features: []});
  const restored = await patch(jump.id, {level: 6, _classes: [{class_id: 'artificer', level: 6}], _features: features([...high.slice(0, 3), e, f, infusionFeatureId('armor-of-magical-strength')])});
  assert.deepEqual(learning(restored).replacedLevels, [3, 4, 5, 6]);
  console.log('PASS infusion advancement API: protected learning slots, delete/refill rollback, unique real-class level opportunities, pending/rest closure, copy/import, chronological jump and class removal');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
