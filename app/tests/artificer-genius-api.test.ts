import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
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
const self: ClassCombatSelection = { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'roll-ability-check', attribute: 'int', skill: 'arcana', rolls: [10], dc: 20 } };
const save: ClassCombatSelection = { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'roll-saving-throw', save: 'dex', rolls: [10], dc: 15 } };
const other: ClassCombatSelection = { ability: 'flash-of-genius', whenRolling: true, roll: { ability: 'external-check-or-save', kind: 'save', target: 'Ally', distance: 30, visible: true, modifier: 2, rolls: [8, 15], mode: 'advantage', dc: 20, context: 'Ally wisdom save', canRoll: true } };
try {
  const id = await create(); const first = await action(id, self), firstState = combat(first.record);
  assert.equal(firstState.history[0].total, 21); assert.equal(firstState.classState.abilityChecks[0].outcome, 'passed'); assert.equal(firstState.classState.artificer.geniusUsed, 1); assert.ok(firstState.classState.reactionUsed);
  assert.equal((await req(`/characters/${id}/actions`, 'POST', first.command)).status, 200); assert.equal((await read(id)).revision, first.record.revision);
  await action(id, save, 400);
  await runtime(id, { type: 'shortRest' }); assert.equal(combat(await read(id)).classState.artificer.geniusUsed, 1);
  const ownSave = await action(id, save); assert.equal(combat(ownSave.record).history[0].total, 16); assert.equal(combat(ownSave.record).history[0].genius!.outcome, 'passed');
  await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' });
  await action(id, { ...other, roll: { ...other.roll, distance: 31 } }, 400);
  await action(id, { ...other, roll: { ...other.roll, rolls: [20] } }, 400);
  const assisted = await action(id, other); assert.equal(combat(assisted.record).history[0].total, 21); assert.equal(combat(assisted.record).history[0].target, 'Ally');
  // INT and level edits preserve spending rather than granting new uses.
  await put(id, { custom_ability_scores_json: '{"int":12}' }); await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); await action(id, self, 400);
  await put(id, { custom_ability_scores_json: '{"int":18}' }); assert.equal(combat(await read(id)).classState.artificer.geniusUsed, 3); await action(id, self);
  await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); await action(id, self, 400);
  await put(id, { level: 6, _classes: [{ class_id: 'artificer', level: 6 }] }); await action(id, self, 400);
  await put(id, { level: 7, _classes: [{ class_id: 'artificer', level: 7 }] }); await action(id, self, 400);
  const prior = await read(id), edited = combat(prior); edited.classState.artificer.geniusUsed = 0; const adjusted = edited.history.find(r => r.genius)!; adjusted.total = 999;
  const protectedRecord = await put(id, { combat_state_json: JSON.stringify(edited) }); assert.equal(combat(protectedRecord).classState.artificer.geniusUsed, 4); assert.equal(combat(protectedRecord).history.find(r => r.id === adjusted.id)!.total, combat(prior).history.find(r => r.id === adjusted.id)!.total);
  for (const mode of ['copy', 'import']) {
    const response = mode === 'copy' ? await req(`/characters/${id}/copy`, 'POST') : await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json());
    assert.equal(response.status, 201, await response.clone().text()); const copy = (await response.json()).id; ids.push(copy);
    assert.equal(combat(await read(copy)).classState.artificer.geniusUsed, 4); await action(copy, self, 400);
  }
  await runtime(id, { type: 'longRest' }); assert.equal(combat(await read(id)).classState.artificer.geniusUsed, 0); await action(id, self);
  const low = await create({ ability_scores_json: '{"str":10,"dex":14,"con":14,"int":8,"wis":13,"cha":13}' });
  const negative = await action(low, other); assert.equal(combat(negative.record).history[0].total, 16); await runtime(low, { type: 'shortRest' }); await action(low, self, 400);
  const fake = await create({ _features: [{ feature_id: FLASH_OF_GENIUS, name: 'Flash of Genius', is_custom: 1 }] }); await action(fake, self, 400);
  const hybrid = await create({ level: 9, _classes: [{ class_id: 'artificer', level: 7 }, { class_id: 'wizard', level: 2 }] }); await action(hybrid, self);
  const dead = await create({ current_hp: 0 }); await action(dead, self, 400);
  const blind = await create(); await action(blind, { ability: 'apply-self-effect', name: 'Blind', kind: 'other', conditions: ['blinded'] }); await action(blind, other, 400);
  await action(blind, { ...self, roll: { ability: 'roll-ability-check', attribute: 'wis', sightOnly: true, rolls: [10] } }, 400);
  await action(blind, save); // blindness does not prevent helping yourself on this save
  console.log('PASS Artificer Genius API: self check/save and other target, reaction and long-rest uses, exhaustion, negative INT, edit preservation, ownership/multiclass, senses, rollback/replay, protected evidence and portable records');
} finally { for (const id of ids) assert.equal((await req(`/characters/${id}`, 'DELETE')).status, 200); }
