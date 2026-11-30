import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { desktopCombatView } from '../server/desktop-routes.js';
import type { CharacterRecord } from '../shared/character-document.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
function markPlan(record: CharacterRecord, castId: string) {
  const plan = desktopCombatView(record).casts.find(cast => cast.id === castId);
  assert.ok(plan);
  return plan;
}
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}
async function next(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
const choice = { target: 'Guard', eligibleCreature: true as const, hexAbility: 'wis' as const };

try {
  const response = await req('/characters', 'POST', { name: 'Target mark API acceptance', race_id: 'human', class_id: 'warlock', level: 9,
    max_hp: 60, current_hp: 60, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
    _classes: [{ class_id: 'warlock', level: 9 }], _features: [], _inventory: [{ equipment_id: 'rapier', quantity: 1 }],
    _spells: [{ spell_id: 'hex', spellcasting_source: 'warlock' }],
  });
  await assertHttpStatus(response, 201);
  const id = (await response.json()).id; ids.push(id);
  await action(id, { ability: 'cast-spell', spellId: 'hex', pool: 'pact', slotLevel: 5, targetMark: { target: 'Guard', eligibleCreature: true } }, 400);
  const first = await action(id, { ability: 'cast-spell', spellId: 'hex', pool: 'pact', slotLevel: 5, targetMark: choice });
  const castId = first.command.requestId;
  assert.equal(markPlan(first.record, castId).markActive, true);
  assert.equal(combat(first.record).classState.targetMark?.remainingSeconds, 86400);
  assert.equal(first.record.pact_slots_used, 1);
  const replay = await req(`/characters/${id}/actions`, 'POST', first.command);
  assert.equal(replay.status, 200); assert.equal((await replay.json()).revision, first.record.revision);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...first.command, requestId: crypto.randomUUID() });
  assert.equal(stale.status, 409);
  const attack = await action(id, { ability: 'weapon-roll', weaponId: 'rapier', kind: 'attack', options: {}, context: { attackTarget: { target: 'Guard', creature: true } }, manual: [18] });
  const damage = { ability: 'weapon-roll' as const, weaponId: 'rapier', kind: 'damage' as const, attackId: attack.command.requestId, options: {}, hit: true, context: { attackTarget: { target: 'Guard', creature: true } }, manual: [8, 4] };
  await action(id, { ...damage, context: { attackTarget: { target: 'Other', creature: true } } }, 400);
  await action(id, { ...damage, manual: [8] }, 400);
  const hit = await action(id, damage);
  assert.equal(combat(hit.record).history[0].total, 12);
  assert.equal(combat(hit.record).history[0].markAttack?.mark?.castId, castId);
  assert.equal(hit.record.pact_slots_used, 1);
  assert.equal((await req(`/characters/${id}/actions`, 'POST', hit.command)).status, 200);
  assert.equal((await read(id)).revision, hit.record.revision);
  await action(id, damage, 400);
  await action(id, { ability: 'mark-target-down', castId, target: 'Wrong', actualZeroHp: true }, 400);
  const down = await action(id, { ability: 'mark-target-down', castId, target: 'Guard', actualZeroHp: true });
  assert.equal(markPlan(down.record, castId).canTransferMark, false);
  await action(id, { ability: 'transfer-target-mark', castId, choice: { ...choice, target: 'Other' } }, 400);
  const exported = await (await req(`/characters/${id}/export`)).json();
  const importedResponse = await req('/characters/import', 'POST', exported);
  await assertHttpStatus(importedResponse, 201);
  const imported = (await importedResponse.json()).id; ids.push(imported);
  assert.equal(combat(await read(imported)).classState.targetMark?.state, 'down');
  await next(imported);
  assert.equal(markPlan(await read(imported), castId).canTransferMark, true);
  const transferred = await action(imported, { ability: 'transfer-target-mark', castId, choice: { ...choice, target: 'Other' } });
  assert.equal(transferred.record.pact_slots_used, 1);
  assert.equal(combat(transferred.record).classState.targetMark?.remainingSeconds, 86394);
  assert.equal(combat(transferred.record).classState.targetMark?.target, 'Other');
  assert.equal((await req(`/characters/${imported}/actions`, 'POST', transferred.command)).status, 200);
  assert.equal((await read(imported)).revision, transferred.record.revision);
  const ended = await action(imported, { ability: 'end-target-mark', castId, reason: 'dispelled' });
  assert.equal(markPlan(ended.record, castId).markActive, false);
  assert.equal(markPlan(ended.record, castId).mark?.endedReason, 'dispelled');
  const stopped = await read(imported), edited = combat(stopped);
  edited.concentration = 'hex'; edited.concentrationCastId = castId; edited.classState.targetMark!.state = 'active';
  const update = await req(`/characters/${imported}`, 'PUT', { combat_state_json: JSON.stringify(edited) }, stopped.revision);
  await assertHttpStatus(update, 200);
  assert.equal(combat(await read(imported)).classState.targetMark?.state, 'ended');
  assert.equal(combat(await read(imported)).concentrationCastId, null);
  await action(imported, { ability: 'bind-target-mark', castId, choice }, 400);
  await next(id);
  const paid = await action(id, { ability: 'cast-spell', spellId: 'hex', pool: 'pact', slotLevel: 5 });
  assert.equal(markPlan(paid.record, paid.command.requestId).canBindMark, true);
  const attached = await action(id, { ability: 'bind-target-mark', castId: paid.command.requestId, choice });
  assert.equal(attached.record.pact_slots_used, paid.record.pact_slots_used);
  assert.equal(markPlan(attached.record, paid.command.requestId).canBindMark, false);
  assert.equal(markPlan(attached.record, paid.command.requestId).markActive, true);
  console.log('PASS target mark API: paid pact cast, rollback, replay, stale revision, transfer, import/reload and non-resurrection');
} finally {
  for (const id of ids) assert.equal((await req(`/characters/${id}`, 'DELETE')).status, 200);
}
