import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!;
assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const request = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision === undefined ? {} : {'If-Match': String(revision)})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await request(`/characters/${id}`)).json();
const infusionIds = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].map(infusionFeatureId);
const features = (values: string[]) => [INFUSE_ITEM, ...values].map(feature_id => ({feature_id, name: feature_id}));
const choice = (option_id: string, choice_id = 'choice--class-feature--artificer-infuse-item-lvl2--2--1', level = 2) => ({choice_id, level, option_id, option_type: 'class_feature', owner_type: 'class_feature', owner_id: INFUSE_ITEM, class_id: 'artificer'});
const payload = {name: 'Infusion learning API', race_id: 'human', class_id: 'artificer', level: 2, max_hp: 40, current_hp: 40,
  ability_scores_json: '{"str":13,"dex":13,"con":14,"int":16,"wis":13,"cha":10}', _classes: [{class_id: 'artificer', level: 2}],
  _features: features(infusionIds), _rule_choices: infusionIds.map(id => choice(id)), _inventory: [{equipment_id: 'shield', quantity: 1, is_equipped: 1}]};
async function create(body: unknown, expected = 201) {
  const before = await (await request('/characters')).json(), response = await request('/characters', 'POST', body);
  assert.equal(response.status, expected, await response.clone().text());
  if (expected !== 201) {assert.deepEqual(await (await request('/characters')).json(), before); return null;}
  const saved = await response.json(); ids.push(saved.id); return saved;
}
async function patch(id: number, body: unknown, expected = 200) {
  const before = await read(id), response = await request(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, expected, await response.clone().text());
  if (expected !== 200) {
    const after = await read(id);
    delete before.derived?.snapshot?.generatedAt; delete after.derived?.snapshot?.generatedAt;
    assert.deepEqual(after, before, 'rejected learning edit must roll back all relations, gold, combat history and revisions');
  }
  return read(id);
}
async function action(id: number, body: unknown) {
  const response = await request(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, 200, await response.clone().text()); return response.json();
}
try {
  await create({...payload, _features: features([...infusionIds, infusionFeatureId('repeating-shot')]), _rule_choices: []}, 400);
  await create({...payload, _features: features([infusionFeatureId('helm-of-awareness')]), _rule_choices: []}, 400);
  await create({...payload, level: 20, _classes: [{class_id: 'artificer', level: 1}, {class_id: 'wizard', level: 19}]}, 400);
  await create({...payload, _features: features([infusionFeatureId('invented')]), _rule_choices: []}, 400);
  await create({...payload, _rule_choices: [choice(infusionIds[0], 'fake-choice')]}, 400);
  await create({...payload, _features: features([infusionIds[0]]), _rule_choices: [{...choice(infusionIds[0]), class_id: 'wizard'}]}, 400);
  const saved = await create(payload), id = saved.id;
  await patch(id, {gold: 77, _features: features([...infusionIds, infusionFeatureId('repeating-shot')]), _rule_choices: []}, 400);
  await patch(id, {gold: 99, level: 1, _classes: [{class_id: 'artificer', level: 1}]}, 400);
  await patch(id, {_features: features([infusionFeatureId('helm-of-awareness')]), _rule_choices: []}, 400);
  await patch(id, {_features: features([infusionIds[0]])}, 200);
  // Restore the feature projection; it may omit choices, but may not invent extra knowledge.
  await patch(id, {_features: features(infusionIds)});
  const rested = await action(id, {type: 'longRest'});
  const apply = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: rested.revision,
    selection: {ability: 'infuse-item', kind: 'enhanced-defense', itemKey: rested.inventory[0].instance_id, restId: readCombatState(rested.combat_state_json).classState.artificer.infusions.restId, nonmagical: true, touched: true, endedIds: []}};
  const infused = await action(id, apply); assert.equal((await action(id, apply)).revision, infused.revision);
  assert.equal(readCombatState(infused.combat_state_json).classState.artificer.infusions.items.length, 1);
  await patch(id, {_rule_choices: infusionIds.slice(1).map(id => choice(id))}, 400);
  const forgotten = await patch(id, {_features: features(infusionIds.slice(1)), _rule_choices: infusionIds.slice(1).map(id => choice(id))});
  const combat = readCombatState(forgotten.combat_state_json);
  assert.equal(combat.classState.artificer.infusions.items.length, 0); assert.equal(forgotten.derived.snapshot.armorClass, infused.derived.snapshot.armorClass - 1);
  assert.ok(combat.classState.events.some(event => event.nameEn === 'Infusion knowledge changed'));
  const exported = await (await request(`/characters/${id}/export`)).json();
  const badImport = structuredClone(exported); badImport.character._features = features([...infusionIds, infusionFeatureId('repeating-shot')]); badImport.character._rule_choices = [];
  const before = await (await request('/characters')).json();
  const rejected = await request('/characters/import', 'POST', badImport); assert.equal(rejected.status, 400, await rejected.clone().text()); assert.deepEqual(await (await request('/characters')).json(), before);
  const imported = await request('/characters/import', 'POST', exported); assert.equal(imported.status, 201, await imported.clone().text()); const importedId = (await imported.json()).id; ids.push(importedId);
  assert.equal(readCombatState((await read(importedId)).combat_state_json).classState.artificer.infusions.items.length, 0);
  const copied = await request(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201); ids.push((await copied.json()).id);
  const legacyChoice = choice(infusionIds[0], 'choice--class-feature--artificer-infuse-item-lvl2--16--5', 16);
  await create({...payload, level: 16, _classes: [{class_id: 'artificer', level: 16}], _features: features([infusionIds[0]]), _rule_choices: [legacyChoice]}, 400);
  const old18 = await create({...payload, level: 18, _classes: [{class_id: 'artificer', level: 18}], _features: features([infusionIds[0]]), _rule_choices: [legacyChoice]});
  assert.equal((await read(old18.id)).ruleChoices[0].level, 18);
  await patch(old18.id, {_rule_choices: [legacyChoice]}); assert.equal((await read(old18.id)).ruleChoices[0].level, 18);
  const multiclass = await create({...payload, level: 20, _classes: [{class_id: 'artificer', level: 2}, {class_id: 'wizard', level: 18}]});
  assert.equal(multiclass.classes.find((row: {class_id: string}) => row.class_id === 'artificer').level, 2);
  console.log('PASS infusion learning API: invalid create/edit/import rollback, actual class level, canonical choices, consistent knowledge loss/AC/history, replay, copy/import, old 16/18 correction');
} finally {for (const id of ids) await request(`/characters/${id}`, 'DELETE');}
