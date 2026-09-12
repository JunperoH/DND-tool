import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const list = await (await req('/characters')).json() as Array<{id: number; name: string}>;
const idFor = (name: string) => {const item = list.find(row => row.name === name); assert.ok(item); return item.id;};
const strip = (c: Awaited<ReturnType<typeof read>>) => {delete c.derived?.snapshot?.generatedAt; return c;};
async function review(id: number) {const result = await req(`/characters/${id}/infusion-review`); assert.equal(result.status, 200); return result.json();}
async function preview(id: number, keep: string[]) {const r = await req(`/characters/${id}/infusion-review/preview`, 'POST', {expectedRevision: (await read(id)).revision, keep}); assert.equal(r.status, 200, await r.clone().text()); return r.json();}
async function confirm(id: number, body: unknown, status = 200) {
  const before = strip(await read(id)), r = await req(`/characters/${id}/infusion-review/confirm`, 'POST', body);
  assert.equal(r.status, status, await r.clone().text());
  if (status !== 200) assert.deepEqual(strip(await read(id)), before, 'failed repair must preserve all persisted state and derived values');
  return r.json();
}
const c = idFor('review-api'), original = await read(c), originalReview = await review(c);
assert.equal(originalReview.required, true); assert.equal(originalReview.maximum, 4);
assert.ok(originalReview.issues.some((issue: {en: string}) => issue.en.includes('Too many')));
assert.ok(originalReview.options.find((row: {id: string}) => row.id === infusionFeatureId('helm-of-awareness')).eligible === false);
assert.deepEqual(strip(await read(c)), strip(structuredClone(original)), 'reading review does not migrate character');
const keep = originalReview.options.filter((row: {eligible: boolean; id: string}) => row.eligible && !['enhanced-defense', 'returning-weapon'].map(infusionFeatureId).includes(row.id)).map((row: {key: string}) => row.key);
const plan = await preview(c, keep);
assert.equal(plan.ended.length, 1); assert.ok(plan.removed.some((row: {nameEn: string}) => row.nameEn.includes('Enhanced Defense')));
assert.deepEqual(strip(await read(c)), strip(structuredClone(original)), 'preview is read only');
const body = {keep, expectedRevision: original.revision, requestId: randomUUID(), confirmed: true, endedIds: plan.ended.map((row: {id: string}) => row.id)};
await confirm(c, {...body, keep: [...keep, infusionFeatureId('armor-of-magical-strength')]}, 400);
await confirm(c, {...body, keep: [...keep, keep[0]]}, 400);
await confirm(c, {...body, keep: [...keep, infusionFeatureId('enhanced-defense'), infusionFeatureId('returning-weapon')]}, 400);
await confirm(c, {...body, endedIds: []}, 400);
await confirm(c, {...body, confirmed: false}, 400);
await confirm(c, {...body, expectedRevision: original.revision + 1}, 409);
const saved = await confirm(c, body), combat = readCombatState(saved.combat_state_json);
assert.equal(saved.revision, original.revision + 1); assert.equal(saved.build_revision, original.build_revision + 1);
assert.equal(saved.derived.snapshot.armorClass, original.derived.snapshot.armorClass - 1);
assert.equal(combat.classState.artificer.infusions.items.length, 0); assert.equal(combat.classState.artificer.infusions.learning!.slots.length, 4);
assert.ok(combat.classState.events.some(event => event.nameEn === 'Infusion record repaired'));
for (const key of ['gold', 'current_hp', 'spell_slots_used_json']) assert.equal(saved[key], original[key], key);
assert.deepEqual(saved.inventory, original.inventory);
const input = JSON.parse(saved.input_json); assert.equal(input.marker, 'retain-other-input'); assert.deepEqual(input.featureChoices.unrelated, JSON.parse(original.input_json).featureChoices.unrelated);
assert.ok(!JSON.stringify(input.featureChoices).includes(infusionFeatureId('helm-of-awareness')));
assert.equal((await review(c)).required, false);
const freePick = infusionFeatureId('armor-of-magical-strength');
const freeResponse = await req(`/characters/${c}`, 'PUT', {_features: [...saved.features, {feature_id: freePick, name: freePick}],
  _rule_choices: [...saved.ruleChoices, {...saved.ruleChoices[0], option_id: freePick}]});
assert.equal(freeResponse.status, 400); assert.match(await freeResponse.text(), /No infusion learning or replacement/);
assert.deepEqual(strip(await read(c)), strip(structuredClone(saved)), 'underfilled repair cannot manufacture a free learning slot');
assert.deepEqual(strip(await confirm(c, body)), strip(structuredClone(saved)), 'same request replays without another repair');
await confirm(c, {...body, requestId: randomUUID(), expectedRevision: saved.revision}, 400);
const portable = await (await req(`/characters/${c}/export`)).json(), imported = await req('/characters/import', 'POST', portable);
assert.equal(imported.status, 201, await imported.clone().text()); const copy = await imported.json();
assert.deepEqual(readCombatState(copy.combat_state_json).classState.artificer.infusions.learning, combat.classState.artificer.infusions.learning);
assert.equal((await review(copy.id)).required, false);
await req(`/characters/${copy.id}`, 'DELETE');
for (const name of ['review-ledger', 'review-level16', 'review-level18', 'review-no-class']) {
  const id = idFor(name), before = await read(id), r = await review(id);
  const retained = r.options.filter((row: {eligible: boolean; parent: string | null}) => row.eligible && row.parent === null).slice(0, r.maximum).map((row: {key: string}) => row.key);
  const p = await preview(id, retained), result = await confirm(id, {keep: retained, expectedRevision: before.revision, requestId: randomUUID(), confirmed: true, endedIds: p.ended.map((row: {id: string}) => row.id)});
  assert.equal((await review(id)).required, false);
  if (name === 'review-ledger') {
    assert.deepEqual(readCombatState(result.combat_state_json).classState.artificer.infusions.learning!.replacedLevels, [3]);
    const replacement = [infusionFeatureId('repeating-shot'), ...retained.slice(1)];
    const change = await req(`/characters/${id}`, 'PUT', {_features: [INFUSE_ITEM, ...replacement].map(feature_id => ({feature_id, name: feature_id})), _rule_choices: result.ruleChoices.map((row: {option_id: string}, index: number) => ({...row, option_id: replacement[index]}))});
    assert.equal(change.status, 400); assert.match(await change.text(), /No infusion learning or replacement/);
  }
  if (name === 'review-level16') {assert.equal(retained.length, 10); assert.equal(readCombatState(result.combat_state_json).classState.artificer.infusions.learning!.highestLevel, 16);}
  if (name === 'review-level18') assert.ok(result.ruleChoices.every((row: {level: number}) => row.level !== 16));
  if (name === 'review-no-class') {assert.equal(retained.length, 0); assert.equal(readCombatState(result.combat_state_json).classState.artificer.infusions.items.length, 0);}
}
console.log('PASS infusion repair API: read-only review, explicit removals and affected items, atomic AC/history/build update, request replay, rollback, 16/18 migration, class loss, protected advancement and portable records');
