import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState, type DicePreset } from '../shared/combat.js';
import { divineStrikeDomains, DIVINE_STRIKE } from '../shared/cleric-weapons.js';
import { DOMAIN_FEATURES } from '../shared/cleric-domain-effects.js';
import { newPreset } from '../shared/combat-rolls.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}
async function create(feature: string, level = 8, extraFeatures: string[] = []) {
  const response = await req('/characters', 'POST', { name: 'Divine Strike API acceptance', race_id: 'human', class_id: 'cleric', level,
    max_hp: 40, current_hp: 40, ability_scores_json: '{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',
    _classes: [{ class_id: 'cleric', level }], _features: ['channel-divinity-1-rest', feature, ...extraFeatures].map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }],
  });
  await assertHttpStatus(response, 201); const record = await response.json(); ids.push(record.id); return record.id as number;
}
type StrikeType = NonNullable<NonNullable<DicePreset['weaponOptions']>['divineStrike']>['damageType'];
const choice = (featureId: string, damageType: StrikeType, extra = {}): ClassCombatSelection => ({
  ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', hit: true, divineStrikeCreature: true,
  options: { divineStrike: { featureId, damageType } }, manual: [9, 7], ...extra,
});
try {
  for (const domain of divineStrikeDomains) {
    const id = await create(domain.featureId), selection = choice(domain.featureId, domain.types[0]);
    await action(id, { ...selection, divineStrikeCreature: false } as ClassCombatSelection, 400);
    await action(id, { ...selection, hit: false } as ClassCombatSelection, 400);
    await action(id, { ...selection, manual: [9, 9] } as ClassCombatSelection, 400);
    const { record, command } = await action(id, selection);
    assert.equal(combat(record).history[0].total, 16);
    assert.equal(combat(record).history[0].rows[1].damageType, domain.types[0] === 'weapon' ? 'piercing' : domain.types[0]);
    assert.ok(combat(record).classState.usedThisTurn.includes(DIVINE_STRIKE));
    const replay = await req(`/characters/${id}/actions`, 'POST', command);
    assert.equal(replay.status, 200); assert.equal((await replay.json()).revision, record.revision);
    await action(id, selection, 400);
    const stale = await req(`/characters/${id}/actions`, 'POST', { ...command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
    const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); ids.push(copied.id);
    assert.ok(combat(copied).classState.usedThisTurn.includes(DIVINE_STRIKE)); await action(copied.id, selection, 400);
    const exported = await (await req(`/characters/${id}/export`)).json();
    const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id);
    await action(imported.id, selection, 400);
    await action(id, { ability: 'next-turn' }); await action(id, selection, 400);
    await action(id, { ability: 'start-own-turn' }); await action(id, selection);
    const rested = await req(`/characters/${id}/actions`, 'POST', { type: 'shortRest' }); assert.equal(rested.status, 200);
    await action(id, selection);
  }
  const tempest = await create('tempest--divine-strike--lvl8', 14, [DOMAIN_FEATURES['destructive-wrath']]);
  const selection = choice('tempest--divine-strike--lvl8', 'thunder', { options: { critical: true, divineStrike: { featureId: 'tempest--divine-strike--lvl8', damageType: 'thunder' } }, cleric: { maximize: true }, manual: [12, 31] });
  await action(tempest, selection, 400);
  const maximized = (await action(tempest, { ...selection, manual: [12, 32] } as ClassCombatSelection)).record;
  assert.equal(combat(maximized).history[0].total, 44);
  assert.equal(JSON.parse(maximized.feature_resources_json)['rule:channel-divinity'].used, 1);
  const life = await create(DIVINE_STRIKE), before = await read(life);
  const preset = { ...newPreset(), name: 'Radiant weapon', sourceType: 'weapon', sourceId: 'rapier',
    weaponOptions: { divineStrike: { featureId: DIVINE_STRIKE, damageType: 'radiant' } }, parts: [] };
  const saved = await req(`/characters/${life}`, 'PUT', { combat_state_json: JSON.stringify({ ...combat(before), presets: [preset] }) }, before.revision); assert.equal(saved.status, 200);
  const loaded = await read(life); assert.equal(combat(loaded).presets[0].weaponOptions!.divineStrike!.featureId, DIVINE_STRIKE);
  await action(life, choice(DIVINE_STRIKE, 'radiant', { presetId: preset.id }));
  const low = await create(DIVINE_STRIKE, 7); await action(low, choice(DIVINE_STRIKE, 'radiant'), 400);
  console.log(`Divine Strike API: ${divineStrikeDomains.length} domains, rollback, retry/stale revision, copy/export/import, own-turn/rest reset, maximized critical and saved combinations passed`);
} finally {
  for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE');
}
