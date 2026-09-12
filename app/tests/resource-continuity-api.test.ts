import assert from 'node:assert/strict';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision ? {'If-Match': String(revision)} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const pool = (r: {feature_resources_json: string}, key = 'rule:fighter:indomitable') => JSON.parse(r.feature_resources_json)[key];
async function put(id: number, body: unknown, status = 200, revision?: number) {
  const before = await read(id), r = await req(`/characters/${id}`, 'PUT', body, revision ?? before.revision); assert.equal(r.status, status, await r.clone().text());
  if (status !== 200) assert.equal((await read(id)).feature_resources_json, before.feature_resources_json);
  return read(id);
}
async function action(id: number, body: unknown, status = 200) {
  const before = await read(id), r = await req(`/characters/${id}/actions`, 'POST', body); assert.equal(r.status, status, await r.clone().text());
  if (status !== 200) {const after = await read(id); for (const key of ['revision', 'feature_resources_json']) assert.equal(after[key], before[key]);}
  return r.json();
}
async function create(cls: string, level: number, features: string[]) {
  const r = await req('/characters', 'POST', {name: 'Resource continuity acceptance', class_id: cls, race_id: 'human', level, max_hp: 100, current_hp: 100,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":14,"wis":14,"cha":18}', _classes: [{class_id: cls, level}], _features: features.map(feature_id => ({feature_id, name: feature_id}))});
  assert.equal(r.status, 201, await r.clone().text()); const id = (await r.json()).id as number; ids.push(id); return id;
}
const fighter = (level: number) => ({level, _classes: [{class_id: 'fighter', level}], _features: level >= 9 ? [{feature_id: level >= 17 ? 'indomitable-3-uses' : 'indomitable-1-use', name: 'Indomitable'}] : []});
try {
  const id = await create('fighter', 17, ['indomitable-3-uses']);
  await action(id, {type: 'useFeatureResource', resourceId: 'rule:fighter:indomitable', amount: 3});
  const lowered = await put(id, fighter(9)); assert.equal(pool(lowered).max, 1); assert.equal(pool(lowered).used, 3);
  await action(id, {type: 'useFeatureResource', resourceId: 'rule:fighter:indomitable'}, 400);
  // Persisted over-capacity rule pools are valid in full document edits, copies and portable imports.
  const echoed = await put(id, {feature_resources_json: lowered.feature_resources_json}); assert.equal(pool(echoed).used, 3);
  const copied = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201); const copy = (await copied.json()).id; ids.push(copy);
  const exported = await (await req(`/characters/${id}/export`)).json(), imported = await req('/characters/import', 'POST', exported); assert.equal(imported.status, 201, await imported.clone().text()); const portable = (await imported.json()).id; ids.push(portable);
  for (const other of [copy, portable]) {const restored = await put(other, fighter(17)); assert.equal(pool(restored).used, 3); assert.equal(pool(restored).max, 3);}
  const removed = await put(id, fighter(8)); assert.equal(pool(removed).inactive, true); assert.equal(pool(removed).max, 0); assert.equal(pool(removed).used, 3);
  await action(id, {type: 'useFeatureResource', resourceId: 'rule:fighter:indomitable'}, 400);
  const short = await action(id, {type: 'shortRest'}); assert.equal(pool(short).used, 3);
  const restored = await put(id, fighter(17)); assert.equal(pool(restored).inactive, undefined); assert.equal(pool(restored).used, 3);
  await put(id, fighter(8)); await action(id, {type: 'longRest'}); assert.equal(pool(await put(id, fighter(17))).used, 0);
  const stale = (await read(id)).revision; await put(id, {notes: 'new revision'}); await put(id, fighter(9), 409, stale);
  // Both capacity-by-ability and removal of just the feature retain actual spending.
  const bard = await create('bard', 3, ['bardic-inspiration-d6']), key = 'rule:bard:bardic-inspiration';
  await action(bard, {type: 'useFeatureResource', resourceId: key, amount: 4});
  assert.equal(pool(await put(bard, {custom_ability_scores_json: '{"cha":12}'}), key).used, 4);
  await put(bard, {_features: []}); assert.equal(pool(await read(bard), key).inactive, true);
  await action(bard, {type: 'shortRest'}); assert.equal(pool(await read(bard), key).used, 4);
  const back = await put(bard, {custom_ability_scores_json: null, _features: [{feature_id: 'bardic-inspiration-d6', name: 'Bardic Inspiration'}]}); assert.equal(pool(back, key).used, 4); assert.equal(pool(back, key).max, 4);
  // Short-rest pools recover even while temporarily unavailable; a partial explicit return remains exact.
  const monk = await create('monk', 14, ['ki']); await action(monk, {type: 'useFeatureResource', resourceId: 'rule:monk:ki', amount: 12});
  const resized = await put(monk, {level: 2, _classes: [{class_id: 'monk', level: 2}]}); assert.equal(pool(resized, 'rule:monk:ki').used, 12);
  await action(monk, {type: 'returnFeatureResource', resourceId: 'rule:monk:ki', amount: 2}); assert.equal(pool(await read(monk), 'rule:monk:ki').used, 10);
  await put(monk, {_features: []}); await action(monk, {type: 'shortRest'});
  assert.equal(pool(await put(monk, {level: 14, _classes: [{class_id: 'monk', level: 14}], _features: [{feature_id: 'ki', name: 'Ki'}]}), 'rule:monk:ki').used, 0);
  console.log('PASS resource continuity API: level and ability capacity changes, source removal/restore, unavailable gates, exact manual return, correct rests, over-capacity edit/copy/import and stale rollback');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
