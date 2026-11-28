import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { BLADE_FLOURISH, MASTER_FLOURISH, PSYCHIC_BLADES, bardCombatStats } from '../shared/bard-weapons.js';
import { readCombatState } from '../shared/combat.js';
import { UNSETTLING_WORDS, INFECTIOUS_INSPIRATION } from '../shared/bard-colleges.js';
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
  const swords = await create('bard', 14, ['bardic-inspiration-d10', BLADE_FLOURISH, MASTER_FLOURISH]);
  const before = await read(swords); const baseAC = bardCombatStats(before, readCombatState(before.combat_state_json)).armorClass!;
  const selection: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', hit: true,
    options: { flourish: { kind: 'defensive', master: false }, critical: true }, bard: { target: 'Orc', attackAction: true }, manual: [12, 3, 6] };
  const hit = await action(swords, selection);
  assert.equal(used(hit.record), 1); assert.equal(bardState(hit.record).flourishAc, 3);
  assert.equal(bardCombatStats(hit.record, readCombatState(hit.record.combat_state_json)).armorClass, baseAC + 3);
  const replay = await req(`/characters/${swords}/actions`, 'POST', hit.command); assert.equal(used(await replay.json()), 1);
  await action(swords, selection, 400);
  const copied = await (await req(`/characters/${swords}/copy`, 'POST')).json(); ids.push(copied.id); assert.deepEqual(bardState(copied), bardState(hit.record));
  const exported = await (await req(`/characters/${swords}/export`)).json();
  const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id); assert.deepEqual(bardState(imported), bardState(hit.record));
  await action(swords, { ability: 'next-turn' }); assert.equal(bardState(await read(swords)).flourishAc, 3);
  await action(swords, { ability: 'start-own-turn' }); assert.equal(bardState(await read(swords)).flourishAc, 0);
  await runtime(swords, { type: 'useFeatureResource', resourceId: 'rule:bard:bardic-inspiration', amount: 3 });
  const master = await action(swords, { ...selection, options: { flourish: { kind: 'slashing', master: true }, critical: true }, bard: { target: 'Orc', attackAction: true, slashingTargets: ['Goblin', 'Ogre'] } });
  assert.equal(used(master.record), 4); assert.equal(bardState(master.record).lastFlourish.roll, 3);
  await action(swords, { ability: 'next-turn' }); await action(swords, { ability: 'start-own-turn' });
  await action(swords, { ...selection, options: { flourish: { kind: 'mobile', master: true } }, manual: [8, 6], bard: { target: 'Orc', attackAction: true, move: true } });
  assert.equal(readCombatState((await read(swords)).combat_state_json).classState.reactionUsed, true);
  const rest = await runtime(swords, { type: 'shortRest' }); assert.equal(used(rest), 0); assert.equal(bardState(rest).flourishSpeed, false); assert.equal(bardState(rest).lastFlourish, null);
  const whispers = await create('bard', 5, ['bardic-inspiration-d8', PSYCHIC_BLADES]);
  const psychic: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', hit: true, options: { psychic: true, critical: true }, bard: { target: 'Orc' } };
  const psi = await action(whispers, psychic); assert.equal(readCombatState(psi.record.combat_state_json).history[0].rows[1].dice.length, 6);
  await action(whispers, { ability: 'next-turn' }); await action(whispers, { ability: 'start-own-turn', sameRound: true });
  await action(whispers, psychic, 400);
  await action(whispers, { ability: 'next-turn' }); await action(whispers, { ability: 'start-own-turn' });
  await action(whispers, psychic);
  const eloquence = await create('bard', 14, ['bardic-inspiration-d10', UNSETTLING_WORDS, INFECTIOUS_INSPIRATION, 'eloquence--unfailing-inspiration--lvl6']);
  const unsettling = await action(eloquence, { ability: 'unsettling-words', target: 'Orc', visibleWithin60: true, roll: 7 });
  const settled = await action(eloquence, { ability: 'unsettling-save', effectId: unsettling.command.requestId, base: 19 });
  assert.ok(readCombatState(settled.record.combat_state_json).classState.events[0].summary.includes('19 − 7 = 12'));
  await action(eloquence, { ability: 'unsettling-save', effectId: unsettling.command.requestId, base: 19 }, 400);
  const gift = await action(eloquence, { ability: 'bardic-inspiration', target: 'Ally', eligibleTarget: true });
  const roll = await action(eloquence, { ability: 'use-inspiration', grantId: gift.command.requestId, purpose: 'check', base: 10, roll: 7, timingConfirmed: true });
  const outcome = await action(eloquence, { ability: 'inspiration-outcome', grantId: gift.command.requestId, rollId: roll.command.requestId, succeeded: true });
  const trigger = bardState(await read(eloquence)).infectious.id; assert.equal(trigger, outcome.command.requestId);
  const countBefore = used(outcome.record);
  const spread = await action(eloquence, { ability: 'infectious-inspiration', triggerId: trigger, target: 'Another', eligibleTargets: true });
  assert.equal(used(spread.record), countBefore); assert.equal(JSON.parse(spread.record.feature_resources_json)['rule:bard:infectious-inspiration'].used, 1);
  const replaySpread = await (await req(`/characters/${eloquence}/actions`, 'POST', spread.command)).json(); assert.equal(JSON.parse(replaySpread.feature_resources_json)['rule:bard:infectious-inspiration'].used, 1);
  const short = await runtime(eloquence, { type: 'shortRest' }); assert.equal(JSON.parse(short.feature_resources_json)['rule:bard:infectious-inspiration'].used, 1);
  const long = await runtime(eloquence, { type: 'longRest' }); assert.equal(JSON.parse(long.feature_resources_json)['rule:bard:infectious-inspiration'].used, 0);
  await runtime(eloquence, { type: 'useFeatureResource', resourceId: 'rule:bard:infectious-inspiration', amount: 4 });
  const g2 = await action(eloquence, { ability: 'bardic-inspiration', target: 'Ally', eligibleTarget: true });
  const r2 = await action(eloquence, { ability: 'use-inspiration', grantId: g2.command.requestId, purpose: 'attack', base: 20, timingConfirmed: true });
  const o2 = await action(eloquence, { ability: 'inspiration-outcome', grantId: g2.command.requestId, rollId: r2.command.requestId, succeeded: true });
  await action(eloquence, { ability: 'infectious-inspiration', triggerId: o2.command.requestId, target: 'Another', eligibleTargets: true }, 400);
  assert.ok(bardState(await read(eloquence)).infectious, 'failed reaction does not discard trigger');
  await runtime(eloquence, { type: 'heal', amount: 1 }); assert.equal(bardState(await read(eloquence)).infectious, null, 'cannot hold reaction opportunity across other activity');
  console.log('Bard colleges API: atomic combined damage/cost/effects, replay, copy/import, normal/extra turns, rest, save consumption and Infectious limited reaction passed');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
