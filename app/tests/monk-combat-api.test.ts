import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { emptyMonkCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id);
  const command = { type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: before.revision };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp']) assert.equal(after[field], before[field]);
  }
  return { record: await response.json(), command };
}
try {
  const response = await req('/characters', 'POST', {
    name: 'Monk acceptance', race_id: 'human', class_id: 'monk', level: 20, max_hp: 100, current_hp: 100,
    ability_scores_json: '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":10}',
    _classes: [{ class_id: 'monk', level: 20 }],
    _features: ['deflect-missiles', 'slow-fall', 'monk-evasion', 'purity-of-body', 'martial-arts', 'ki', 'flurry-of-blows', 'patient-defense', 'step-of-the-wind', 'stunning-strike', 'diamond-soul', 'empty-body', 'perfect-self'].map((id) => ({ feature_id: id, name: id })),
    _inventory: ['quarterstaff', 'shield'].map((id) => ({ equipment_id: id, quantity: 1 })),
  });
  assert.equal(response.status, 201); const id = (await response.json()).id; ids.push(id);
  let character = await read(id);
  assert.equal(character.derived.snapshot.savingThrowProficiencies.length, 6, 'live engine includes Diamond Soul on the ability sheet');
  const quarterstaff = character.derived.snapshot.weaponAttacks.find((weapon: { equipmentId: string }) => weapon.equipmentId === 'quarterstaff');
  assert.equal(quarterstaff.attackBonus, 10); assert.equal(quarterstaff.damageDice, '1d10');
  await action(id, { ability: 'weapon-roll', weaponId: 'unarmed-strike', kind: 'damage', options: {}, manual: [10] });
  const started = await action(id, { ability: 'flurry-of-blows', afterAttack: true });
  const sequenceId = JSON.parse(started.record.combat_state_json).classState.monk.sequence.id;
  const replay = await req(`/characters/${id}/actions`, 'POST', started.command);
  assert.equal((await replay.json()).revision, started.record.revision);
  const strike = { ability: 'monk-strike' as const, sequenceId, index: 0, kind: 'damage' as const, hit: true, options: { critical: true }, manual: [15] };
  const first = await action(id, strike);
  assert.equal(JSON.parse(first.record.combat_state_json).history[0].formula, '2d10 + 4');
  await action(id, strike, 400);
  await action(id, { ability: 'patient-defense' }, 400);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...first.command, requestId: crypto.randomUUID() });
  assert.equal(stale.status, 409);
  await action(id, { ...strike, index: 1, kind: 'miss', hit: false });
  character = await read(id);
  assert.equal(JSON.parse(character.feature_resources_json)['rule:monk:ki'].used, 1);
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); ids.push(copied.id);
  assert.deepEqual(JSON.parse(copied.combat_state_json).classState.monk, JSON.parse(character.combat_state_json).classState.monk);
  await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' });
  const shield = character.inventory.find((item: { equipment_id: string }) => item.equipment_id === 'shield');
  await req(`/characters/${id}/actions`, 'POST', { type: 'updateInventory', itemId: shield.id, isEquipped: true });
  const armoredWeapon = (await read(id)).derived.snapshot.weaponAttacks.find((weapon: { equipmentId: string }) => weapon.equipmentId === 'quarterstaff');
  assert.equal(armoredWeapon.attackBonus, 8); assert.equal(armoredWeapon.damageDice, '1d6');
  await action(id, { ability: 'martial-arts', afterAttack: true }, 400);
  const normal = await action(id, { ability: 'weapon-roll', weaponId: 'unarmed-strike', kind: 'damage', options: {} });
  assert.equal(JSON.parse(normal.record.combat_state_json).history[0].total, 3);
  await action(id, { ability: 'patient-defense' });
  await action(id, { ability: 'stunning-strike', weaponId: 'unarmed-strike', hit: true, meleeAttack: true, target: 'Enemy', save: 'pending' });
  const stun = JSON.parse((await read(id)).combat_state_json).classState.monk.stuns[0];
  assert.equal(stun.dc, 17);
  await action(id, { ability: 'monk-stun-save', effectId: stun.id, save: 'passed' });
  await action(id, { ability: 'empty-body', mode: 'invisible' });
  const damage = await action(id, { ability: 'receive-damage', amount: 11, damageType: 'fire' });
  assert.equal(damage.record.current_hp, 95);
  await req(`/characters/${id}`, 'PUT', { current_hp: 0, life_status: 'dying', death_save_failures: 1 });
  await action(id, { ability: 'diamond-soul', save: 'death', failedSave: true, roll: 20 });
  character = await read(id);
  assert.equal(character.current_hp, 1); assert.equal(character.death_save_failures, 0);
  await req(`/characters/${id}/actions`, 'POST', { type: 'shortRest' });
  character = await read(id);
  assert.equal(JSON.parse(character.feature_resources_json)['rule:monk:ki'].used, 0);
  assert.deepEqual(JSON.parse(character.combat_state_json).classState.monk, emptyMonkCombatState());
  const combo = { ability: 'weapon-roll' as const, weaponId: 'quarterstaff', kind: 'damage' as const, hit: true, options: { stunning: true }, stunTarget: 'Goblin', manual: [10] };
  await action(id, { ...combo, hit: false }, 400);
  const combined = await action(id, combo);
  const settled = JSON.parse(combined.record.combat_state_json);
  assert.equal(settled.history[0].total, 10);
  assert.equal(settled.classState.monk.stuns[0].target, 'Goblin');
  assert.equal(JSON.parse(combined.record.feature_resources_json)['rule:monk:ki'].used, 1);
  assert.equal((await (await req(`/characters/${id}/actions`, 'POST', combined.command)).json()).revision, combined.record.revision);
  await req(`/characters/${id}/actions`, 'POST', { type: 'shortRest' });
  await req(`/characters/${id}`, 'PUT', { current_hp: 100, life_status: 'alive' });
  await req(`/characters/${id}/actions`, 'POST', { type: 'updateInventory', itemId: shield.id, isEquipped: false });
  const caught = await action(id, { ability: 'deflect-missiles', amount: 30, rangedWeaponHit: true, roll: 6, catchMissile: true });
  const missile = JSON.parse(caught.record.combat_state_json).classState.monk.missile;
  assert.ok(missile); assert.equal(caught.record.current_hp, 100);
  assert.equal(JSON.parse(caught.record.combat_state_json).history[0].purpose, 'reduction');
  assert.equal(JSON.parse(caught.record.feature_resources_json)['rule:monk:ki'].used, 0);
  assert.equal((await (await req(`/characters/${id}/actions`, 'POST', caught.command)).json()).revision, caught.record.revision);
  const returnAttack = { ability: 'return-missile' as const, missileId: missile.id, weaponId: 'longbow', options: {}, kind: 'attack' as const, manual: [20] };
  const fired = await action(id, returnAttack);
  assert.equal(JSON.parse(fired.record.feature_resources_json)['rule:monk:ki'].used, 1);
  assert.equal((await (await req(`/characters/${id}/actions`, 'POST', fired.command)).json()).revision, fired.record.revision);
  await action(id, returnAttack, 400);
  await action(id, { ...returnAttack, kind: 'damage', hit: true, weaponId: 'dart' }, 400);
  const returnDamage = await action(id, { ...returnAttack, kind: 'damage', hit: true, options: { critical: true }, manual: [19] });
  assert.equal(JSON.parse(returnDamage.record.combat_state_json).history[0].formula, '2d10 + 4');
  assert.equal(JSON.parse(returnDamage.record.feature_resources_json)['rule:monk:ki'].used, 1);
  await action(id, { ability: 'slow-fall', amount: 105, falling: true }, 400);
  await action(id, { ability: 'next-turn' });
  await action(id, { ...returnAttack, kind: 'damage', hit: true }, 400);
  await action(id, { ability: 'start-own-turn' });
  await action(id, { ability: 'slow-fall', amount: 105, falling: true });
  assert.equal((await read(id)).current_hp, 95);
  await action(id, { ability: 'monk-evasion', amount: 11, dexteritySaveForHalf: true, save: 'failed', resistant: true });
  assert.equal((await read(id)).current_hp, 93);
  await action(id, { ability: 'receive-damage', amount: 100, damageType: 'poison' });
  assert.equal((await read(id)).current_hp, 93);
  await req(`/characters/${id}/actions`, 'POST', { type: 'shortRest' });
  const rested = JSON.parse((await read(id)).combat_state_json).classState;
  assert.equal(rested.reactionUsed, false); assert.equal(rested.monk.missile, null);
  await req(`/characters/${id}/actions`, 'POST', { type: 'useFeatureResource', resourceId: 'rule:monk:ki', amount: 20 });
  const noKiCatch = await action(id, { ability: 'deflect-missiles', amount: 1, rangedWeaponHit: true, roll: 1, catchMissile: true });
  const noKiId = JSON.parse(noKiCatch.record.combat_state_json).classState.monk.missile.id;
  await action(id, { ...returnAttack, missileId: noKiId }, 400);
  await action(id, { ...returnAttack, missileId: noKiId, kind: 'keep' });
  console.log('PASS defense API: atomic HP/reaction, no-ki catching, returned ammunition/MA/proficiency, replay, duplicate rejection, rollback, stale missile and rest');
  console.log('PASS monk API: current derivation, replay/conflicts, separate strikes, rollback, equipment, targets, resistance, death reroll, copy and rest');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
