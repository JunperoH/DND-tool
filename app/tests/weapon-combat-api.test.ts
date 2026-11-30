import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { emptyCombatState } from '../shared/combat.js';
import { newPreset, makePart } from '../src/lib/combat-presets.js';
const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function get(id: number) { return (await req(`/characters/${id}`)).json(); }
async function act(id: number, selection: ClassCombatSelection, expected = 200) {
  const before = await get(id);
  const command = { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: before.revision, selection };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, expected);
  if (expected !== 200) {
    const after = await get(id);
    assert.equal(after.revision, before.revision); assert.equal(after.combat_state_json, before.combat_state_json);
    assert.equal(after.current_hp, before.current_hp); assert.equal(after.feature_resources_json, before.feature_resources_json);
    assert.equal(after.spell_slots_used_json, before.spell_slots_used_json);
  }
  return { record: await response.json(), command };
}
try {
  const created = await req('/characters', 'POST', {
    name: 'Weapon integration', race_id: 'human', class_id: 'barbarian', level: 20, max_hp: 100, current_hp: 100,
    ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}', proficiency_bonus: 6,
    _classes: [{ class_id: 'barbarian', level: 11 }, { class_id: 'rogue', level: 5 }, { class_id: 'paladin', level: 2 }, { class_id: 'wizard', level: 2 }],
    _features: ['rage', 'reckless-attack', 'relentless-rage', 'brutal-critical-1-die', 'sneak-attack', 'divine-smite'].map((id) => ({ feature_id: id, name: id })),
    _inventory: ['rapier', 'chain-mail'].map((id) => ({ equipment_id: id, quantity: 1 })),
    _spells: [{ spell_id: 'hex', is_prepared: 1 }, { spell_id: 'shield', is_prepared: 1 }],
    spell_slots_total_json: '[4,2]', spell_slots_used_json: '[0,0]',
  });
  assert.equal(created.status, 201); const id = (await created.json()).id; ids.push(id);
  await act(id, { ability: 'cast-spell', spellId: 'hex', pool: 'regular', slotLevel: 1 });
  assert.equal(JSON.parse((await get(id)).combat_state_json).concentration, 'hex');
  const activated = await act(id, { ability: 'rage' });
  assert.equal(JSON.parse(activated.record.combat_state_json).concentration, '');
  const replay = await req(`/characters/${id}/actions`, 'POST', activated.command);
  assert.equal((await replay.json()).revision, activated.record.revision);
  await act(id, { ability: 'cast-spell', spellId: 'shield', pool: 'regular', slotLevel: 1 }, 400);
  await act(id, { ability: 'reckless-attack', firstAttack: true });
  const attack = await act(id, { ability: 'weapon-roll', weaponId: 'rapier', kind: 'attack', options: {} });
  let combat = JSON.parse(attack.record.combat_state_json);
  assert.equal(combat.history[0].rows[0].bonus, 10, 'live engine contributes weapon proficiency even if saved proficiency lists were omitted');
  assert.equal(combat.history[0].mode, 'advantage');
  await act(id, { ability: 'reckless-attack', firstAttack: true }, 400);
  const combo = { ability: 'weapon-roll' as const, weaponId: 'rapier', kind: 'damage' as const, hit: true, options: { critical: true, sneak: true, smite: { pool: 'regular' as const, level: 2 } } };
  const resolved = await act(id, combo);
  combat = JSON.parse(resolved.record.combat_state_json);
  assert.deepEqual(combat.history[0].rows.map((row: { dice: number[] }) => row.dice.length), [2, 1, 6, 6]);
  assert.equal(combat.history[0].rows[0].bonus, 7);
  assert.deepEqual(JSON.parse(resolved.record.spell_slots_used_json), [1, 1]);
  await act(id, combo, 400);
  await act(id, { ability: 'next-turn' }); await act(id, { ability: 'start-own-turn' });
  const armor = (await get(id)).inventory.find((item: { equipment_id: string }) => item.equipment_id === 'chain-mail');
  assert.equal((await req(`/characters/${id}/actions`, 'POST', { type: 'updateInventory', itemId: armor.id, isEquipped: true })).status, 200);
  const heavy = await act(id, { ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', options: {} });
  assert.equal(JSON.parse(heavy.record.combat_state_json).history[0].rows[0].bonus, 4, 'equipping heavy armor immediately suppresses Rage damage');
  const damage = await act(id, { ability: 'receive-damage', amount: 11, damageType: 'slashing' });
  assert.equal(damage.record.current_hp, 89, 'heavy armor suppresses physical resistance');
  assert.equal((await req(`/characters/${id}/actions`, 'POST', { type: 'updateInventory', itemId: armor.id, isEquipped: false })).status, 200);
  const resisted = await act(id, { ability: 'receive-damage', amount: 11, damageType: 'slashing' });
  assert.equal(resisted.record.current_hp, 84);
  const options = { mode: 'advantage' as const, critical: false, sneak: true, allyNearby: false, smite: { pool: 'regular' as const, level: 1, undeadOrFiend: false } };
  const preset = { ...newPreset(), name: 'Class combo', sourceType: 'weapon', sourceId: 'rapier', weaponOptions: options,
    parts: [makePart({ id: 'extra-fire', name: 'Extra fire', nameEn: 'Extra fire', count: 1, die: 6, damageType: 'fire' })] };
  const stored = { ...JSON.parse((await get(id)).combat_state_json), presets: [preset] };
  assert.equal((await req(`/characters/${id}`, 'PUT', { combat_state_json: JSON.stringify(stored) })).status, 200);
  const rolledPreset = await act(id, { ...combo, presetId: preset.id, options, manual: [8, 12, 9, 4] });
  combat = JSON.parse(rolledPreset.record.combat_state_json);
  assert.equal(combat.history[0].total, 33);
  assert.equal(combat.history[0].rows.at(-1).damageType, 'fire');
  assert.equal(combat.presets[0].weaponOptions.sneak, true);
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); ids.push(copied.id);
  assert.deepEqual(JSON.parse(copied.combat_state_json).presets, combat.presets);
  assert.equal((await req(`/characters/${id}/actions`, 'POST', { type: 'shortRest' })).status, 200);
  const rested = JSON.parse((await get(id)).combat_state_json);
  assert.deepEqual(rested.classState.effects, emptyCombatState().classState.effects);
  assert.equal(rested.classState.ownTurn, true);
  console.log('PASS weapon API: live proficiency, combined costs, replay, failed rollback, casting conflict, armor changes, physical resistance, saved groups, copy, rest cleanup');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
