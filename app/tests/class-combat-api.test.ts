import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function request(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await request(`/characters/${id}`)).json(); }
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id);
  const command = { type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: before.revision };
  const response = await request(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    assert.equal(after.revision, before.revision);
    assert.equal(after.combat_state_json, before.combat_state_json);
    assert.equal(after.spell_slots_used_json, before.spell_slots_used_json);
    assert.equal(after.pact_slots_used, before.pact_slots_used);
  }
  return { character: await response.json(), command };
}
const extraHit = { weaponId: 'rapier', critical: false, hit: true as const, target: 'Target' };
try {
  const rogueResponse = await request('/characters', 'POST', {
    name: 'Rogue class acceptance', race_id: 'human', class_id: 'rogue', level: 7, max_hp: 40, current_hp: 40,
    _classes: [{ class_id: 'rogue', level: 5 }, { class_id: 'fighter', level: 2 }],
    _features: [{ feature_id: 'sneak-attack', name: 'Sneak Attack', source_type: 'class:rogue' }],
    _inventory: ['rapier', 'longbow', 'longsword'].map((id) => ({ equipment_id: id, quantity: 1 })),
  });
  assert.equal(rogueResponse.status, 201);
  const rogue = await rogueResponse.json(); ids.push(rogue.id);
  await action(rogue.id, { ability: 'sneak-attack', ...extraHit, mode: 'normal', allyNearby: false }, 400);
  await action(rogue.id, { ability: 'sneak-attack', ...extraHit, mode: 'disadvantage', allyNearby: true }, 400);
  await action(rogue.id, { ability: 'sneak-attack', ...extraHit, weaponId: 'longsword', mode: 'advantage', allyNearby: false }, 400);
  await action(rogue.id, { ability: 'sneak-attack', ...extraHit, weaponId: 'shortsword', mode: 'advantage', allyNearby: false }, 400);
  const first = await action(rogue.id, { ability: 'sneak-attack', ...extraHit, critical: true, mode: 'advantage', allyNearby: false });
  let state = JSON.parse(first.character.combat_state_json);
  assert.equal(state.history[0].formula, '6d6', 'rogue 5 uses 3d6, not total-level 7 scaling; critical doubles it');
  assert.equal(state.history[0].rows[0].dice.length, 6);
  assert.equal(state.history[0].rows[0].damageType, 'piercing');
  const replay = await request(`/characters/${rogue.id}/actions`, 'POST', first.command);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).revision, first.character.revision, 'replay does not roll twice');
  const conflict = await request(`/characters/${rogue.id}/actions`, 'POST', { ...first.command, requestId: crypto.randomUUID() });
  assert.equal(conflict.status, 409, 'a new command from a stale sheet is a revision conflict');
  await action(rogue.id, { ability: 'sneak-attack', ...extraHit, mode: 'advantage', allyNearby: false }, 400);
  await action(rogue.id, { ability: 'next-turn' });
  const ranged = await action(rogue.id, { ability: 'sneak-attack', ...extraHit, weaponId: 'longbow', mode: 'normal', allyNearby: true, damage: 12 });
  state = JSON.parse(ranged.character.combat_state_json);
  assert.equal(state.history[0].formula, '3d6');
  assert.equal(state.history[0].total, 12);
  assert.deepEqual(state.history[0].rows[0].dice, [], 'physical dice do not invent raw faces');

  const paladinResponse = await request('/characters', 'POST', {
    name: 'Paladin class acceptance', race_id: 'human', class_id: 'paladin', level: 20, max_hp: 100, current_hp: 100,
    _classes: [{ class_id: 'paladin', level: 2 }, { class_id: 'warlock', level: 9 }, { class_id: 'sorcerer', level: 9 }],
    _features: [{ feature_id: 'divine-smite', name: 'Divine Smite', source_type: 'class:paladin' }],
    _inventory: ['rapier', 'longbow'].map((id) => ({ equipment_id: id, quantity: 1 })),
    spell_slots_total_json: '[4,3,3,3,2]', spell_slots_used_json: '[0,0,0,0,0]',
    computed_snapshot_json: '{"pactSlots":2,"pactLevel":5}',
  });
  assert.equal(paladinResponse.status, 201);
  const paladin = await paladinResponse.json(); ids.push(paladin.id);
  const smite = { ability: 'divine-smite' as const, ...extraHit, meleeAttack: true as const, pool: 'regular' as const, slotLevel: 1, undeadOrFiend: false };
  await action(paladin.id, { ...smite, weaponId: 'longbow' }, 400);
  await action(paladin.id, { ...smite, pool: 'pact', slotLevel: 1 }, 400);
  await action(paladin.id, { ...smite, slotLevel: 6 }, 400);
  const regular = await action(paladin.id, smite);
  state = JSON.parse(regular.character.combat_state_json);
  assert.equal(state.history[0].formula, '2d8');
  assert.equal(JSON.parse(regular.character.spell_slots_used_json)[0], 1);
  assert.equal(regular.character.pact_slots_used, 0);
  const pact = await action(paladin.id, { ...smite, pool: 'pact', slotLevel: 5, undeadOrFiend: true, critical: true });
  state = JSON.parse(pact.character.combat_state_json);
  assert.equal(state.history[0].formula, '12d8', '5d8 capped smite +1d8 against undead/fiend, then critical');
  assert.equal(state.history[0].rows[0].damageType, 'radiant');
  assert.equal(pact.character.pact_slots_used, 1);
  assert.equal(JSON.parse(pact.character.spell_slots_used_json)[0], 1);
  assert.equal(pact.character.current_hp, 100, 'an external-target damage roll never harms the caster');
  console.log('PASS class combat API: sneak conditions, weapon ownership, multiclass scaling, once per turn, replay, physical dice, smite pools/cap/critical, rollback');
} finally { for (const id of ids) await request(`/characters/${id}`, 'DELETE'); }
