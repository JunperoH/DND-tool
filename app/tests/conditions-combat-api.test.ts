import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';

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
async function create(classId: string, level: number, features: string[]) {
  const response = await req('/characters', 'POST', { name: 'Effect acceptance', race_id: 'human', class_id: classId, level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":18}',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }] });
  assert.equal(response.status, 201, await response.clone().text());
  const character = await response.json(); ids.push(character.id); return character.id as number;
}
const effects = (record: { combat_state_json: string }) => JSON.parse(record.combat_state_json).selfEffects as Array<{ id: string; name: string; conditions: string[]; expiry: { remaining: number } | null }>;
try {
  const monk = await create('monk', 7, ['ki', 'stillness-of-mind', 'patient-defense']);
  const fear = await action(monk, { ability: 'apply-self-effect', name: 'Fear A', kind: 'spell', conditions: ['frightened', 'blinded'] });
  const fearId = fear.command.requestId;
  assert.equal((await (await req(`/characters/${monk}/actions`, 'POST', fear.command)).json()).revision, fear.record.revision);
  const stale = await req(`/characters/${monk}/actions`, 'POST', { ...fear.command, requestId: crypto.randomUUID(), expectedRevision: fear.command.expectedRevision });
  assert.equal(stale.status, 409);
  const second = await action(monk, { ability: 'apply-self-effect', name: 'Fear B', kind: 'other', conditions: ['frightened'] });
  const ended = await action(monk, { ability: 'stillness-of-mind', effectId: fearId, actionAvailable: true });
  assert.equal(effects(ended.record).length, 1); assert.equal(effects(ended.record)[0].id, second.command.requestId);
  assert.equal(JSON.parse(ended.record.feature_resources_json)['rule:monk:ki'].used, 0);
  await action(monk, { ability: 'stillness-of-mind', effectId: fearId, actionAvailable: true }, 400);
  await action(monk, { ability: 'patient-defense' });
  const before = await read(monk); const combat = JSON.parse(before.combat_state_json); combat.concentration = 'bless';
  await req(`/characters/${monk}`, 'PUT', { combat_state_json: JSON.stringify(combat) });
  const incap = await action(monk, { ability: 'apply-self-effect', name: 'Pattern', kind: 'spell', conditions: ['charmed', 'incapacitated'] });
  assert.equal(JSON.parse(incap.record.combat_state_json).concentration, '');
  assert.equal(JSON.parse(incap.record.combat_state_json).classState.monk.dodge, false);
  await action(monk, { ability: 'stillness-of-mind', effectId: incap.command.requestId, actionAvailable: true }, 400);
  await action(monk, { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {}, context: { targetNotCharmer: true } }, 400);
  await action(monk, { ability: 'cast-spell', spellId: 'bless' }, 400);
  const blockedCombat = JSON.parse(incap.record.combat_state_json); blockedCombat.concentration = 'bless';
  const patched = await (await req(`/characters/${monk}`, 'PUT', { combat_state_json: JSON.stringify(blockedCombat) })).json();
  assert.equal(JSON.parse(patched.combat_state_json).concentration, '', 'general settings save cannot restart concentration while incapacitated');
  const copied = await (await req(`/characters/${monk}/copy`, 'POST')).json(); ids.push(copied.id);
  assert.deepEqual(effects(copied), effects(patched));
  const exported = await (await req(`/characters/${monk}/export`)).json();
  const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id);
  assert.deepEqual(effects(imported), effects(patched));
  await action(monk, { ability: 'end-self-effect', effectId: incap.command.requestId });
  await action(monk, { ability: 'apply-self-effect', name: 'One turn', kind: 'spell', conditions: [], expiry: { boundary: 'start-own-turn', remaining: 1 } });
  await action(monk, { ability: 'next-turn' }); await action(monk, { ability: 'next-turn' });
  assert.ok(effects(await read(monk)).some((entry) => entry.name === 'One turn'));
  await action(monk, { ability: 'start-own-turn' });
  assert.ok(!effects(await read(monk)).some((entry) => entry.name === 'One turn'));
  const poison = await action(monk, { ability: 'apply-self-effect', name: 'Poison', kind: 'poison', conditions: ['poisoned'] });
  const attack = await action(monk, { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: { mode: 'advantage' } });
  assert.equal(JSON.parse(attack.record.combat_state_json).history[0].mode, 'normal', 'condition disadvantage cancels the input advantage');
  await req(`/characters/${monk}/actions`, 'POST', { type: 'shortRest' });
  assert.ok(effects(await read(monk)).some((entry) => entry.id === poison.command.requestId), 'rest does not cure poison');

  const paladin = await create('paladin', 14, ['lay-on-hands', 'cleansing-touch', 'divine-health']);
  const p1 = await action(paladin, { ability: 'apply-self-effect', name: 'Poison A', kind: 'poison', conditions: ['poisoned'] });
  const p2 = await action(paladin, { ability: 'apply-self-effect', name: 'Poison B', kind: 'poison', conditions: ['poisoned'] });
  const cure = { ability: 'lay-on-hands' as const, mode: 'cure-self' as const, effectIds: [p1.command.requestId, p2.command.requestId], amount: 10, target: 'Self', eligibleTarget: true as const };
  await action(paladin, { ...cure, amount: 5 }, 400);
  const cured = await action(paladin, cure);
  assert.equal(effects(cured.record).length, 0); assert.equal(JSON.parse(cured.record.feature_resources_json)['rule:paladin:lay-on-hands'].used, 10);
  assert.equal((await (await req(`/characters/${paladin}/actions`, 'POST', cured.command)).json()).revision, cured.record.revision);
  await action(paladin, { ability: 'apply-self-effect', name: 'Disease', kind: 'disease' });
  assert.equal(effects(await read(paladin)).length, 0);
  await req(`/characters/${paladin}`, 'PUT', { custom_ability_scores_json: '{"cha":20}' });
  assert.equal(JSON.parse((await read(paladin)).feature_resources_json)['rule:paladin:cleansing-touch'].max, 5);
  const spell = await action(paladin, { ability: 'apply-self-effect', name: 'Blindness', kind: 'spell', conditions: ['blinded'] });
  const cleansed = await action(paladin, { ability: 'cleansing-touch', target: 'self', effectId: spell.command.requestId, willingAndTouched: true });
  assert.equal(effects(cleansed.record).length, 0);
  for (let i = 0; i < 4; i++) await action(paladin, { ability: 'cleansing-touch', target: 'other', targetName: 'Ally', spellName: 'Fear', willingAndTouched: true });
  await action(paladin, { ability: 'cleansing-touch', target: 'other', targetName: 'Ally', spellName: 'Fear', willingAndTouched: true }, 400);
  await req(`/characters/${paladin}/actions`, 'POST', { type: 'shortRest' });
  assert.equal(JSON.parse((await read(paladin)).feature_resources_json)['rule:paladin:cleansing-touch'].used, 5);
  const persistent = await action(paladin, { ability: 'apply-self-effect', name: 'Persistent spell', kind: 'spell', conditions: [] });
  await req(`/characters/${paladin}/actions`, 'POST', { type: 'longRest' });
  assert.equal(JSON.parse((await read(paladin)).feature_resources_json)['rule:paladin:cleansing-touch'].used, 0);
  assert.ok(effects(await read(paladin)).some((entry) => entry.id === persistent.command.requestId));
  const pure = await create('monk', 10, ['ki', 'purity-of-body']);
  await action(pure, { ability: 'apply-self-effect', name: 'Poison', kind: 'poison', conditions: ['poisoned'] });
  assert.equal(effects(await read(pure)).length, 0);
  const legacyResponse = await req('/characters', 'POST', { name: 'Legacy paladin', class_id: 'paladin', level: 14, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":14,"dex":10,"con":14,"int":10,"wis":10,"cha":18}',
    _features: [{ feature_id: 'cleansing-touch', name: 'Cleansing Touch' }] });
  assert.equal(legacyResponse.status, 201, await legacyResponse.clone().text());
  const legacy = await legacyResponse.json(); ids.push(legacy.id);
  assert.equal(JSON.parse(legacy.feature_resources_json)['rule:paladin:cleansing-touch'].max, 4, 'legacy primary class supports counters without a class relation');
  await action(legacy.id, { ability: 'cleansing-touch', target: 'other', targetName: 'Ally', spellName: 'Fear', willingAndTouched: true });
  console.log('PASS conditions API: atomic effect/cure/cost, replay and conflicts, copied/imported sources, incapacity gates, concentration save, timers, rest persistence, live CHA, immunity and long-rest recovery');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
