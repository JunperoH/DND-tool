import assert from 'node:assert/strict';
import { emptyCombatState } from '../shared/combat.js';
import { newPreset } from '../src/lib/combat-presets.js';
const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
}
try {
  const source = await (await req('/characters', 'POST', { name: 'Combat API', ability_scores_json: '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}' })).json(); ids.push(source.id);
  const state = { ...emptyCombatState(), presets: [{ ...newPreset(), name: 'Saved attack' }] };
  const savedResponse = await req(`/characters/${source.id}`, 'PUT', { combat_state_json: JSON.stringify(state) }, source.revision);
  assert.equal(savedResponse.status, 200);
  const saved = await savedResponse.json();
  assert.deepEqual(JSON.parse(saved.combat_state_json), state);
  assert.equal((await req(`/characters/${source.id}`, 'PUT', { combat_state_json: JSON.stringify(emptyCombatState()) }, source.revision)).status, 409, 'stale changes cannot overwrite rolls');
  const copied = await (await req(`/characters/${source.id}/copy`, 'POST')).json(); ids.push(copied.id);
  assert.deepEqual(JSON.parse(copied.combat_state_json), state);
  const exported = await (await req(`/characters/${source.id}/export`)).json();
  const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id);
  assert.deepEqual(JSON.parse(imported.combat_state_json), state);
  assert.equal((await req(`/characters/${source.id}`, 'PUT', { combat_state_json: JSON.stringify({ ...state, presets: 'bad' }) })).status, 400);
  console.log('PASS combat API: revision conflicts, schema validation, copy and import/export');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
