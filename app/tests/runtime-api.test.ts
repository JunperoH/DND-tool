import assert from 'node:assert/strict';
import type { CharacterRecord } from '../shared/character-document.js';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:3001/api';
let passed = 0;
let failed = 0;

async function request<T>(path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const response = await fetch(`${BASE}${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() as T };
}

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  FAIL ${name}: ${error instanceof Error ? error.message : error}`);
  }
}

console.log('\n=== Character Runtime Action API ===');

const created = await request<CharacterRecord>('/characters', {
  name: 'Runtime API Test',
  level: 5,
  max_hp: 20,
  current_hp: 12,
  temp_hp: 5,
  hit_dice_used: 2,
  spell_slots_total_json: '[2,1]',
  spell_slots_used_json: '[0,0]',
  computed_snapshot_json: '{"version":2,"pactSlots":2,"pactLevel":2}',
  _inventory: [],
});
assert.equal(created.status, 201);
const id = created.data.id;

await test('HP and death-save commands persist through the single action endpoint', async () => {
  const damaged = await request<CharacterRecord>(`/characters/${id}/actions`, {
    type: 'takeDamage', amount: 8,
  });
  assert.equal(damaged.status, 200);
  assert.equal(damaged.data.temp_hp, 0);
  assert.equal(damaged.data.current_hp, 9);

  await request(`/characters/${id}/actions`, { type: 'takeDamage', amount: 99 });
  const failedSave = await request<CharacterRecord>(`/characters/${id}/actions`, {
    type: 'recordDeathSave', outcome: 'criticalFailure',
  });
  assert.equal(failedSave.data.death_save_failures, 2);
});

await test('spell, hit-die and custom feature resources use the same transaction boundary', async () => {
  await request(`/characters/${id}/actions`, {
    type: 'configureResource', resourceId: 'second-wind', max: 1, reset: 'short',
  });
  await request(`/characters/${id}/actions`, {
    type: 'useFeatureResource', resourceId: 'second-wind',
  });
  await request(`/characters/${id}/actions`, {
    type: 'spendSpellSlot', pool: 'pact',
  });
  const rested = await request<CharacterRecord>(`/characters/${id}/actions`, { type: 'shortRest' });
  assert.equal(rested.status, 200);
  assert.equal(rested.data.pact_slots_used, 0);
  assert.equal(
    JSON.parse(rested.data.feature_resources_json ?? '{}')['second-wind'].used,
    0,
  );
});

await test('currency and custom inventory entries are validated and returned enriched', async () => {
  const money = await request<CharacterRecord>(`/characters/${id}/actions`, {
    type: 'setCurrency', gold: 12, silver: 3, copper: 4,
  });
  assert.deepEqual([money.data.gold, money.data.silver, money.data.copper], [12, 3, 4]);

  const added = await request<CharacterRecord>(`/characters/${id}/actions`, {
    type: 'addInventory', customName: 'Lucky stone', quantity: 2, notes: 'Warm to touch',
  });
  assert.equal(added.data.inventory.at(-1)?.custom_name, 'Lucky stone');
  assert.equal(added.data.inventory.at(-1)?.quantity, 2);
});

await test('custom portraits persist beyond the default JSON body limit', async () => {
  const portrait = `data:image/png;base64,${'A'.repeat(150_000)}`;
  const response = await fetch(`${BASE}/characters/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portrait_data_url: portrait }),
  });
  assert.equal(response.status, 200);
  const updated = await response.json() as CharacterRecord;
  assert.equal(updated.portrait_data_url, portrait);
});

await test('supported overrides apply and reset to the computed default', async () => {
  const overridden = await request<CharacterRecord>(`/characters/${id}/actions`, {
    type: 'setOverride', key: 'armorClass', value: 19,
  });
  assert.equal(JSON.parse(overridden.data.custom_overrides_json ?? '{}').armorClass, 19);
  const reset = await request<CharacterRecord>(`/characters/${id}/actions`, {
    type: 'resetOverride', key: 'armorClass',
  });
  assert.equal('armorClass' in JSON.parse(reset.data.custom_overrides_json ?? '{}'), false);
});

await test('invalid actions return 400 without partially mutating the character', async () => {
  const before = await request<CharacterRecord>(`/characters/${id}`);
  const invalid = await request<{ error: string }>(`/characters/${id}/actions`, {
    type: 'setCurrency', gold: -1, silver: 0, copper: 0,
  });
  assert.equal(invalid.status, 400);
  const invalidDomainAction = await request<{ error: string }>(`/characters/${id}/actions`, {
    type: 'spendSpellSlot', pool: 'regular', level: 3,
  });
  assert.equal(invalidDomainAction.status, 400);
  const after = await request<CharacterRecord>(`/characters/${id}`);
  assert.deepEqual([after.data.gold, after.data.silver, after.data.copper], [
    before.data.gold, before.data.silver, before.data.copper,
  ]);
});

await fetch(`${BASE}/characters/${id}`, { method: 'DELETE' });
console.log(`\nRuntime API results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
