import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { SWORDS_STYLE, SWORDS_STYLE_CHOICE } from '../shared/weapon-styles.js';
import { readCombatState } from '../shared/combat.js';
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
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp']) assert.equal(after[field], before[field]);
  }
  return { record: await response.json(), command };
}

const state = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function create(style: string, weapons: string[]) {
  const response = await req('/characters', 'POST', { name: 'Sword styles acceptance', race_id: 'human', class_id: 'bard', level: 6, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":14,"dex":18,"con":14,"int":10,"wis":10,"cha":18}',
    _classes: [{ class_id: 'bard', subclass_id: 'swords', level: 6 }], _features: [{ feature_id: SWORDS_STYLE, name: 'Fighting Style' }],
    _rule_choices: [{ choice_id: SWORDS_STYLE_CHOICE, option_type: 'class_feature', option_id: style, owner_type: 'class_feature', owner_id: SWORDS_STYLE, class_id: 'bard', level: 3 }],
    _inventory: weapons.map((equipment_id) => ({ equipment_id, quantity: 1, is_equipped: 1 })) });
  assert.equal(response.status, 201, await response.clone().text()); const c = await response.json(); ids.push(c.id); return c.id as number;
}
try {
  const options = await (await req(`/rule-choices/${SWORDS_STYLE_CHOICE}/options`)).json();
  assert.equal(options.options.length, 2);
  const duelist = await create('fighter-fighting-style-dueling', ['longsword']);
  const fresh = await read(duelist);
  assert.equal(fresh.derived.snapshot.weaponAttacks.find((entry: { equipmentId: string }) => entry.equipmentId === 'longsword').damageBonus, 4, 'sheet includes STR +2 and Dueling +2');
  const dmg = (options = {}): ClassCombatSelection => ({ ability: 'weapon-roll', weaponId: 'longsword', kind: 'damage', options });
  assert.equal(state((await action(duelist, dmg())).record).history[0].formula, '1d8 + 4');
  assert.equal(state((await action(duelist, dmg({ grip: 'two' }))).record).history[0].formula, '1d10 + 2');
  const id = await create('fighter-fighting-style-two-weapon-fighting', ['shortsword', 'dagger']);
  const selection: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'shortsword', kind: 'attack', options: { offhand: { otherWeaponId: 'dagger' } }, afterAttack: true, manual: [19] };
  const attack = await action(id, selection);
  const replay = await req(`/characters/${id}/actions`, 'POST', attack.command);
  assert.equal(replay.status, 200); assert.equal(state(await replay.json()).history.length, 1);
  await action(id, selection, 400);
  const hit: ClassCombatSelection = { ...selection, kind: 'damage', hit: true, manual: [10], offhandAttackId: attack.command.requestId };
  const damaged = (await action(id, hit)).record;
  assert.equal(state(damaged).history[0].rows[0].bonus, 4);
  assert.equal(state(damaged).history[0].total, 10);
  await action(id, hit, 400);
  const copy = await (await req(`/characters/${id}/copy`, 'POST')).json(); ids.push(copy.id);
  const exported = await (await req(`/characters/${id}/export`)).json();
  const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id);
  assert.deepEqual(state(copy).classState.twoWeapon, state(damaged).classState.twoWeapon);
  assert.deepEqual(state(imported).classState.twoWeapon, state(damaged).classState.twoWeapon);
  await action(imported.id, selection, 400);
  await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' });
  const oldAttack = await action(id, selection);
  const knocked = await req(`/characters/${id}/actions`, 'POST', { type: 'takeDamage', amount: 40 });
  assert.equal(knocked.status, 200, await knocked.clone().text());
  const healed = await req(`/characters/${id}/actions`, 'POST', { type: 'heal', amount: 10 }); assert.equal(healed.status, 200);
  await action(id, { ...hit, offhandAttackId: oldAttack.command.requestId }, 400);
  const rest = await req(`/characters/${id}/actions`, 'POST', { type: 'shortRest' }); assert.equal(rest.status, 200);
  assert.equal(state(await rest.json()).classState.twoWeapon, null);
  console.log('Weapon styles API: real choices, derived damage, atomic rolls, replay, copy/import, expiry and rest passed');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
