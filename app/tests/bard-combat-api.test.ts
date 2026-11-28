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

const bardState = (record: { combat_state_json: string }) => JSON.parse(record.combat_state_json).classState.bard;
const used = (record: { feature_resources_json: string }) => JSON.parse(record.feature_resources_json)['rule:bard:bardic-inspiration'].used;
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id);
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) { const after = await read(id); for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp']) assert.equal(after[field], before[field]); }
  return response.json();
}
try {
  const bard = await create('bard', 5, ['bardic-inspiration-d8', 'font-of-inspiration', 'song-of-rest-d6']);
  const gift = await action(bard, { ability: 'bardic-inspiration', target: 'Ally', eligibleTarget: true });
  assert.equal(used(gift.record), 1); assert.equal(bardState(gift.record).grants[0].sides, 8);
  const replay = await req(`/characters/${bard}/actions`, 'POST', gift.command);
  assert.equal((await replay.json()).revision, gift.record.revision);
  const stale = await req(`/characters/${bard}/actions`, 'POST', { ...gift.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  await action(bard, { ability: 'bardic-inspiration', target: ' ally ', eligibleTarget: true }, 400);
  const copied = await (await req(`/characters/${bard}/copy`, 'POST')).json(); ids.push(copied.id);
  assert.deepEqual(bardState(copied), bardState(gift.record));
  const exported = await (await req(`/characters/${bard}/export`)).json();
  const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id);
  assert.deepEqual(bardState(imported), bardState(gift.record));
  const die = await action(bard, { ability: 'use-inspiration', grantId: gift.command.requestId, purpose: 'attack', base: 13, roll: 8, timingConfirmed: true });
  assert.equal(JSON.parse(die.record.combat_state_json).history[0].total, 21); assert.equal(used(die.record), 1);
  assert.equal(bardState(die.record).grants.length, 0);
  await action(bard, die.command.selection, 400);
  const rested = await runtime(bard, { type: 'shortRest' }); assert.equal(used(rested), 0);
  const low = await create('bard', 4, ['bardic-inspiration-d6']);
  await action(low, { ability: 'bardic-inspiration', target: 'Ally', eligibleTarget: true });
  assert.equal(used(await runtime(low, { type: 'shortRest' })), 1);
  assert.equal(used(await runtime(low, { type: 'longRest' })), 0);
  await runtime(bard, { type: 'shortRest', songOfRest: { roll: 6 } }, 400);
  await runtime(bard, { type: 'takeDamage', amount: 30 });
  const hd = await runtime(bard, { type: 'spendHitDie', classId: 'bard', roll: 4 }); assert.equal(hd.current_hp, 76);
  const healed = await runtime(bard, { type: 'shortRest', songOfRest: { roll: 6 } });
  assert.equal(healed.current_hp, 82); assert.equal(healed.hit_dice_used, 1); assert.equal(bardState(healed).hitDiceHealed, false);
  await runtime(bard, { type: 'shortRest', songOfRest: { roll: 6 } }, 400);
  const ally = await action(bard, { ability: 'song-of-rest', target: 'Ally', roll: 3, eligibleTarget: true });
  assert.equal(ally.record.current_hp, 82);
  await action(bard, { ability: 'song-of-rest', target: 'Ally', roll: 3, eligibleTarget: true }, 400);
  await action(bard, { ability: 'bardic-inspiration', target: 'Second', eligibleTarget: true });
  await action(bard, { ability: 'song-of-rest', target: 'Another', roll: 3, eligibleTarget: true }, 400);
  await runtime(bard, { type: 'spendHitDie', classId: 'bard', roll: 4 });
  await action(bard, { ability: 'next-turn' });
  await runtime(bard, { type: 'shortRest', songOfRest: { roll: 6 } }, 400);
  const eloquence = await create('bard', 6, ['bardic-inspiration-d8', 'eloquence--unfailing-inspiration--lvl6']);
  const held = await action(eloquence, { ability: 'bardic-inspiration', target: 'Ally', eligibleTarget: true });
  const pending = await action(eloquence, { ability: 'use-inspiration', grantId: held.command.requestId, purpose: 'save', base: 10, roll: 3, timingConfirmed: true });
  assert.equal(bardState(await read(eloquence)).grants[0].pending.total, 13);
  const retained = await action(eloquence, { ability: 'inspiration-outcome', grantId: held.command.requestId, rollId: pending.command.requestId, succeeded: false });
  assert.equal(bardState(retained.record).grants[0].pending, null); assert.equal(used(retained.record), 1);
  await action(eloquence, { ability: 'inspiration-outcome', grantId: held.command.requestId, rollId: pending.command.requestId, succeeded: true }, 400);
  const high = await create('bard', 20, ['bardic-inspiration-d12', 'superior-inspiration', 'countercharm']);
  for (let i = 0; i < 4; i++) await action(high, { ability: 'bardic-inspiration', target: `Ally ${i}`, eligibleTarget: true });
  await action(high, { ability: 'bardic-inspiration', target: 'Exhausted', eligibleTarget: true }, 400);
  const recover = await action(high, { ability: 'superior-inspiration', rollingInitiative: true }); assert.equal(used(recover.record), 3);
  await action(high, { ability: 'superior-inspiration', rollingInitiative: true }, 400);
  await action(high, { ability: 'countercharm', canPerform: true });
  const save = await action(high, { ability: 'countercharm-save', save: 'wis', against: 'frightened', canHear: true, rolls: [2, 18] });
  assert.equal(JSON.parse(save.record.combat_state_json).history[0].mode, 'advantage');
  const incap = await action(high, { ability: 'apply-self-effect', name: 'Stun', kind: 'spell', conditions: ['stunned'] });
  assert.equal(bardState(incap.record).countercharmEnds, 0);
  const retainedGrant = bardState(incap.record).grants[0].id;
  await action(high, { ability: 'use-inspiration', grantId: retainedGrant, purpose: 'save', base: 10, roll: 12, timingConfirmed: true });
  await action(high, { ability: 'countercharm', canPerform: true }, 400);
  console.log('Bard API: replay, conflicts, target isolation, portability, subclass outcomes, rest healing and recovery passed');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
