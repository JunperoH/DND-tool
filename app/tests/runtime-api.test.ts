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

  await request(`/characters/${id}/actions`, { type: 'takeDamage', amount: 9 });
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

await test('stable/dead states survive reload, copy and portable import, with explicit revival', async () => {
  const created = await request<CharacterRecord>('/characters', { name: 'Life state', max_hp: 12, current_hp: 6 });
  const lifeId = created.data.id;
  const cleanup = [lifeId];
  try {
    let result = await request<CharacterRecord>(`/characters/${lifeId}/actions`, { type: 'takeDamage', amount: 6 });
    assert.equal(result.data.life_status, 'dying');
    for (let count = 0; count < 3; count++) result = await request<CharacterRecord>(`/characters/${lifeId}/actions`, { type: 'recordDeathSave', outcome: 'success' });
    assert.equal(result.data.life_status, 'stable');
    assert.equal(result.data.death_save_successes, 0);
    const invalid = await request(`/characters/${lifeId}/actions`, { type: 'recordDeathSave', outcome: 'success' });
    assert.equal(invalid.status, 400);
    assert.equal((await request<CharacterRecord>(`/characters/${lifeId}`)).data.life_status, 'stable');
    const copy = await request<CharacterRecord>(`/characters/${lifeId}/copy`, {});
    cleanup.push(copy.data.id);
    assert.equal(copy.data.life_status, 'stable');
    const exported = await request(`/characters/${lifeId}/export`);
    const imported = await request<CharacterRecord>('/characters/import', exported.data);
    assert.equal(imported.status, 201);
    cleanup.push(imported.data.id);
    assert.equal(imported.data.life_status, 'stable');
    result = await request<CharacterRecord>(`/characters/${lifeId}/actions`, { type: 'takeDamage', amount: 1, critical: true });
    assert.equal(result.data.death_save_failures, 2);
    result = await request<CharacterRecord>(`/characters/${lifeId}/actions`, { type: 'recordDeathSave', outcome: 'failure' });
    assert.equal(result.data.life_status, 'dead');
    assert.equal((await request(`/characters/${lifeId}/actions`, { type: 'heal', amount: 10 })).status, 400);
    assert.equal((await request(`/characters/${lifeId}/actions`, { type: 'longRest' })).status, 400);
    result = await request<CharacterRecord>(`/characters/${lifeId}/actions`, { type: 'revive', hitPoints: 1 });
    assert.equal(result.data.life_status, 'alive');
    assert.equal(result.data.current_hp, 1);
    assert.equal(result.data.death_save_failures, 0);
    result = await request<CharacterRecord>(`/characters/${lifeId}/actions`, { type: 'spendHitDie', healing: 0 });
    assert.equal(result.status, 200);
    assert.equal(result.data.current_hp, 1);
    assert.equal(result.data.hit_dice_used, 1);
  } finally {
    for (const cleanupId of cleanup) await fetch(`${BASE}/characters/${cleanupId}`, { method: 'DELETE' });
  }
});

await test('malformed nested JSON and unknown future versions are rejected on import', async () => {
  for (const fields of [
    { spell_slots_total_json: '{}' },
    { spell_slots_used_json: '[1,-1]' },
    { feature_resources_json: '{"bad":{"max":1,"used":2,"reset":"long"}}' },
    { input_json: '{"version":2,"classes":{}}' },
    { input_json: '{"version":2,"classes":[{"classId":"fighter","level":3,"hitDieRolls":{}}]}' },
    { input_json: '{"version":2,"customBackground":{"skillProficiencies":{}}}' },
    { computed_snapshot_json: '{"spellSlots":{}}' },
    { computed_snapshot_json: '{"weaponAttacks":{"length":1}}' },
    { skill_prof_json: '{}' },
    { custom_overrides_json: '{"armorClass":"twenty"}' },
    { data_version: 3 },
  ]) {
    const rejected = await request('/characters/import', {
      format: 'dnd5e-character', version: 2, character: { name: 'Invalid', ...fields },
    });
    assert.equal(rejected.status, 400, JSON.stringify(fields));
  }
});
await test('mixed Hit Dice, automatic resources, refunds and rest allocations persist atomically', async () => {
  const created = await request<CharacterRecord>('/characters', {
    name: 'Mixed rest', level: 5, max_hp: 30, current_hp: 10, hit_dice_used: 2,
    ability_scores_json: '{"str":10,"dex":10,"con":8,"int":10,"wis":10,"cha":10}',
    spell_slots_total_json: '[3]', spell_slots_used_json: '[1]',
    _classes: [{ class_id: 'fighter', level: 3 }, { class_id: 'wizard', level: 2 }],
    _features: [{ feature_id: 'second-wind', name: 'Second Wind', source_type: 'class' }],
  });
  assert.equal(created.status, 201);
  const mixedId = created.data.id;
  const cleanup = [mixedId];
  const action = (body: unknown) => request<CharacterRecord>(`/characters/${mixedId}/actions`, body);
  try {
    assert.equal(JSON.parse(created.data.feature_resources_json ?? '{}')['rule:fighter:second-wind'].max, 1);
    assert.equal((await action({ type: 'spendHitDie', classId: 'wizard', roll: 1 })).status, 400);
    assert.equal((await action({ type: 'allocateHitDice', used: { fighter: 1, wizard: 1 } })).status, 200);
    const spent = await action({ type: 'spendHitDie', classId: 'wizard', roll: 1 });
    assert.equal(spent.status, 200);
    assert.equal(spent.data.current_hp, 10);
    assert.equal(JSON.parse(spent.data.hit_dice_pools_json ?? '{}').wizard.used, 2);
    assert.equal((await action({ type: 'returnSpellSlot', pool: 'regular', level: 1 })).status, 200);
    assert.equal((await action({ type: 'returnSpellSlot', pool: 'regular', level: 1 })).status, 400);
    assert.equal((await action({ type: 'useFeatureResource', resourceId: 'rule:fighter:second-wind' })).status, 200);
    assert.equal((await action({ type: 'returnFeatureResource', resourceId: 'rule:fighter:second-wind' })).status, 200);
    const before = (await request<CharacterRecord>(`/characters/${mixedId}`)).data;
    assert.equal((await action({ type: 'longRest', recoverHitDice: { fighter: 1, wizard: 2 } })).status, 400);
    const unchanged = (await request<CharacterRecord>(`/characters/${mixedId}`)).data;
    assert.equal(unchanged.current_hp, before.current_hp);
    assert.equal(unchanged.hit_dice_pools_json, before.hit_dice_pools_json);
    const rested = await action({ type: 'longRest', recoverHitDice: { wizard: 2 } });
    assert.equal(rested.status, 200);
    assert.equal(rested.data.hit_dice_used, 1);
    assert.equal(JSON.parse(rested.data.hit_dice_pools_json ?? '{}').fighter.used, 1);
    const exported = await request(`/characters/${mixedId}/export`);
    const imported = await request<CharacterRecord>('/characters/import', exported.data);
    assert.equal(imported.status, 201);
    cleanup.push(imported.data.id);
    assert.equal(imported.data.hit_dice_pools_json, rested.data.hit_dice_pools_json);
    const downgrade = await fetch(`${BASE}/characters/${mixedId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: 2, _classes: [{ class_id: 'wizard', level: 2 }] }) });
    assert.equal(downgrade.status, 200);
    const lower = await downgrade.json() as CharacterRecord;
    assert.equal(lower.hit_dice_used, 1, 'removing a class preserves spent dice until their normal recovery');
    assert.equal(JSON.parse(lower.hit_dice_pools_json!).fighter.inactive, true, 'removed class spending remains in an inactive pool');
    assert.equal((await action({ type: 'spendHitDie', classId: 'wizard', roll: 2 })).status, 200);
  } finally {
    for (const cleanupId of cleanup) await fetch(`${BASE}/characters/${cleanupId}`, { method: 'DELETE' });
  }
});
await test('inventory edits preserve distinct rows and weight; currency expenses are atomic', async () => {
  const created = await request<CharacterRecord>('/characters', { name: 'Inventory session', gold: 1 });
  const owner = created.data.id;
  const others: number[] = [];
  const action = (body: unknown) => request<CharacterRecord>(`/characters/${owner}/actions`, body);
  try {
    const spent = await action({ type: 'adjustCurrency', direction: 'expense', gold: 0, silver: 7, copper: 0 });
    assert.equal(spent.status, 200);
    assert.deepEqual([spent.data.gold, spent.data.silver, spent.data.copper], [0, 3, 0]);
    assert.equal((await action({ type: 'adjustCurrency', direction: 'expense', gold: 0, silver: 4, copper: 0 })).status, 400);
    assert.equal((await action({ type: 'adjustCurrency', direction: 'income', gold: Number.MAX_SAFE_INTEGER, silver: 0, copper: 0 })).status, 400);
    assert.equal((await request<CharacterRecord>(`/characters/${owner}`)).data.silver, 3);
    const first = await action({ type: 'addInventory', customName: 'Stone', customWeight: 1.5, quantity: 2, notes: 'First' });
    assert.equal(first.status, 200);
    const itemId = first.data.inventory[0].id;
    const second = await action({ type: 'addInventory', customName: 'Stone', customWeight: 4, quantity: 1, notes: 'Second' });
    assert.equal(second.data.inventory.length, 2);
    assert.equal((await action({ type: 'updateInventory', itemId, customWeight: -1 })).status, 400);
    const edited = await action({ type: 'updateInventory', itemId, customName: 'Weightless stone', customWeight: 0, quantity: 3, notes: 'Changed' });
    assert.equal(edited.data.inventory[0].custom_weight, 0);
    assert.equal(edited.data.inventory[1].notes, 'Second');
    assert.equal(edited.data.silver, 3, 'inventory does not spend currency');
    const exported = await request(`/characters/${owner}/export`);
    const imported = await request<CharacterRecord>('/characters/import', exported.data);
    assert.equal(imported.status, 201);
    others.push(imported.data.id);
    assert.equal(imported.data.inventory[0].custom_weight, 0);
    assert.equal(imported.data.inventory[0].quantity, 3);
    assert.equal((await request(`/characters/${imported.data.id}/actions`, { type: 'removeInventory', itemId })).status, 400);
  } finally {
    for (const id of [owner, ...others]) await fetch(`${BASE}/characters/${id}`, { method: 'DELETE' });
  }
});
await test('armor defaults recompute and stale character edits are rejected', async () => {
  const created = await request<CharacterRecord>('/characters', {
    name: 'Live rules', race_id: 'human', class_id: 'fighter', level: 1, max_hp: 10, current_hp: 8,
    ability_scores_json: '{"str":10,"dex":14,"con":10,"int":10,"wis":10,"cha":10}',
    _classes: [{ class_id: 'fighter', level: 1 }],
    _inventory: [{ equipment_id: 'chain-mail', quantity: 1, is_equipped: 1 }, { equipment_id: 'leather-armor', quantity: 1, is_equipped: 0 }],
  });
  const id = created.data.id;
  try {
    assert.equal(created.data.derived?.snapshot.speed, 20);
    const equipped = await request<CharacterRecord>(`/characters/${id}/actions`, { type: 'updateInventory', itemId: created.data.inventory[1].id, isEquipped: true });
    assert.equal(equipped.data.inventory[0].is_equipped, 0);
    assert.equal(equipped.data.derived?.snapshot.speed, 30);
    assert.equal(equipped.data.derived?.defaults.armorClass, 13);
    const stale = await fetch(`${BASE}/characters/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(created.data.revision) }, body: JSON.stringify({ name: 'Stale edit' }) });
    assert.equal(stale.status, 409);
    assert.equal((await request<CharacterRecord>(`/characters/${id}`)).data.name, 'Live rules');
    const valid = await fetch(`${BASE}/characters/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': String(equipped.data.revision), 'If-Unmodified-Build': String(equipped.data.build_revision) }, body: JSON.stringify({ name: 'Updated', input_json: '{"version":2}' }) });
    assert.equal(valid.status, 200);
    const after = await valid.json() as CharacterRecord;
    assert.equal(after.build_revision, (equipped.data.build_revision ?? 0) + 1);
  } finally { await fetch(`${BASE}/characters/${id}`, { method: 'DELETE' }); }
});
await test('live rules apply dwarf and monk equipment conditions and proficiency overrides', async () => {
  const ids: number[] = [];
  const make = async (race: string, cls: string, level: number, extra: object = {}) => {
    const result = await request<CharacterRecord>('/characters', { name: 'Derived test', race_id: race, class_id: cls, level,
      ability_scores_json: '{"str":10,"dex":14,"con":12,"int":14,"wis":16,"cha":14}',
      _classes: [{ class_id: cls, level }], ...extra });
    assert.equal(result.status, 201); ids.push(result.data.id); return result.data;
  };
  const act = (id: number, body: unknown) => request<CharacterRecord>(`/characters/${id}/actions`, body);
  try {
    const dwarf = await make('dwarf', 'fighter', 1, { _inventory: [{ equipment_id: 'chain-mail', quantity: 1, is_equipped: 1 }] });
    assert.equal(dwarf.derived?.snapshot.speed, 25);
    const monk = await make('human', 'monk', 2, { _inventory: [{ equipment_id: 'shield', quantity: 1, is_equipped: 0 }] });
    assert.equal(monk.derived?.defaults.armorClass, 15);
    const shielded = await act(monk.id, { type: 'updateInventory', itemId: monk.inventory[0].id, isEquipped: true });
    assert.equal(shielded.data.derived?.defaults.armorClass, 14);
    await act(monk.id, { type: 'setOverride', key: 'armorClass', value: 20 });
    const unshielded = await act(monk.id, { type: 'updateInventory', itemId: monk.inventory[0].id, isEquipped: false });
    assert.equal(unshielded.data.derived?.defaults.armorClass, 15);
    assert.equal(unshielded.data.derived?.snapshot.armorClass, 20);
    const reset = await act(monk.id, { type: 'resetOverride', key: 'armorClass' });
    assert.equal(reset.data.derived?.snapshot.armorClass, 15);
    const bard = await make('human', 'bard', 5, { skill_prof_json: '["persuasion"]', _rule_choices: [{ choice_id: 'bard-expertise', option_type: 'skill_expertise', option_id: 'persuasion', owner_type: 'class_feature', owner_id: 'bard-expertise', class_id: 'bard', level: 3 }] });
    assert.equal(bard.derived?.snapshot.skillBonuses.arcana, 3);
    const proficient = await act(bard.id, { type: 'setOverride', key: 'proficiencyBonus', value: 4 });
    assert.equal(proficient.data.derived?.defaults.proficiencyBonus, 3);
    assert.equal(proficient.data.derived?.snapshot.proficiencyBonus, 4);
    assert.equal(proficient.data.derived?.snapshot.skillBonuses.arcana, 4);
    assert.equal(proficient.data.derived?.snapshot.skillBonuses.persuasion, 10);
    const legacyPB = await make('human', 'wizard', 2, { custom_proficiency_bonus: 4, _classes: [{ class_id: 'wizard', level: 1 }, { class_id: 'cleric', level: 1 }] });
    const resetPB = await act(legacyPB.id, { type: 'resetOverride', key: 'proficiencyBonus' });
    assert.equal(resetPB.data.custom_proficiency_bonus, null);
    assert.equal(resetPB.data.derived?.snapshot.proficiencyBonus, 2);
    assert.deepEqual(resetPB.data.derived?.snapshot.spellcastingStats?.map((entry) => [entry.classId, entry.attackBonus, entry.saveDC]), [['wizard', 4, 12], ['cleric', 5, 13]]);
    const addOldArmor = await request(`/characters/${dwarf.id}/inventory`, { equipment_id: 'leather-armor', is_equipped: 1 });
    assert.equal(addOldArmor.status, 201);
    const armorAfter = await request<CharacterRecord>(`/characters/${dwarf.id}`);
    assert.equal(armorAfter.data.inventory.filter((item) => item.is_equipped).length, 1);
    const defense = await make('human', 'fighter', 1, { _rule_choices: [{ choice_id: 'choice--core--fighter-fighting-style--1', option_type: 'class_feature', option_id: 'fighter-fighting-style-defense', owner_type: 'class_feature', owner_id: 'fighter-fighting-style', class_id: 'fighter', level: 1 }], _inventory: [{ equipment_id: 'leather-armor', quantity: 1, is_equipped: 1 }] });
    assert.equal(defense.derived?.defaults.armorClass, 14);
    const noArmor = await act(defense.id, { type: 'updateInventory', itemId: defense.inventory[0].id, isEquipped: false });
    assert.equal(noArmor.data.derived?.defaults.armorClass, 12);
  } finally { for (const id of ids) await fetch(`${BASE}/characters/${id}`, { method: 'DELETE' }); }
});
console.log(`\nRuntime API results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
