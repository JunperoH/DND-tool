import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision ? {'If-Match': String(revision)} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (r: {combat_state_json: string}) => readCombatState(r.combat_state_json);
const check = (r: {combat_state_json: string}) => combat(r).classState.concentrationChecks.at(-1)!;
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = {type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: before.revision, selection};
  const response = await req(`/characters/${id}/actions`, 'POST', command); assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) { const after = await read(id); for (const key of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp', 'pact_slots_used']) assert.equal(after[key], before[key], `rollback ${key}`); }
  return {record: await response.json(), command};
}
async function runtime(id: number, body: unknown) { const r = await req(`/characters/${id}/actions`, 'POST', body); assert.equal(r.status, 200, await r.clone().text()); return r.json(); }
async function create(method: 'indomitable' | 'diamond-soul', level: number, genius = false, custom = false) {
  const classId = method === 'indomitable' ? 'fighter' : 'monk';
  const response = await req('/characters', 'POST', {name: 'Concentration reroll acceptance', race_id: 'human', class_id: classId, level: level + 1 + (genius ? 7 : 0),
    max_hp: 500, current_hp: 500, ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: classId, level}, {class_id: 'warlock', level: 1}, ...(genius ? [{class_id: 'artificer', level: 7}] : [])],
    _features: [{feature_id: method === 'indomitable' ? 'indomitable-1-use' : method, name: method, is_custom: custom ? 1 : 0}, ...(method === 'diamond-soul' ? [{feature_id: 'ki', name: 'Ki'}] : []), ...(genius ? [{feature_id: 'artificer--flash-of-genius--lvl7', name: 'Flash of Genius'}] : [])],
    _spells: [{spell_id: 'hex', spellcasting_source: 'warlock'}]});
  assert.equal(response.status, 201, await response.clone().text()); const id = (await response.json()).id as number; ids.push(id);
  await action(id, {ability: 'cast-spell', spellId: 'hex', castingClass: 'warlock', pool: 'pact', slotLevel: 1, targetMark: {target: 'Guard', eligibleCreature: true, hexAbility: 'wis'}});
  return id;
}
async function fail(id: number, mode: 'normal' | 'advantage' | 'disadvantage' = 'normal', genius = false) {
  const hit = await action(id, {ability: 'receive-damage', amount: 30}), pending = check(hit.record);
  return action(id, {ability: 'roll-concentration-save', checkId: pending.id, mode, rolls: mode === 'normal' ? [1] : [1, 2], genius});
}
const reroll = (record: {combat_state_json: string}, method: 'indomitable' | 'diamond-soul', roll = 20): ClassCombatSelection => ({ability: 'reroll-concentration-save', checkId: check(record).id, resultId: check(record).result!.id, method, roll, acceptNewResult: true});
try {
  // Both Genius orderings propagate the same save to the actual Hex session.
  for (const first of ['genius', 'reroll']) {
    const id = await create('indomitable', 9, true), failed = await fail(id, 'normal', first === 'genius');
    assert.equal(check(failed.record).status, 'decision'); const original = combat(failed.record).history[0];
    const newRoll = await action(id, reroll(failed.record, 'indomitable', 3));
    let final = newRoll.record;
    if (first === 'reroll') final = (await action(id, {ability: 'genius-concentration-save', checkId: check(final).id, resultId: check(final).result!.id, stillResolving: true})).record;
    assert.equal(check(final).status, 'passed'); assert.equal(check(final).result!.total, 15);
    assert.equal(combat(final).classState.targetMark!.state, 'active'); assert.equal(combat(final).classState.targetMark!.remainingSeconds, 3600);
    assert.equal(combat(final).classState.artificer.geniusUsed, 1); assert.equal(JSON.parse(final.feature_resources_json)['rule:fighter:indomitable'].used, 1);
    assert.deepEqual(combat(final).history.find(r => r.id === original.id), original);
    assert.equal((await req(`/characters/${id}/actions`, 'POST', newRoll.command)).status, 200);
    await action(id, newRoll.command.selection, 400);
  }
  // Actual Fighter thresholds, once-per-save and exhausted-use refusal; short rest does not refund.
  for (const [level, limit] of [[9, 1], [13, 2], [17, 3]]) {
    const id = await create('indomitable', level);
    for (let n = 0; n < limit; n++) { const failed = await fail(id); await action(id, reroll(failed.record, 'indomitable')); }
    const exhausted = await fail(id); await action(id, reroll(exhausted.record, 'indomitable'), 400);
    await action(id, {ability: 'end-concentration-check', checkId: check(exhausted.record).id, endConcentration: true});
    const short = await runtime(id, {type: 'shortRest'}); assert.equal(JSON.parse(short.feature_resources_json)['rule:fighter:indomitable'].used, limit);
    const long = await runtime(id, {type: 'longRest'}); assert.equal(JSON.parse(long.feature_resources_json)['rule:fighter:indomitable'].used, 0);
  }
  for (const [method, level, custom] of [['indomitable', 8, false], ['diamond-soul', 13, false], ['indomitable', 9, true]] as const) {
    const id = await create(method, level, false, custom), failed = await fail(id); await action(id, reroll(failed.record, method), 400);
  }
  // Diamond Soul retains the untouched original die. Invalid index and stale result cannot spend ki.
  const monk = await create('diamond-soul', 14), failed = await fail(monk, 'advantage');
  const wrong = reroll(failed.record, 'diamond-soul'); await action(monk, {...wrong, resultId: crypto.randomUUID()}, 400);
  const exported = await (await req(`/characters/${monk}/export`)).json(), imported = await req('/characters/import', 'POST', exported);
  assert.equal(imported.status, 201); const copy = (await imported.json()).id; ids.push(copy);
  const success = await action(copy, {...reroll(await read(copy), 'diamond-soul'), dieIndex: 1});
  assert.deepEqual(check(success.record).result!.dice, [1, 20]); assert.equal(check(success.record).status, 'passed');
  assert.equal(JSON.parse(success.record.feature_resources_json)['rule:monk:ki'].used, 1);
  assert.equal(combat(success.record).classState.reactionUsed, false, 'Diamond Soul does not consume a reaction');
  const disadvantage = await fail(copy, 'disadvantage'), replaced = await action(copy, reroll(disadvantage.record, 'diamond-soul'));
  assert.deepEqual(check(replaced.record).result!.dice, [20, 2]); assert.equal(check(replaced.record).status, 'decision');
  await action(copy, reroll(replaced.record, 'diamond-soul'), 400);
  await action(copy, {ability: 'end-concentration-check', checkId: check(replaced.record).id, endConcentration: true});
  const rest = await runtime(copy, {type: 'shortRest'}); assert.equal(JSON.parse(rest.feature_resources_json)['rule:monk:ki'].used, 0);
  await action(monk, reroll(await read(monk), 'diamond-soul'));
  const single = await fail(monk); await action(monk, {...reroll(single.record, 'diamond-soul'), dieIndex: 1}, 400);
  await runtime(monk, {type: 'useFeatureResource', resourceId: 'rule:monk:ki', amount: 13}); await action(monk, reroll(single.record, 'diamond-soul'), 400);
  console.log('PASS concentration reroll API: actual Hex/Genius both orders, fighter thresholds and rests, monk die retention/ki, spent-resource and feature gates, identity rollback, replay and import');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
