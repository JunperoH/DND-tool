import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DRUID_FEATURES } from '../shared/wild-shape-forms.js';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision ? {'If-Match': String(revision)} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const pools = (r: {hit_dice_pools_json: string}) => JSON.parse(r.hit_dice_pools_json);
async function put(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body, (await read(id)).revision); assert.equal(r.status, 200, await r.clone().text()); return read(id);}
async function action(id: number, body: unknown, status = 200) {
  const before = await read(id), r = await req(`/characters/${id}/actions`, 'POST', body); assert.equal(r.status, status, await r.clone().text());
  if (status !== 200) {const after = await read(id); for (const key of ['revision', 'current_hp', 'hit_dice_used', 'hit_dice_pools_json', 'combat_state_json']) assert.equal(after[key], before[key], key);}
  return r.json();
}
async function create(extra: Record<string, unknown> = {}) {
  const r = await req('/characters', 'POST', {name: 'Hit Dice continuity acceptance', class_id: 'fighter', race_id: 'human', level: 17, max_hp: 100, current_hp: 1,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":14,"wis":14,"cha":14}', _classes: [{class_id: 'fighter', level: 17}], ...extra});
  assert.equal(r.status, 201, await r.clone().text()); const id = (await r.json()).id as number; ids.push(id); return id;
}
const classes = (...rows: [string, number][]) => ({class_id: rows[0][0], level: rows.reduce((s, [, n]) => s + n, 0), _classes: rows.map(([class_id, level]) => ({class_id, level}))});
try {
  const id = await create();
  for (let i = 0; i < 15; i++) await action(id, {type: 'spendHitDie', classId: 'fighter', roll: 1});
  assert.equal((await read(id)).current_hp, 46);
  const lowered = await put(id, classes(['fighter', 9])); assert.equal(pools(lowered).fighter.used, 15); assert.equal(lowered.hit_dice_used, 15);
  await action(id, {type: 'spendHitDie', classId: 'fighter', roll: 1}, 400);
  await put(id, {hit_dice_pools_json: lowered.hit_dice_pools_json});
  const copyResponse = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copyResponse.status, 201); const copy = (await copyResponse.json()).id; ids.push(copy);
  const exported = await (await req(`/characters/${id}/export`)).json(), imported = await req('/characters/import', 'POST', exported); assert.equal(imported.status, 201, await imported.clone().text()); const portable = (await imported.json()).id; ids.push(portable);
  for (const other of [copy, portable]) {const restored = await put(other, classes(['fighter', 17])); assert.equal(pools(restored).fighter.used, 15); assert.equal(restored.hit_dice_used, 15);}
  const mixed = await put(id, classes(['fighter', 1], ['wizard', 1])); assert.equal(pools(mixed).fighter.used, 15); assert.equal(pools(mixed).wizard.used, 0);
  const spend = {type: 'spendHitDie', classId: 'wizard', roll: 4, requestId: randomUUID(), expectedRevision: mixed.revision};
  const paid = await action(id, spend); assert.equal(paid.hit_dice_used, 16); assert.equal(pools(paid).wizard.used, 1);
  const history = JSON.parse(paid.combat_state_json).history[0]; assert.equal(history.formula, '1d6 + 2'); assert.equal(history.total, 6);
  assert.deepEqual((await action(id, spend)).revision, paid.revision, 'replay neither spends nor appends history');
  await action(id, {...spend, requestId: randomUUID()}, 409);
  const removed = await put(id, classes(['wizard', 1])); assert.equal(pools(removed).fighter.inactive, true); assert.equal(pools(removed).fighter.used, 15); assert.equal(pools(removed).wizard.used, 1);
  await action(id, {type: 'spendHitDie', classId: 'fighter', roll: 1}, 400);
  await action(id, {type: 'longRest', recoverHitDice: {fighter: 2}}, 400);
  const short = await action(id, {type: 'shortRest'}); assert.equal(short.hit_dice_used, 16);
  const rest = {type: 'longRest', recoverHitDice: {fighter: 1}, requestId: randomUUID(), expectedRevision: short.revision};
  const recovered = await action(id, rest); assert.equal(recovered.hit_dice_used, 15); assert.equal(pools(recovered).fighter.used, 14); assert.equal(pools(recovered).wizard.used, 1);
  assert.match(JSON.parse(recovered.combat_state_json).classState.events[0].summaryEn, /Recovered 1 Hit Dice \(d10 × 1\)/);
  const replay = await action(id, rest); assert.equal(replay.revision, recovered.revision); assert.equal(replay.combat_state_json, recovered.combat_state_json);
  await action(id, {...rest, requestId: randomUUID()}, 409);
  await action(id, {type: 'longRest', requestId: randomUUID()}, 400);
  const restored = await put(id, classes(['fighter', 17])); assert.equal(pools(restored).fighter.used, 14); assert.equal(pools(restored).wizard.inactive, true);
  // An empty serialized pool is legacy data, not an extra copy of the aggregate.
  const legacy = await create({hit_dice_used: 15, hit_dice_pools_json: '{}'}); assert.equal((await read(legacy)).hit_dice_used, 15); assert.equal(pools(await read(legacy)).fighter.used, 15);
  const unknown = await create({...classes(['fighter', 1], ['wizard', 1]), hit_dice_used: 18, hit_dice_pools_json: JSON.stringify({fighter: {die: 10, total: 1, used: 15}, wizard: {die: 6, total: 1, used: 0}})});
  await action(unknown, {type: 'allocateHitDice', used: {fighter: 14, wizard: 4}}, 400);
  const assigned = await action(unknown, {type: 'allocateHitDice', used: {fighter: 17, wizard: 1}}); assert.equal(assigned.hit_dice_used, 18);
  const druid = await create({hit_dice_used: 15});
  await put(druid, {...classes(['druid', 2]), _features: [{feature_id: DRUID_FEATURES.wildShape, name: 'Wild Shape'}]});
  const body = await read(druid);
  await action(druid, {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: body.revision,
    selection: {ability: 'wild-shape', formId: 'wolf', timing: 'action', seen: true, mergeEquipment: true}});
  await action(druid, {type: 'takeDamage', amount: 5});
  const inForm = await action(druid, {type: 'spendHitDie', classId: 'wild-shape:wolf', roll: 3});
  assert.equal(inForm.hit_dice_used, 15); assert.equal(pools(inForm).fighter.used, 15);
  assert.equal(JSON.parse(inForm.combat_state_json).classState.druid.shape.hitDiceUsed, 1);
  const afterForm = await action(druid, {type: 'longRest', recoverHitDice: {fighter: 1}});
  assert.equal(JSON.parse(afterForm.combat_state_json).classState.druid.shape, null);
  assert.equal(afterForm.hit_dice_used, 14); assert.equal(pools(afterForm).fighter.used, 14); assert.equal(pools(afterForm).druid.used, 0);
  // Concurrent replay must be recognized before rejecting an older derived snapshot.
  const repeated = {type: 'longRest', recoverHitDice: {fighter: 1}, requestId: randomUUID(), expectedRevision: afterForm.revision};
  const responses = await Promise.all(Array.from({length: 4}, () => req(`/characters/${druid}/actions`, 'POST', repeated)));
  for (const response of responses) assert.equal(response.status, 200, await response.clone().text());
  const once = await read(druid); assert.equal(once.revision, afterForm.revision + 1); assert.equal(once.hit_dice_used, 13);
  console.log('PASS Hit Dice API: actual spending, level/multiclass changes, removal and restoration, empty legacy pools, partial allocation, copy/import, history, exact recovery, replay and stale/invalid rollback');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
