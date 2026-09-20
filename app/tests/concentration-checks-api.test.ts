import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(revision ? {'If-Match': String(revision)} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (r: {combat_state_json: string}) => readCombatState(r.combat_state_json);
const persisted = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([key]) => key !== 'derived'));
const checks = (r: {combat_state_json: string}) => combat(r).classState.concentrationChecks;
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = {type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: before.revision, selection};
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) assert.deepEqual(persisted(await read(id)), persisted(before), 'failed command leaves the record unchanged');
  return {record: await response.json(), command};
}
async function put(id: number, body: unknown) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, 200, await response.clone().text()); return read(id);
}
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id), response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) assert.deepEqual(persisted(await read(id)), persisted(before));
  return response.json();
}
async function create() {
  const response = await req('/characters', 'POST', {name: 'Concentration acceptance', race_id: 'human', class_id: 'artificer', level: 9,
    max_hp: 120, current_hp: 120, temp_hp: 10, ability_scores_json: '{"str":10,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    saving_throw_prof_json: '[]', _classes: [{class_id: 'artificer', level: 7}, {class_id: 'warlock', level: 2}],
    _features: [{feature_id: 'artificer--flash-of-genius--lvl7', name: 'Flash of Genius'}], _spells: [{spell_id: 'hex', spellcasting_source: 'warlock'}]});
  assert.equal(response.status, 201, await response.clone().text()); const id = (await response.json()).id as number; ids.push(id);
  const tracked = combat(await read(id)); tracked.turnMode = 'tracked';
  await put(id, {combat_state_json: JSON.stringify(tracked)});
  await action(id, {ability: 'cast-spell', spellId: 'hex', castingClass: 'warlock', pool: 'pact', slotLevel: 1, targetMark: {target: 'Guard', eligibleCreature: true, hexAbility: 'wis'}});
  return id;
}
const damage = (id: number, amount = 30) => action(id, {ability: 'receive-damage', amount});
try {
  const id = await create(), hit = await damage(id), pending = checks(hit.record)[0], cast = combat(hit.record).concentrationCastId;
  assert.equal(pending.damage, 30); assert.equal(pending.dc, 15); assert.equal(hit.record.current_hp, 100); assert.equal(hit.record.temp_hp, 0);
  await runtime(id, {type: 'shortRest'}, 400); await runtime(id, {type: 'longRest'}, 400);
  await action(id, {ability: 'next-turn'}, 400);
  await action(id, {ability: 'roll-concentration-save', checkId: pending.id, rolls: [1, 20]}, 400);
  const rolled = await action(id, {ability: 'roll-concentration-save', checkId: pending.id, rolls: [5]});
  assert.equal(checks(rolled.record)[0].status, 'decision'); assert.equal(combat(rolled.record).classState.targetMark!.state, 'active');
  const original = combat(rolled.record).history[0]; assert.equal(original.total, 11);
  const rescued = await action(id, {ability: 'genius-concentration-save', checkId: pending.id, resultId: original.id, stillResolving: true});
  assert.equal(checks(rescued.record)[0].status, 'passed'); assert.equal(combat(rescued.record).concentrationCastId, cast);
  assert.equal(combat(rescued.record).classState.targetMark!.remainingSeconds, 3600); assert.equal(rescued.record.pact_slots_used, 1);
  assert.equal(combat(rescued.record).classState.artificer.geniusUsed, 1); assert.equal(combat(rescued.record).classState.reactionUsed, true);
  assert.equal(combat(rescued.record).history[0].adjustmentOf, original.id); assert.equal(combat(rescued.record).history[1].total, 11);
  assert.equal((await req(`/characters/${id}/actions`, 'POST', rescued.command)).status, 200);
  assert.equal((await read(id)).revision, rescued.record.revision);
  await action(id, rescued.command.selection, 400);
  const forged = combat(rescued.record); forged.classState.concentrationChecks[0].result!.total = 999;
  forged.history[0].total = 999;
  const protectedRecord = await put(id, {combat_state_json: JSON.stringify(forged)});
  assert.equal(checks(protectedRecord)[0].result!.total, 15); assert.equal(combat(protectedRecord).history[0].total, 15);
  const second = checks((await damage(id)).record).at(-1)!;
  await action(id, {ability: 'roll-concentration-save', checkId: second.id, rolls: [5], genius: true}, 400);
  await action(id, {ability: 'end-concentration-check', checkId: second.id, endConcentration: true});
  assert.equal(combat(await read(id)).classState.targetMark!.state, 'ended'); assert.equal((await read(id)).pact_slots_used, 1);
  await runtime(id, {type: 'longRest'}); assert.equal(combat(await read(id)).classState.artificer.geniusUsed, 0);
  // Separate sources survive reload/export and resolve oldest first. A failed final save ends all linked pending checks.
  const multi = await create(); await damage(multi, 24); const twice = await damage(multi, 40), list = checks(twice.record);
  await action(multi, {ability: 'roll-concentration-save', checkId: list[1].id, rolls: [20]}, 400);
  const exported = await (await req(`/characters/${multi}/export`)).json();
  const imported = await req('/characters/import', 'POST', exported); assert.equal(imported.status, 201); const copy = (await imported.json()).id; ids.push(copy);
  assert.deepEqual(checks(await read(copy)), list);
  await action(copy, {ability: 'roll-concentration-save', checkId: list[0].id, rolls: [1], genius: true});
  const ended = combat(await read(copy)); assert.equal(ended.concentration, ''); assert.equal(ended.classState.targetMark!.state, 'ended');
  assert.deepEqual(ended.classState.concentrationChecks.map(c => c.status), ['failed', 'cancelled']);
  assert.equal(ended.classState.artificer.geniusUsed, 1);
  // Incoming immunity, legacy runtime damage, fatal damage and explicit life edit use the same lifecycle.
  const immune = await create(); await action(immune, {ability: 'receive-damage', amount: 50, immune: true}); assert.equal(checks(await read(immune)).length, 0);
  await runtime(immune, {type: 'takeDamage', amount: 30}); assert.equal(checks(await read(immune))[0].dc, 15);
  await damage(immune, 1000); assert.equal(combat(await read(immune)).concentration, ''); assert.equal(checks(await read(immune))[0].status, 'cancelled');
  const edit = await create(); await damage(edit); await put(edit, {current_hp: 0});
  assert.equal(combat(await read(edit)).concentration, ''); assert.equal(combat(await read(edit)).classState.targetMark!.state, 'ended');
  console.log('PASS concentration API: real Hex lifecycle, temp HP/DC, Genius rescue/end, separate sources, replay/rollback, edit protection, rest, import, zero HP');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
