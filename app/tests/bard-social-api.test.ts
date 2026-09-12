import assert from 'node:assert/strict';
import { SILVER_TONGUE, UNIVERSAL_SPEECH, WORDS_OF_TERROR, MANTLE_OF_WHISPERS, SHADOW_LORE } from '../shared/bard-social.js';
import { readCombatState } from '../shared/combat.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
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
    spell_slots_total_json: '[4,3,3]', spell_slots_used_json: '[0,0,0]',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }] });
  assert.equal(response.status, 201, await response.clone().text());
  const character = await response.json(); ids.push(character.id); return character.id as number;
}

const bardState = (record: { combat_state_json: string }) => JSON.parse(record.combat_state_json).classState.bard;
const used = (record: { feature_resources_json: string }, key: string) => JSON.parse(record.feature_resources_json)[`rule:bard:${key}`].used;
const social = (record: { combat_state_json: string }) => bardState(record).social;
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id);
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) { const after = await read(id); for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp']) assert.equal(after[field], before[field]); }
  return response.json();
}

try {
  const eloquence = await create('bard', 6, [SILVER_TONGUE, UNIVERSAL_SPEECH, 'jack-of-all-trades']);
  await req(`/characters/${eloquence}`, 'PUT', { skill_prof_json: '["persuasion"]', custom_ability_scores_json: '{"cha":20}' });
  const before = await read(eloquence);
  const check = await action(eloquence, { ability: 'silver-tongue', skill: 'persuasion', rolls: [2] });
  assert.equal(readCombatState(check.record.combat_state_json).history[0].total, 10 + before.derived.snapshot.skillBonuses.persuasion);
  const speech = { ability: 'universal-speech', targets: ['Ogre', 'Sprite', 'Dragon', 'Wolf', 'Ghost'], within60: true, payment: { pool: 'free' } } satisfies ClassCombatSelection;
  const first = await action(eloquence, speech);
  assert.equal(used(first.record, 'universal-speech'), 1);
  const replay = await (await req(`/characters/${eloquence}/actions`, 'POST', first.command)).json();
  assert.equal(social(replay).speech.length, 1);
  await action(eloquence, speech, 400);
  await action(eloquence, { ...speech, payment: { pool: 'regular', level: 9 } }, 400);
  await action(eloquence, { ...speech, targets: ['Ogre', 'ogre'], payment: { pool: 'regular', level: 1 } }, 400);
  const paid = await action(eloquence, { ...speech, payment: { pool: 'regular', level: 1 } });
  assert.equal(JSON.parse(paid.record.spell_slots_used_json)[0], 1);
  assert.equal(social(paid.record).speech.length, 2);
  const short = await runtime(eloquence, { type: 'shortRest' });
  assert.equal(used(short, 'universal-speech'), 1); assert.equal(social(short).speech.length, 0);
  const long = await runtime(eloquence, { type: 'longRest' }); assert.equal(used(long, 'universal-speech'), 0);
  const low = await create('bard', 5, [UNIVERSAL_SPEECH]); await action(low, speech, 400);
  const whispers = await create('bard', 14, [WORDS_OF_TERROR, MANTLE_OF_WHISPERS, SHADOW_LORE]);
  const captured = await action(whispers, { ability: 'mantle-of-whispers', persona: 'Captain', humanoidDiedWithin30: true });
  const shadowId = captured.command.requestId;
  const lore = await action(whispers, { ability: 'shadow-lore', target: 'King', within30: true, sharesLanguage: true, canHear: true });
  const terror = await action(whispers, { ability: 'words-of-terror', target: 'Guard', source: 'Dragon', privateHumanoidMinute: true });
  assert.equal(social(terror.record).influences.find((entry: { kind: string }) => entry.kind === 'lore').secondsLeft, 28740);
  const copy = await (await req(`/characters/${whispers}/copy`, 'POST')).json(); ids.push(copy.id); assert.deepEqual(social(copy), social(terror.record));
  const exported = await (await req(`/characters/${whispers}/export`)).json();
  const imported = await (await req('/characters/import', 'POST', exported)).json(); ids.push(imported.id); assert.deepEqual(social(imported), social(terror.record));
  const rested = await runtime(whispers, { type: 'shortRest' });
  assert.equal(used(rested, 'mantle-of-whispers'), 0); assert.equal(used(rested, 'words-of-terror'), 0); assert.equal(used(rested, 'shadow-lore'), 1);
  assert.equal(social(rested).shadows[0].id, shadowId);
  assert.equal(social(rested).influences.length, 1, 'one-hour fear expires, eight-hour charm continues through short rest');
  assert.equal(social(rested).influences[0].secondsLeft, 25140);
  const captured2 = await action(whispers, { ability: 'mantle-of-whispers', persona: 'Merchant', humanoidDiedWithin30: true });
  assert.equal(social(captured2.record).shadows.length, 2, 'unused shadows survive short rests');
  await action(whispers, { ability: 'use-whisper-shadow', shadowId });
  await action(whispers, { ability: 'use-whisper-shadow', shadowId }, 400);
  const disguiseCheck = await action(whispers, { ability: 'whisper-disguise-check', rolls: [4] });
  const disguiseState = await read(whispers);
  assert.equal(readCombatState(disguiseCheck.record.combat_state_json).history[0].total, 4 + disguiseState.derived.snapshot.skillBonuses.deception + 5);
  const adoptedAgain = await (await req(`/characters/${whispers}/actions`, 'POST', captured2.command)).json();
  assert.equal(social(adoptedAgain).shadows.length, 1, 'old replay does not restore consumed shadow');
  await action(whispers, { ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
  await action(whispers, { ability: 'end-whisper-disguise' }, 400);
  const failedSave = await action(whispers, { ability: 'bard-social-save', effectId: lore.command.requestId, result: 'failed' });
  assert.equal(social(failedSave.record).influences[0].pending, false, 'target saves resolve while caster is incapacitated');
  await action(whispers, { ability: 'bard-social-save', effectId: lore.command.requestId, result: 'passed' }, 400);
  await action(whispers, { ability: 'end-bard-influence', effectId: lore.command.requestId, reason: 'target-attacked' }, 400);
  await action(whispers, { ability: 'end-bard-influence', effectId: lore.command.requestId, reason: 'caster-party-harmed' });
  const longRest = await runtime(whispers, { type: 'longRest' });
  assert.equal(social(longRest).shadows.length, 0); assert.equal(social(longRest).disguise, null); assert.equal(used(longRest, 'shadow-lore'), 0);
  const awake = await create('bard', 14, [SHADOW_LORE]);
  const automatic = await action(awake, { ability: 'shadow-lore', target: 'Dragon', within30: true, sharesLanguage: true, canHear: false, save: 'failed' });
  assert.equal(social(automatic.record).influences.length, 0); assert.equal(used(automatic.record, 'shadow-lore'), 1);
  console.log('Bard social API: current skills, paid/free speech, atomic failure/replay, shadows, copy/import, asymmetric rests, disguise checks and target saves passed');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
