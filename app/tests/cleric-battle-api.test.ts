import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { CLERIC_BATTLE_FEATURES as F } from '../shared/cleric-battle.js';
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
const state = (record: { combat_state_json: string }) => combat(record).classState.cleric.battle;
const resource = (record: { feature_resources_json: string }, key: string) => JSON.parse(record.feature_resources_json)[`rule:cleric:${key}`];
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'feature_resources_json', 'spell_slots_used_json']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}
async function runtime(id: number, body: unknown) {
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, 200, await response.clone().text()); return response.json();
}
async function update(id: number, body: unknown) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, 200, await response.clone().text()); return read(id);
}
async function create(features: string[], level = 6, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Cleric battle API acceptance', race_id: 'human', class_id: 'cleric', level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":12,"con":14,"int":10,"wis":14,"cha":20}',
    _classes: [{ class_id: 'cleric', level }], _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }, { equipment_id: 'longbow', quantity: 1, is_equipped: 1 }], ...extra,
  });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function portable(id: number) {
  const copyResponse = await req(`/characters/${id}/copy`, 'POST'); assert.equal(copyResponse.status, 201);
  const copy = await copyResponse.json(); ids.push(copy.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const importResponse = await req('/characters/import', 'POST', document); assert.equal(importResponse.status, 201);
  const imported = await importResponse.json(); ids.push(imported.id); return [copy.id, imported.id] as number[];
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); return (await action(id, { ability: 'start-own-turn' })).record; }
const war = (extra = {}): ClassCombatSelection => ({ ability: 'war-priest', afterAttack: true, bonusAvailable: true, weaponId: 'rapier', kind: 'attack', options: {}, manual: [15], ...extra });
const storm = (extra = {}): ClassCombatSelection => ({ ability: 'wrath-of-the-storm', target: 'Orc', visibleAttackerHitWithin5: true, reactionAvailable: true, damageType: 'lightning', damage: 15, ...extra });
const sentinel = (extra = {}): ClassCombatSelection => ({ ability: 'sentinel-death-door', self: true, criticalHit: true, reactionAvailable: true, normalDamage: 13, ...extra });
const soul = (extra = {}): ClassCombatSelection => ({ ability: 'keeper-of-souls', enemy: 'Orc', enemyDiedVisibleWithin60: true, hitDice: 12, self: true, ...extra });

try {
  const priest = await create([F['war-priest']], 1);
  assert.equal(resource(await read(priest), 'war-priest').max, 2, 'WIS, not CHA');
  await action(priest, war({ afterAttack: false }), 400);
  await action(priest, war({ weaponId: 'missing' }), 400);
  const { record: rolled, command } = await action(priest, war());
  const sequenceId = combat(rolled).classState.attacks.priest!.id;
  const damage: ClassCombatSelection = { ability: 'sequence-strike', source: 'priest', sequenceId, index: 0, weaponId: 'rapier', kind: 'damage', hit: true, options: {}, manual: [9] };
  assert.equal(resource(rolled, 'war-priest').used, 1);
  const replay = await req(`/characters/${priest}/actions`, 'POST', command); assert.equal(replay.status, 200); assert.equal((await replay.json()).revision, rolled.revision);
  const stale = await req(`/characters/${priest}/actions`, 'POST', { ...command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  for (const id of [...await portable(priest), priest]) {
    assert.equal(combat(await read(id)).classState.attacks.priest!.id, sequenceId);
    await action(id, { ...damage, weaponId: 'longbow' }, 400);
    const result = (await action(id, damage)).record;
    assert.equal(combat(result).history[0].total, 9); assert.equal(resource(result, 'war-priest').used, 1);
    await action(id, damage, 400); await action(id, war(), 400);
  }
  await turn(priest); await action(priest, damage, 400); await action(priest, war({ kind: 'damage', hit: true, manual: [9] }));
  await turn(priest); await action(priest, war(), 400);
  const short = await runtime(priest, { type: 'shortRest' }); assert.equal(resource(short, 'war-priest').used, 2); await action(priest, war(), 400);
  const changed = await update(priest, { custom_ability_scores_json: '{"wis":18}' });
  assert.equal(resource(changed, 'war-priest').max, 4); assert.equal(resource(changed, 'war-priest').used, 2);
  await action(priest, war());
  await runtime(priest, { type: 'takeDamage', amount: 100 });
  const expired = combat(await read(priest)).classState.attacks.priest!; assert.equal(expired.expired, true);
  await runtime(priest, { type: 'heal', amount: 10 }); await action(priest, { ...damage, sequenceId: expired.id }, 400);
  const rested = await runtime(priest, { type: 'longRest' }); assert.equal(resource(rested, 'war-priest').used, 0); assert.equal(combat(rested).classState.attacks.priest, null);
  const minimum = await update(priest, { custom_ability_scores_json: '{"wis":6}' }); assert.equal(resource(minimum, 'war-priest').max, 1);
  const preset = { ...newPreset(), name: 'War bow', sourceType: 'weapon', sourceId: 'longbow', parts: [] };
  await update(priest, { combat_state_json: JSON.stringify({ ...combat(minimum), presets: [preset] }) });
  await action(priest, war({ weaponId: 'longbow', presetId: preset.id }));
  const bow = combat(await read(priest)).classState.attacks.priest!;
  const bowResult = (await action(priest, { ...damage, sequenceId: bow.id, weaponId: 'longbow', presetId: preset.id })).record;
  assert.equal(resource(bowResult, 'war-priest').used, 1, 'last paid use still allows damage');

  const wrath = await create([F['wrath-of-the-storm'], F['sentinel-death-door'], DOMAIN_FEATURES['destructive-wrath']]);
  await action(wrath, storm({ maximize: true, damage: 15 }), 400);
  const pending = (await action(wrath, storm({ resistant: true, vulnerable: true }))).record;
  assert.equal(state(pending).storms[0].dc, 13, 'WIS 14, level 6 proficiency +3');
  assert.equal(pending.current_hp, 100); assert.equal(resource(pending, 'wrath-of-the-storm').used, 1);
  await action(wrath, sentinel(), 400);
  await action(wrath, { ability: 'next-turn' }); await action(wrath, storm(), 400);
  const receipt = state(pending).storms[0].id;
  await action(wrath, { ability: 'cleric-battle-receipt', kind: 'storm', id: receipt, mode: 'applied' }, 400);
  await runtime(wrath, { type: 'shortRest' }); assert.equal(resource(await read(wrath), 'wrath-of-the-storm').used, 1);
  for (const id of [...await portable(wrath), wrath]) {
    await runtime(id, { type: 'takeDamage', amount: 100 });
    await update(id, { _features: [] });
    const resolved = (await action(id, { ability: 'storm-save', id: receipt, save: 'passed' })).record;
    assert.equal(state(resolved).storms[0].damage, 6); assert.equal(resolved.current_hp, 0);
    await action(id, { ability: 'storm-save', id: receipt, save: 'failed' }, 400);
    await action(id, { ability: 'cleric-battle-receipt', kind: 'storm', id: receipt, mode: 'applied' });
    await action(id, { ability: 'cleric-battle-receipt', kind: 'storm', id: receipt, mode: 'dismiss' });
    assert.equal(state(await read(id)).storms.length, 0);
  }
  const maximum = await create([F['wrath-of-the-storm'], DOMAIN_FEATURES['destructive-wrath']], 2);
  const max = (await action(maximum, storm({ damage: undefined, maximize: true, damageType: 'thunder', save: 'failed' }))).record;
  assert.equal(state(max).storms[0].damage, 16); assert.equal(combat(max).history[0].rows[0].maximized, true);
  assert.equal(JSON.parse(max.feature_resources_json)['rule:channel-divinity'].used, 1);
  await turn(maximum); await action(maximum, storm({ damage: undefined, maximize: true }), 400);
  await action(maximum, storm({ save: 'passed', immune: true }));
  await turn(maximum); await action(maximum, storm(), 400);
  const maxRest = await runtime(maximum, { type: 'longRest' }); assert.equal(resource(maxRest, 'wrath-of-the-storm').used, 0); assert.equal(state(maxRest).storms.length, 2);

  const guard = await create([F['sentinel-death-door']]);
  await runtime(guard, { type: 'gainTempHp', amount: 5 });
  await action(guard, sentinel({ normalDamage: undefined }), 400);
  const protectedSelf = await action(guard, sentinel({ damageType: 'piercing', resistant: true }));
  assert.equal(protectedSelf.record.current_hp, 99); assert.equal(protectedSelf.record.temp_hp, 0); assert.equal(state(protectedSelf.record).sentinels[0].hpLost, 1);
  const repeatGuard = await req(`/characters/${guard}/actions`, 'POST', protectedSelf.command); assert.equal(repeatGuard.status, 200); assert.equal((await repeatGuard.json()).current_hp, 99);
  await turn(guard);
  await action(guard, sentinel({ self: false, target: 'Ally', visibleWithin30: false }), 400);
  const ally = (await action(guard, sentinel({ self: false, target: 'Ally', visibleWithin30: true, normalDamage: undefined }))).record;
  assert.equal(ally.current_hp, 99); const allyId = state(ally).sentinels[0].id;
  for (const id of await portable(guard)) { assert.equal(state(await read(id)).sentinels[0].id, allyId); await action(id, { ability: 'cleric-battle-receipt', kind: 'sentinel', id: allyId, mode: 'applied' }); }
  await runtime(guard, { type: 'shortRest' }); await action(guard, sentinel(), 400);
  await runtime(guard, { type: 'longRest' }); await action(guard, sentinel({ normalDamage: 0 }));
  assert.equal(resource(await read(guard), 'sentinel-death-door').used, 1);
  await turn(guard); await action(guard, sentinel({ normalDamage: 100 })); assert.equal((await read(guard)).current_hp, 0);
  assert.equal((await read(guard)).death_save_failures, 0, 'cancelled critical does not impose critical death-save failures');

  const keeper = await create([F['keeper-of-souls']], 17, { current_hp: 95 });
  await action(keeper, soul({ hitDice: 0 }), 400);
  const healing = await action(keeper, soul()); assert.equal(healing.record.current_hp, 100); assert.equal(state(healing.record).souls[0].healing, 5);
  assert.equal(combat(healing.record).history.length, 0); assert.equal(combat(healing.record).classState.reactionUsed, false); assert.equal(resource(healing.record, 'keeper-of-souls'), undefined);
  const repeatSoul = await req(`/characters/${keeper}/actions`, 'POST', healing.command); assert.equal(repeatSoul.status, 200); assert.equal(state(await repeatSoul.json()).souls.length, 1);
  for (const id of [...await portable(keeper), keeper]) {
    await action(id, soul(), 400); await action(id, { ability: 'next-turn' }); await action(id, soul(), 400);
    await action(id, { ability: 'next-turn' }); await action(id, soul(), 400);
    await action(id, { ability: 'start-own-turn', sameRound: true });
    await action(id, soul({ self: false, target: 'Ally', recipientWithin60: false }), 400);
    const toAlly = (await action(id, soul({ self: false, target: 'Ally', recipientWithin60: true, hitDice: 18 }))).record;
    assert.equal(toAlly.current_hp, 100); assert.equal(state(toAlly).souls[0].healing, 18);
    await action(id, { ability: 'start-own-turn' }, 400); assert.equal(state(await read(id)).keeperUsed, true);
    const afterRest = await runtime(id, { type: 'shortRest' }); assert.equal(state(afterRest).keeperUsed, false); assert.equal(state(afterRest).souls[0].healing, 18);
  }
  for (const [feature, level, selection] of [[F['sentinel-death-door'], 5, sentinel()], [F['keeper-of-souls'], 16, soul()]] as const) {
    const low = await create([feature], level); await action(low, selection, 400);
  }
  console.log('Cleric battle API: WIS overrides/rest limits, paid attack persistence, retry/stale/rollback, target receipts at zero HP/source removal, typed damage, shared reaction/CD, critical cancellation and Keeper own-turn timing passed');
} finally {
  for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE');
}
