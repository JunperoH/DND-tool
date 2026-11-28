import assert from 'node:assert/strict';
import type { CharacterRecord } from '../shared/character-document.js';
import type { CharacterAction } from '../shared/character-action.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE ?? 'http://127.0.0.1:3101/api';
function persisted(character: CharacterRecord) {
  const copy = structuredClone(character);
  delete copy.derived;
  return copy;
}
async function json<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await res.json();
  assert.ok(res.ok, `${method} ${path}: ${res.status} ${JSON.stringify(result)}`);
  return result as T;
}
let character = await json<CharacterRecord>('/characters', 'POST', {
  name: 'Repair regression', race_id: 'human', class_id: 'barbarian', background_id: 'soldier', level: 2,
  max_hp: 30, current_hp: 30, proficiency_bonus: 2, ability_scores_json: '{"str":16,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
  weapon_prof_json: '["simple","martial"]', armor_prof_json: '["light","medium","shield"]',
  _classes: [{ class_id: 'barbarian', level: 2 }], _features: [{ feature_id: 'reckless-attack', name: 'Reckless Attack' }],
  _inventory: [{ equipment_id: 'longsword', quantity: 1, is_equipped: 1 }, { equipment_id: 'enhanced:shield:3', quantity: 1, is_equipped: 1 }],
});
const created = [character.id];
try {
  const id = character.id;
  const act = async (action: CharacterAction) => { character = await json<CharacterRecord>(`/characters/${id}/actions`, 'POST', action); return character; };
  const resolve = (selection: Extract<CharacterAction, { type: 'resolveClassAction' }>['selection']) => act({ type: 'resolveClassAction', expectedRevision: character.revision!, requestId: crypto.randomUUID(), selection });
  await resolve({ ability: 'reckless-attack', firstAttack: true });
  for (let i = 0; i < 2; i++) {
    await resolve({ ability: 'weapon-roll', weaponId: 'longsword', kind: 'attack', options: {} });
    assert.equal(readCombatState(character.combat_state_json).history[0].mode, 'advantage');
  }
  await resolve({ ability: 'manual-effect', effect: 'reckless-offense' });
  const hp = character.current_hp;
  await resolve({ ability: 'weapon-roll', weaponId: 'longsword', kind: 'attack', options: {} });
  assert.equal(readCombatState(character.combat_state_json).history[0].mode, 'normal');
  assert.equal(readCombatState(character.combat_state_json).classState.effects.reckless, true, 'defensive consequence remains');
  character = await json<CharacterRecord>(`/characters/${id}`);
  assert.equal(readCombatState(character.combat_state_json).classState.effects.recklessAttackEnded, true, 'reload preserves ending');
  const reset: CharacterAction = { type: 'resolveClassAction', expectedRevision: character.revision!, requestId: crypto.randomUUID(), selection: { ability: 'manual-effect', effect: 'new-turn' } };
  await act(reset);
  const settledRevision = character.revision;
  await act(reset);
  assert.equal(character.revision, settledRevision, 'retry is idempotent');
  assert.equal(character.current_hp, hp);
  assert.equal(readCombatState(character.combat_state_json).classState.effects.reckless, false);
  await resolve({ ability: 'reckless-attack', firstAttack: true });
  await resolve({ ability: 'manual-effect', effect: 'reckless' });
  assert.equal(readCombatState(character.combat_state_json).classState.effects.reckless, false);

  const sword = character.inventory.find(i => i.equipment_id === 'longsword')!;
  const oldShield = character.inventory.find(i => i.equipment_id === 'enhanced:shield:3')!;
  const before = await json<CharacterRecord>(`/characters/${id}`);
  assert.equal(before.derived?.snapshot.armorClass, 15);
  const preview = await json<{ revision: number; armorClass: number; unequipped: Array<{ id: number }> }>(`/characters/${id}/inventory/${sword.id}/preview?equipmentId=enhanced%3Ashield%3A1`);
  assert.equal(preview.armorClass, 13);
  assert.deepEqual(preview.unequipped.map(i => i.id), [oldShield.id]);
  assert.deepEqual(persisted(await json<CharacterRecord>(`/characters/${id}`)), persisted(before), 'preview has no database side effects');
  await act({ type: 'updateInventory', itemId: sword.id!, equipmentId: 'enhanced:shield:1' });
  assert.equal(character.derived?.snapshot.armorClass, 13);
  assert.equal(character.inventory.filter(i => i.is_equipped && i.category === 'armor').length, 1);
  assert.equal(character.inventory.find(i => i.id === oldShield.id)?.is_equipped, 0);
  assert.equal(character.inventory.find(i => i.id === sword.id)?.instance_id, sword.instance_id);
  const stable = character;
  const invalid = await fetch(`${base}/characters/${id}/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'updateInventory', itemId: sword.id, equipmentId: 'nonexistent-item' }) });
  assert.equal(invalid.status, 400);
  assert.deepEqual(persisted(await json<CharacterRecord>(`/characters/${id}`)), persisted(stable), 'invalid equipment change rolls back');
  await act({ type: 'setOverride', key: 'armorClass', value: 20 });
  await act({ type: 'updateInventory', itemId: sword.id!, equipmentId: 'enhanced:shield:2' });
  assert.equal(character.derived?.snapshot.armorClass, 20);
  assert.equal(character.derived?.defaults.armorClass, 14);
  await act({ type: 'resetOverride', key: 'armorClass' });
  const exported = await json(`/characters/${id}/export`);
  const imported = await json<CharacterRecord>('/characters/import', 'POST', exported); created.push(imported.id);
  const copied = await json<CharacterRecord>(`/characters/${id}/copy`, 'POST'); created.push(copied.id);
  for (const copy of [imported, copied]) {
    assert.equal(copy.derived?.snapshot.armorClass, 14);
    assert.equal(copy.inventory.filter(i => i.is_equipped && i.category === 'armor').length, 1);
  }
  const badOrigin = await fetch(`${base}/characters/${id}`, { method: 'DELETE', headers: { Origin: 'https://untrusted.example' } });
  assert.equal(badOrigin.status, 403);
  assert.equal((await json<CharacterRecord>(`/characters/${id}`)).id, id);
  console.log('PASS repair API: multiattack, independent effect expiry, persisted state/retry, equipment preview/edit/AC, overrides, rollback, import/copy, rejected external deletion');
} finally { for (const id of created) await json(`/characters/${id}`, 'DELETE'); }
