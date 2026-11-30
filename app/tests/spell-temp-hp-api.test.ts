import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw new Error('Use an isolated API and character database');

async function request(path: string, method = 'GET', body?: unknown, expected = 200) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  await assertHttpStatus(response, expected);
  return response.json();
}

async function create(classId: string, level: number, spells: string[], tracked = false) {
  const payload = { name: `Temporary HP ${classId}`, race_id: 'human', class_id: classId,
    level, max_hp: 40, current_hp: 40, ability_scores_json: '{"str":10,"dex":12,"con":14,"int":18,"wis":18,"cha":18}',
    _classes: [{ class_id: classId, level }], _spells: spells.map(spell_id => ({ spell_id, spellcasting_source: classId, is_prepared: 1 })) };
  let character = await request('/characters', 'POST', tracked ? trackedCreationBody('/characters', 'POST', payload) : payload, 201) as CharacterRecord;
  const path = `/characters/${character.id}`;
  const act = async (action: unknown) => character = await request(`${path}/actions`, 'POST', action) as CharacterRecord;
  const run = (selection: object, overrides: object = {}) => act({ type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: character.revision, ...overrides });
  const cast = (spellId: string, slotLevel: number, choices: object = {}) => run({ ability: 'cast-spell', spellId, pool: 'regular', slotLevel, ...choices });
  return { act, cast, run, get character() { return character; }, get combat() { return readCombatState(character.combat_state_json); },
    get last() { return this.combat.classState.spellCasts[0]; }, get effect() { return this.combat.spellTempHp?.find(record => record.castId === this.last.id); } };
}

const warlock = await create('warlock', 5, ['armor-of-agathys']);
const replayId = crypto.randomUUID(), before = warlock.character.revision;
const casting = { ability: 'cast-spell', spellId: 'armor-of-agathys', pool: 'pact', slotLevel: 3 };
await warlock.run(casting, { requestId: replayId, expectedRevision: before });
assert.equal(warlock.character.temp_hp, 15);
assert.deepEqual(warlock.combat.tempHpSource, { kind: 'spell', id: replayId, spellId: 'armor-of-agathys' });
assert.equal(warlock.effect?.status, 'applied');
await warlock.run(casting, { requestId: replayId, expectedRevision: before });
assert.equal(warlock.character.pact_slots_used, 1);
await warlock.run({ ability: 'receive-damage', amount: 6 });
assert.equal(warlock.character.temp_hp, 9);
assert.equal(warlock.character.current_hp, 40);
await warlock.run({ ability: 'spell-temp-hp-time', castId: replayId, seconds: 3600 });
assert.equal(warlock.character.temp_hp, 0);

const wizard = await create('wizard', 13, ['false-life', 'tenser-transformation']);
await wizard.act({ type: 'gainTempHp', amount: 30 });
await wizard.cast('false-life', 2);
assert.equal(wizard.effect?.status, 'choose');
assert.equal(wizard.character.temp_hp, 30);
const falseLifeAmount = wizard.effect!.amount;
assert.equal(falseLifeAmount, wizard.effect!.dice[0] + 9);
await wizard.run({ ability: 'spell-temp-hp-choice', castId: wizard.last.id, choice: 'replace' });
assert.equal(wizard.character.temp_hp, falseLifeAmount);
await wizard.cast('tenser-transformation', 6);
assert.equal(wizard.effect?.amount, 50);
assert.equal(wizard.effect?.status, 'choose');
await wizard.run({ ability: 'spell-temp-hp-choice', castId: wizard.last.id, choice: 'replace' });
assert.equal(wizard.character.temp_hp, 50);
await wizard.run({ ability: 'spell-temp-hp-time', castId: wizard.last.id, seconds: 600 });
assert.equal(wizard.character.temp_hp, 0);
assert.equal(wizard.combat.concentration, '');

const druid = await create('druid', 9, ['guardian-of-nature', 'enhance-ability']);
await druid.cast('guardian-of-nature', 4, { temporaryHp: { form: 'beast' } });
assert.equal(druid.character.temp_hp, 0);
assert.ok(druid.combat.classState.spellRolls.some(record => record.cast.id === druid.last.id));
await druid.cast('guardian-of-nature', 4, { temporaryHp: { form: 'tree' } });
assert.equal(druid.character.temp_hp, 10);
assert.ok(!druid.combat.classState.spellRolls.some(record => record.cast.id === druid.last.id));
await druid.cast('enhance-ability', 2, { temporaryHp: { enhancement: 'bear', target: 'self' } });
assert.equal(druid.effect?.dice.length, 2);
assert.equal(druid.character.temp_hp, druid.effect?.dice.reduce((sum, value) => sum + value, 0));
await druid.cast('enhance-ability', 3, { temporaryHp: { enhancement: 'bear', target: 'other' } });
assert.equal(druid.effect?.status, 'external');
assert.equal(druid.character.temp_hp, 0);

const bard = await create('bard', 5, ['heroism']);
await bard.cast('heroism', 1, { temporaryHp: { target: 'self' } });
assert.equal(bard.effect?.status, 'waiting');
assert.equal(bard.character.temp_hp, 0);
await bard.act({ type: 'gainTempHp', amount: 5 });
await bard.run({ ability: 'spell-temp-hp-turn', castId: bard.last.id, turnStarted: true });
assert.equal(bard.effect?.status, 'choose');
assert.equal(bard.character.temp_hp, 5);
await bard.run({ ability: 'spell-temp-hp-choice', castId: bard.last.id, choice: 'keep' });
assert.equal(bard.character.temp_hp, 5);
await bard.run({ ability: 'receive-damage', amount: 5 });
await bard.run({ ability: 'spell-temp-hp-turn', castId: bard.last.id, turnStarted: true });
assert.equal(bard.character.temp_hp, 4);

const trackedBard = await create('bard', 5, ['heroism'], true);
await trackedBard.cast('heroism', 1, { temporaryHp: { target: 'self' } });
assert.equal(trackedBard.character.temp_hp, 0);
await trackedBard.run({ ability: 'next-turn' });
assert.equal(trackedBard.character.temp_hp, 0);
await trackedBard.run({ ability: 'start-own-turn' });
assert.equal(trackedBard.character.temp_hp, 4);
assert.equal(trackedBard.effect?.seconds, 54);
await bard.run({ ability: 'receive-damage', amount: 3 });
await bard.run({ ability: 'spell-temp-hp-turn', castId: bard.last.id, turnStarted: true });
assert.equal(bard.character.temp_hp, 4);

const necromancer = await create('wizard', 11, ['negative-energy-flood']);
await necromancer.cast('negative-energy-flood', 5);
await necromancer.run({ ability: 'spell-stage-damage', castId: necromancer.last.id, stageId: 'undead', index: 0, damageTriggered: true, temporaryHpSelf: true });
assert.equal(necromancer.effect?.dice.length, 5);
assert.equal(necromancer.character.temp_hp, Math.floor(necromancer.effect!.dice.reduce((sum, value) => sum + value, 0) / 2));
assert.equal(necromancer.character.current_hp, 40);
console.log('PASS spell temporary HP: pact scaling, roll formulas, replacement, concentration, depletion, turn triggers, target gating and undead phase');
