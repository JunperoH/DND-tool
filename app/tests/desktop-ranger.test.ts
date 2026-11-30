import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopWeaponRanger } from '../server/desktop-spell-ranger.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { readCombatState } from '../shared/combat.js';
import { recordedMarkAttack, recordedMarkAttacks } from '../shared/mark-attack.js';
import { FAVORED_ENEMY_FEATURES, FAVORED_FOE, FAVORED_FOE_CHOICE, FAVORED_FOE_RESOURCE } from '../shared/ranger-feature-choice.js';
import { DRUID_FEATURES } from '../shared/wild-shape-forms.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-ranger-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type RangerView = {
  classActions: {
    ranger: ReturnType<typeof desktopWeaponRanger>;
    attackActions: { state: ReturnType<typeof readCombatState>['classState']['attacks'] };
    druidControls: { inventory: Array<{ itemKey: string }> };
  };
};

async function call<T = CharacterRecord>(method: 'GET' | 'POST', path: string, body?: unknown, status = 200) {
  const response = await dispatchDesktopCall(app, {method, path: '/api' + path, body: trackedCreationBody(path, method, body)});
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body as T;
}

const paired = (target: string, creature = true) => ({attackTarget: {target, creature}});
const before = {source: 'enemy', beforeEffects: true, enemy: {type: 'dragon', target: 'Dragon', confirmed: true}};
const mark = {mode: 'mark', addDamage: true, firstHitThisTurn: true};
const rangerView = (view: RangerView) => view.classActions.ranger;
const characterData = {
  race_id: 'human', class_id: 'ranger', max_hp: 80, current_hp: 80,
  ability_scores_json: '{"str":14,"dex":16,"con":14,"int":10,"wis":18,"cha":12}',
  _inventory: [{equipment_id: 'rapier', quantity: 1, is_equipped: 1}],
};

try {
  await initDatabases();
  async function actor(input: Record<string, unknown>) {
    let character = await call('POST', '/characters', {...characterData, ...input}, 201);
    const route = '/characters/' + character.id;
    async function act(selection: Record<string, unknown>, status = 200) {
      const requestId = crypto.randomUUID();
      const result = await call('POST', route + '/actions', {
        type: 'resolveClassAction', expectedRevision: character.revision, requestId, selection,
      }, status);
      if (status === 200) character = result;
      return requestId;
    }
    return {
      act,
      view: () => call<RangerView>('GET', '/desktop/combat/' + character.id),
      record: () => character,
      combat: () => readCombatState(character.combat_state_json),
      turn: async () => {
        await act({ability: 'next-turn'});
        await act({ability: 'start-own-turn'});
      },
    };
  }

  const slayer = await actor({name: 'Weapon Foe Slayer', level: 20, _classes: [{class_id: 'ranger', level: 20}],
    _features: [...FAVORED_ENEMY_FEATURES, 'foe-slayer', 'ranger-extra-attack'].map(feature_id => ({feature_id, name: feature_id}))});
  await slayer.act({ability: 'configure-favored-enemy', level: 1, choice: {kind: 'type', type: 'dragon'}, speaks: false});
  await slayer.act({ability: 'configure-favored-enemy', level: 6, choice: {kind: 'humanoids', races: ['Elf', 'Goblin']}, speaks: false});
  const slayerReady = await slayer.view();
  assert.equal(rangerView(slayerReady).attack?.wisdom, 4);
  const weapon = (kind: 'attack' | 'damage', extra = {}) => ({
    ability: 'weapon-roll', kind, weaponId: 'rapier', options: {}, context: paired('Dragon'), ...extra,
  });
  await slayer.act(weapon('attack', {rolls: [12], foeSlayer: before}));
  assert.equal(slayer.combat().history[0].foeSlayer?.bonus, 4);
  assert.equal(rangerView(await slayer.view()).attack, undefined);

  await slayer.turn();
  const attackId = await slayer.act(weapon('attack', {rolls: [11]}));
  const slayerPending = await slayer.view();
  assert.ok(rangerView(slayerPending).damage[attackId].slayer);
  assert.equal(rangerView(slayerPending).slayer.find(row => row.rollId === attackId)?.options?.wisdom, 4);
  const original = slayer.combat().history[0].total;
  await slayer.act({ability: 'foe-slayer-after', rollId: attackId, choice: before});
  const slayerAdjusted = await slayer.view();
  const after = rangerView(slayerAdjusted).slayer.find(row => row.rollId === attackId);
  assert.ok(after?.adjustment);
  assert.equal(after.adjustment.total, original + 4);
  assert.equal(after.closed, true);
  await slayer.act(weapon('damage', {attackId, hit: true, foeSlayer: before}), 400);
  await slayer.act(weapon('damage', {attackId, hit: true}));
  assert.equal(rangerView(await slayer.view()).damage[attackId], undefined);
  await slayer.turn();
  const object = await slayer.act(weapon('attack', {context: paired('Door', false), rolls: [12]}));
  assert.equal(rangerView(await slayer.view()).damage[object], undefined);
  await slayer.turn();
  const slayerSequence = await slayer.act({ability: 'start-attack-action', source: 'normal', actionAvailable: true});
  const slayerStrike = {ability: 'sequence-strike', sequenceId: slayerSequence, source: 'action', index: 0,
    weaponId: 'rapier', options: {}, context: paired('Dragon')};
  await slayer.act({...slayerStrike, kind: 'attack', rolls: [12]});
  const firstDamage = await slayer.act({...slayerStrike, kind: 'damage', hit: true});
  const slayerSequenceDone = await slayer.view();
  assert.equal(slayerSequenceDone.classActions.attackActions.state.action?.strikes.length, 2);
  assert.ok(rangerView(slayerSequenceDone).slayer.find(row => row.rollId === firstDamage)?.options);
  const baseDamage = slayer.combat().history[0].total;
  await slayer.act({ability: 'foe-slayer-after', rollId: firstDamage, choice: before});
  assert.equal(slayer.combat().history[0].total, baseDamage + 4);

  const favored = await actor({name: 'Favored Foe through linked attacks', level: 8,
    _classes: [{class_id: 'ranger', level: 6}, {class_id: 'druid', subclass_id: 'moon', level: 2}],
    _features: [FAVORED_FOE, DRUID_FEATURES.wildShape, DRUID_FEATURES.circleForms, DRUID_FEATURES.combatWildShape]
      .map(feature_id => ({feature_id, name: feature_id})),
    _rule_choices: [{choice_id: FAVORED_FOE_CHOICE, owner_type: 'class_feature', owner_id: FAVORED_FOE,
      option_type: 'class_feature', option_id: FAVORED_FOE, class_id: 'ranger', level: 1}],
  });
  const seqId = await favored.act({ability: 'start-attack-action', source: 'normal', actionAvailable: true});
  const sequence = {ability: 'sequence-strike', sequenceId: seqId, source: 'action', index: 0,
    weaponId: 'rapier', options: {}, context: paired('Scout')};
  const seqAttack = await favored.act({...sequence, kind: 'attack', rolls: [12]});
  const favoredPending = await favored.view();
  assert.equal(rangerView(favoredPending).damage[seqAttack].favored?.markDamage, true);
  const onlyBound = favored.combat();
  onlyBound.history = [];
  assert.equal(recordedMarkAttack(onlyBound, seqAttack)?.target, 'Scout');
  assert.deepEqual(recordedMarkAttacks(onlyBound).get(seqAttack), recordedMarkAttack(onlyBound, seqAttack));
  await favored.act({...sequence, kind: 'damage', hit: true, favoredFoe: mark});
  const favoredReceipt = await favored.view();
  const expectedUses = rangerView(favoredPending).uses;
  assert.ok(expectedUses);
  assert.equal(rangerView(favoredReceipt).uses?.remaining, expectedUses.remaining - 1);
  assert.equal(favored.combat().history[0].favoredFoe?.die, 6);
  assert.ok(favored.combat().history[0].rows.some(row => row.nameEn === 'Favored Foe'));
  const markId = favored.combat().classState.favoredFoe!.id;
  await favored.turn();
  const gear = (await favored.view()).classActions.druidControls.inventory;
  await favored.act({ability: 'wild-shape', formId: 'wolf', timing: 'bonus', seen: true,
    equipmentChoices: gear.map(item => ({itemKey: item.itemKey, mode: 'merged'}))});
  const shape = favored.combat().classState.druid.shape!;
  const bite = shape.form.actions.find(entry => entry.nameEn === 'Bite')!;
  const natural = {ability: 'wild-shape-roll', shapeId: shape.id, actionId: bite.id, target: 'Scout', creature: true};
  const naturalAttack = await favored.act({...natural, kind: 'attack', source: 'normal', rolls: [12]});
  const naturalPending = await favored.view();
  const strike = favored.combat().classState.druid.singleAttacks.find(row => row.attackId === naturalAttack)!;
  const plan = rangerView(naturalPending).damage[naturalAttack].favored;
  assert.ok(plan);
  assert.equal(plan.add, true);
  assert.equal(plan.markId, markId);
  await favored.act({...natural, kind: 'damage', singleId: strike.id, hit: true,
    classOptions: {favoredFoe: {mode: 'damage', markId, addDamage: true, firstHitThisTurn: true}}});
  assert.equal(favored.combat().history[0].favoredFoe?.marked, false);
  assert.equal(favored.combat().history[0].favoredFoe?.damage, true);
  const resources = favored.record().feature_resources_json;
  assert.ok(resources);
  assert.equal(JSON.parse(resources)[FAVORED_FOE_RESOURCE].used, 1);
  const path = process.env.DND_FLUTTER_RANGER_FIXTURE;
  if (path) writeFileSync(path, JSON.stringify({slayerReady, slayerPending, slayerAdjusted, slayerSequenceDone, favoredPending, favoredReceipt, naturalPending,
    strike, ids: {attackId, firstDamage, seqId, seqAttack, markId, naturalAttack}}));
  console.log('Desktop ranger: weapon and linked strike modifiers, legal post-roll windows, natural weapon riders, and single-use resources verified.');
} finally {
  closeDatabases();
  rmSync(directory, {recursive:true, force:true});
}
