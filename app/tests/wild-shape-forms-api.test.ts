import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE, type WildShapeForm, type WildShapeIssue, type wildShapeLimits } from '../shared/wild-shape-forms.js';
const base = process.env.API_BASE;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
}
type Preview = { revision: number; limits: ReturnType<typeof wildShapeLimits>;
  forms: Array<{ form: WildShapeForm; issues: WildShapeIssue[]; seenConfirmationRequired: boolean; uses: number }> };
const moon = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.archdruid];
async function create(level: number, features: string[], fighter = 0) {
  const response = await req('/characters', 'POST', { name: 'Wild Shape catalog acceptance', race_id: 'human', class_id: 'druid', level: level + fighter,
    max_hp: 30, current_hp: 21, _classes: [{ class_id: 'druid', level }, ...(fighter ? [{ class_id: 'fighter', level: fighter }] : [])],
    _features: features.map(feature_id => ({ feature_id, name: feature_id })),
  });
  await assertHttpStatus(response, 201);
  const record = await response.json(); ids.push(record.id); return record;
}
async function preview(id: number) {
  const response = await req(`/characters/${id}/wild-shape-forms`);
  await assertHttpStatus(response, 200); return await response.json() as Preview;
}
try {
  const source = await req('/rules/wild-shape-forms'); assert.equal(source.status, 200);
  const forms: WildShapeForm[] = await source.json();
  assert.equal(forms.length, 91); assert.ok(forms.every(form => form.source.edition === '2014'));
  for (const [level, features, fighter] of [[2, [F.wildShape], 0], [2, moon, 0], [6, moon, 0], [8, moon, 0], [10, moon, 0], [20, moon, 0], [20, [F.wildShape], 0], [2, moon, 18]] as const) {
    const record = await create(level, [...features], fighter), value = await preview(record.id);
    const pick = (id: string) => value.forms.find(option => option.form.id === id)!;
    assert.equal(value.revision, record.revision); assert.equal(value.forms.length, 91);
    assert.deepEqual(value.forms.map(option => option.form), forms);
    assert.deepEqual(pick('wolf').issues, []);
    assert.equal(pick('wolf').seenConfirmationRequired, true);
    assert.equal(pick('air-elemental').seenConfirmationRequired, false);
    assert.equal(pick('giant-eagle').issues.includes('flying-speed'), level < 8);
    assert.equal(pick('crocodile').issues.includes('swimming-speed'), level < 4);
    assert.equal(pick('air-elemental').issues.includes('elemental-feature'), level < 10 || features.length === 1);
    const unlimited = level === 20 && features.length > 1;
    assert.equal(value.limits.unlimited, unlimited);
    assert.equal(pick('wolf').uses, unlimited ? 0 : 1);
    assert.equal(pick('air-elemental').uses, unlimited ? 0 : 2);
    if (fighter) { assert.equal(value.limits.maxCr, 1); assert.equal(value.limits.durationMinutes, 60); }
    if (level === 20 && !unlimited) assert.equal(JSON.parse(record.feature_resources_json)[WILD_SHAPE_RESOURCE].max, 2);
    const after = await (await req(`/characters/${record.id}`)).json();
    for (const field of ['revision', 'current_hp', 'feature_resources_json', 'combat_state_json']) assert.equal(after[field], record[field], `read-only preview preserves ${field}`);
  }
  const lookalike = await create(20, [F.wildShape, 'archdruid-homebrew']);
  assert.equal((await preview(lookalike.id)).limits.unlimited, false);
  assert.equal(JSON.parse(lookalike.feature_resources_json)[WILD_SHAPE_RESOURCE]?.max, 2);
  const unavailable = await create(1, [F.wildShape]);
  assert.equal((await preview(unavailable.id)).limits.enabled, false);
  assert.ok((await preview(unavailable.id)).forms.every(option => option.issues.includes('missing-feature')));
  for (const id of ['invalid', '99999999']) assert.equal((await req(`/characters/${id}/wild-shape-forms`)).status, 404);
  console.log('Wild Shape catalog API: complete pinned stats, class-level eligibility, seen/cost metadata, level-20 resource fallback, read-only previews and missing characters passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
