import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import { currentAbilityCheckResult } from '../shared/ability-check-state.js';
import { FLASH_OF_GENIUS } from '../shared/artificer-state.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base = process.env.API_BASE!; if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown, revision?: number) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (r: { combat_state_json: string }) => readCombatState(r.combat_state_json);
async function create(extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Artificer Genius acceptance', race_id: 'human', class_id: 'artificer', level: 7, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":10,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    saving_throw_prof_json: '["con","int"]', skill_prof_json: '["arcana"]',
    _classes: [{ class_id: 'artificer', level: 7 }], _features: [{ feature_id: FLASH_OF_GENIUS, name: 'Flash of Genius' }], ...extra });
  assert.equal(response.status, 201, await response.clone().text()); const id = (await response.json()).id; ids.push(id); return id as number;
}
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: before.revision, selection };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) { const after = await read(id); for (const key of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json']) assert.equal(after[key], before[key], `rollback ${key}`); }
  return { record: await response.json(), command };
}
async function runtime(id: number, action: unknown) { const response = await req(`/characters/${id}/actions`, 'POST', action); assert.equal(response.status, 200, await response.clone().text()); return response.json(); }
async function put(id: number, body: unknown) { const r = await read(id), response = await req(`/characters/${id}`, 'PUT', body, r.revision); assert.equal(response.status, 200, await response.clone().text()); return read(id); }
const start: ClassCombatSelection = {ability: 'roll-ability-check', attribute: 'int', rolls: [10], dc: 18};
const save: ClassCombatSelection = {ability: 'roll-saving-throw', save: 'dex', rolls: [10], dc: 16};
const latest = (record: {combat_state_json: string}) => combat(record).classState.abilityChecks.at(-1)!;
async function afterCheck(id: number): Promise<ClassCombatSelection> {
  const check = latest(await read(id));
  return {ability: 'flash-of-genius-after', stillResolving: true, source: {kind: 'check', checkId: check.id, resultId: currentAbilityCheckResult(check).id}};
}
try {
  const id = await create(), rolled = await action(id, start), original = latest(rolled.record).original;
  const copied = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copied.status, 201); const copy = (await copied.json()).id; ids.push(copy);
  const exported = await (await req(`/characters/${id}/export`)).json(), imported = await req('/characters/import', 'POST', exported); assert.equal(imported.status, 201); const portable = (await imported.json()).id; ids.push(portable);
  const assisted = await action(id, await afterCheck(id)), check = latest(assisted.record);
  assert.deepEqual(check.original, original); assert.equal(check.geniusResult!.total, 18); assert.equal(check.outcome, 'passed');
  assert.equal(combat(assisted.record).history[0].adjustmentOf, original.id); assert.equal(combat(assisted.record).history.find(r => r.id === original.id)!.total, 14);
  assert.equal((await req(`/characters/${id}/actions`, 'POST', assisted.command)).status, 200); assert.equal((await read(id)).revision, assisted.record.revision);
  await action(id, await afterCheck(id), 400);
  for (const clone of [copy, portable]) { const result = await action(clone, await afterCheck(clone)); assert.equal(latest(result.record).geniusResult!.total, 18); }
  const forged = combat(await read(copy)); forged.classState.abilityChecks[0].geniusOpen = true; forged.classState.abilityChecks[0].geniusResult!.total = 999;
  const preserved = await put(copy, {combat_state_json: JSON.stringify(forged)}); assert.equal(latest(preserved).geniusResult!.total, 18); assert.equal(latest(preserved).geniusOpen, false);
  // A new check, save, turn, rest or a character-context edit closes the old window.
  for (const boundary of ['check', 'save', 'turn', 'short', 'long', 'edit']) {
    const actor = await create(); await action(actor, start); const old = await afterCheck(actor);
    if (boundary === 'check') await action(actor, start);
    else if (boundary === 'save') await action(actor, save);
    else if (boundary === 'turn') await action(actor, {ability: 'next-turn'});
    else if (boundary === 'edit') await put(actor, {custom_ability_scores_json: '{"int":20}'});
    else await runtime(actor, {type: boundary === 'short' ? 'shortRest' : 'longRest'});
    await action(actor, old, 400);
  }
  // An unassisted receipt cannot be forged through the general editor.
  const clean = await create(); await action(clean, start); const before = await read(clean), malicious = combat(before);
  malicious.classState.abilityChecks[0].original.total = 999;
  const protectedCheck = await put(clean, {combat_state_json: JSON.stringify(malicious)}); assert.equal(latest(protectedCheck).original.total, 14);
  await action(clean, await afterCheck(clean));
  // Generic self save follows its frozen roll and preserves the original.
  const saver = await create(), saving = await action(saver, save);
  const saveAfter: ClassCombatSelection = {ability: 'flash-of-genius-after', stillResolving: true, source: {kind: 'save', rollId: saving.command.requestId}};
  const revised = await action(saver, saveAfter); assert.equal(combat(revised.record).history[0].total, 16); assert.equal(combat(revised.record).history[0].genius!.outcome, 'passed');
  assert.equal(combat(revised.record).history[1].total, 12); assert.equal(combat(revised.record).history[1].geniusSaveWindow!.open, false);
  await action(saver, saveAfter, 400);
  const lateSave = await create(), pendingSave = await action(lateSave, save);
  await runtime(lateSave, {type: 'longRest'}); await action(lateSave, { ...saveAfter, source: {kind: 'save', rollId: pendingSave.command.requestId}}, 400);
  // Both orderings with Magical Guidance use the latest result and keep one Genius bonus.
  for (const order of ['before', 'after']) {
    const actor = await create({level: 12, _classes: [{class_id: 'artificer', level: 7}, {class_id: 'sorcerer', level: 5}],
      _features: [FLASH_OF_GENIUS, 'font-of-magic', 'tcoe2020--sorcerer-magical-guidance'].map(feature_id => ({feature_id, name: feature_id}))});
    await action(actor, {...start, rolls: [1], dc: 20}); const stale = await afterCheck(actor);
    if (order === 'before') await action(actor, stale);
    const current = latest(await read(actor));
    await action(actor, {ability: 'magical-guidance', checkId: current.id, resultId: currentAbilityCheckResult(current).id, dieIndex: 0, stillResolving: true, roll: 12});
    if (order === 'after') { await action(actor, stale, 400); await action(actor, await afterCheck(actor)); }
    assert.equal(currentAbilityCheckResult(latest(await read(actor))).total, 20); assert.equal(combat(await read(actor)).classState.artificer.geniusUsed, 1);
  }
  // The recorded Hex target can be helped; never substitute the artificer's modifiers or target.
  const hexer = await create({level: 8, _classes: [{class_id: 'artificer', level: 7}, {class_id: 'warlock', level: 1}],
    _spells: [{spell_id: 'hex', spellcasting_source: 'warlock', is_prepared: 1}]});
  const cast = await action(hexer, {ability: 'cast-spell', spellId: 'hex', pool: 'pact', slotLevel: 1, castingClass: 'warlock', targetMark: {target: 'Guard', eligibleCreature: true, hexAbility: 'wis'}});
  const targetCheck = await action(hexer, {ability: 'roll-hex-target-check', castId: cast.command.requestId, target: 'Guard', attribute: 'wis', targetModifier: 3, targetCanCheck: true, rolls: [2, 17], dc: 9});
  assert.equal(latest(targetCheck.record).opportunity, false); assert.ok(latest(targetCheck.record).geniusOpen);
  const targetCommand = await afterCheck(hexer); await action(hexer, targetCommand, 400);
  await action(hexer, {...targetCommand, otherTarget: {distance: 31, visible: true}}, 400);
  const targetResult = await action(hexer, {...targetCommand, otherTarget: {distance: 30, visible: true}});
  assert.equal(latest(targetResult.record).geniusResult!.total, 9); assert.equal(latest(targetResult.record).genius!.target, 'Guard'); assert.equal(latest(targetResult.record).outcome, 'passed');
  assert.equal(targetResult.record.pact_slots_used, cast.record.pact_slots_used);
  console.log('PASS Genius follow-up API: frozen originals, check/save DC updates, Guidance ordering/stale IDs, Hex target range, atomic replay/rejection, copies/import, edit protection and window expiry');
} finally { for (const id of ids) assert.equal((await req(`/characters/${id}`, 'DELETE')).status, 200); }
