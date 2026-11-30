import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopCombatView } from '../server/desktop-routes.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-sequences-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type CombatView = ReturnType<typeof desktopCombatView>;

async function request<T = CharacterRecord>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, status = 200) {
  const response = await dispatchDesktopCall(app, { method, path: `/api${path}`, body });
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body as T;
}

try {
  await initDatabases();
  let character = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Desktop combat sequences', race_id: 'human', class_id: 'fighter', level: 5, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":10}',
    _classes: [{ class_id: 'fighter', level: 5 }],
    _features: [{ feature_id: 'extra-attack-1', name: 'Extra Attack' }],
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1, is_equipped: 1 }],
  }), 201);
  const id = character.id;
  const view = () => request<CombatView>('GET', `/desktop/combat/${id}`);
  async function act(selection: Record<string, unknown>) {
    const requestId = crypto.randomUUID();
    character = await request('POST', `/characters/${id}/actions`, {
      type: 'resolveClassAction', expectedRevision: character.revision, requestId, selection,
    });
    return requestId;
  }

  const initial = await view();
  assert.equal(initial.classActions.attackActions.profile.count, 2);
  const staffCard = initial.actions.find((row: {sourceId: string}) => row.sourceId === 'quarterstaff');
  assert.equal(staffCard.usable, true);
  assert.match(staffCard.summary.en.roll, /^Attack [+−-]/);
  assert.match(staffCard.summary.zh.damage, /钝击/);
  assert.ok(initial.suggestedActions.includes(staffCard.id));
  assert.ok(initial.classActions.attackActions.weapons.some((row: Record<string, unknown>) => row.sourceId === 'quarterstaff' && row.equipped));
  assert.equal(initial.initiative.bonus, 2);
  const encounterId = await act({ ability: 'roll-initiative', newCombat: true, surprised: true, rolls: [13] });
  const surprised = await view();
  assert.equal(surprised.initiative.encounter.id, encounterId);
  assert.equal(surprised.initiative.encounter.result.total, 15);
  assert.equal(surprised.initiative.encounter.surprise, 'active');
  assert.equal(surprised.classActions.attackActions.canStart, false);
  await act({ ability: 'start-own-turn' });
  assert.equal((await view()).initiative.encounter.firstTurnStarted, true);
  await act({ ability: 'next-turn' });
  assert.equal((await view()).initiative.encounter.surprise, 'ended');
  await act({ ability: 'close-initiative-encounter', combatEnded: true, encounterId });
  await act({ ability: 'start-own-turn' });

  const sequenceId = await act({ ability: 'start-attack-action', source: 'normal', actionAvailable: true });
  const attack = { ability: 'sequence-strike', source: 'action', sequenceId, index: 0, weaponId: 'quarterstaff',
    options: { grip: 'two' }, context: { attackTarget: { target: 'Guard', creature: true } } };
  const attackId = await act({ ...attack, kind: 'attack', rolls: [20] });
  const rolled = await view();
  const pending = rolled.classActions.attackActions.state.action.strikes[0];
  assert.equal(pending.attackId, attackId);
  assert.equal(pending.natural, 20);
  assert.equal(pending.grip, 'two');
  assert.ok(!rolled.classActions.attackActions.standaloneAttackIds.includes(attackId));
  const damageId = await act({ ...attack, kind: 'damage', options: { grip: 'two', critical: true }, hit: true, manual: [14] });
  const damage = await view();
  assert.equal(damage.classActions.attackActions.state.action.strikes[0].damageId, damageId);
  assert.equal(damage.classActions.attackActions.state.action.strikes[1].damageId, null);
  assert.equal(damage.history.find((row: Record<string, unknown>) => row.id === damageId).weaponDamageOf, attackId);

  const trained = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Native on-hit classes', race_id: 'human', level: 10, class_id: 'monk', max_hp: 70, current_hp: 70,
    ability_scores_json: '{"str":14,"dex":16,"con":14,"int":10,"wis":16,"cha":14}',
    _classes: [{class_id:'monk',level:5},{class_id:'rogue',level:3},{class_id:'paladin',level:2}],
    _features: ['ki','stunning-strike','sneak-attack','divine-smite'].map(feature_id => ({feature_id,name:feature_id})),
    _inventory: [{equipment_id:'rapier',quantity:1,is_equipped:1}],
  }), 201);
  const trainedView = await request<CombatView>('GET', `/desktop/combat/${trained.id}`);
  assert.deepEqual(trainedView.classActions.weaponHitFeatures.sneak, {dice:2,used:false});
  assert.equal(trainedView.classActions.weaponHitFeatures.smite, true);
  assert.deepEqual(trainedView.classActions.weaponHitFeatures.stunning, {dc:15,remaining:5});
  assert.ok(trainedView.resources.some((slot: {id:string;remaining:number}) => slot.id === 'regular:1' && slot.remaining > 0));

  let deflector = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Desktop returned missile', race_id: 'human', class_id: 'monk', level: 7, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":10,"dex":16,"con":14,"int":10,"wis":14,"cha":14}',
    _classes: [{class_id: 'monk', level: 6}, {class_id: 'sorcerer', subclass_id: 'divine-soul', level: 1}],
    _features: ['martial-arts', 'ki', 'deflect-missiles', 'divine-soul--favored-by-the-gods--lvl1'].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{equipment_id: 'longbow', quantity: 1, is_equipped: 0}],
  }), 201);
  const reactionView = () => request<CombatView>('GET', `/desktop/combat/${deflector.id}`);
  async function react(selection: Record<string, unknown>, status = 200) {
    const requestId = crypto.randomUUID();
    const record = await request('POST', `/characters/${deflector.id}/actions`, {
      type: 'resolveClassAction', expectedRevision: deflector.revision, requestId, selection,
    }, status);
    if (status === 200) deflector = record;
    return requestId;
  }
  await react({ability: 'deflect-missiles', amount: 5, rangedWeaponHit: true, catchMissile: true});
  const caught = await reactionView(), missileId = caught.classActions.monk.missile.id;
  const bow = caught.classActions.returnedWeapons.find((row: {id: string}) => row.id === 'longbow');
  assert.match(bow.name_en, /ammunition/);
  assert.equal(caught.classActions.returnedWeapons.some((row: {id: string}) => row.id === 'quarterstaff'), false);
  const missile = {ability: 'return-missile', missileId, weaponId: 'longbow', kind: 'attack', options: {},
    context: {attackTarget: {target: 'Archer', creature: true}}, rolls: [7, 16]};
  await react({...missile, distanceFeet: 61}, 400);
  const missileAttack = await react({...missile, distanceFeet: 35});
  const returned = await reactionView(), returnedAttack = returned.history[0];
  assert.equal(returnedAttack.id, missileAttack);
  assert.equal(returnedAttack.mode, 'disadvantage');
  assert.equal(returnedAttack.weaponSequence.source, 'missile');
  assert.equal(returned.classActions.attackActions.standaloneAttackIds.includes(missileAttack), false);
  await react({ability: 'weapon-roll', weaponId: 'longbow', kind: 'damage', attackId: missileAttack, hit: true, options: {}}, 400);
  assert.deepEqual(returnedAttack.rows[0].dice, [7, 16]);
  assert.equal(returned.classActions.sorcerer.favoredByGods.attackId, missileAttack);
  assert.deepEqual(returned.classActions.returnedWeapons.map(({id}: {id: string}) => id), ['longbow']);
  await react({ability: 'favored-weapon-attack', attackId: missileAttack, missed: true, stillResolving: true, rolls: [3, 4]});
  const favored = await reactionView();
  assert.equal(favored.classActions.monk.missile.id, missileId);
  assert.equal(favored.history[0].total, returnedAttack.total + 7);
  assert.equal(favored.history[0].adjustmentOf, missileAttack);
  assert.equal(favored.classActions.sorcerer.favoredByGods.ready, false);
  await react({ability: 'return-missile', missileId, weaponId: 'longbow', kind: 'damage', hit: true, options: {}, context: missile.context});
  assert.equal((await reactionView()).history[0].weaponDamageOf, missileAttack);
  assert.equal(JSON.parse(deflector.feature_resources_json)['rule:monk:ki'].used, 1);
  await react({ability: 'return-missile', missileId, kind: 'keep', options: {}});
  assert.equal((await reactionView()).classActions.monk.missile, null);
  deflector = await request('POST', `/characters/${deflector.id}/actions`, {type: 'shortRest'});
  const saveId = await react({ability: 'roll-saving-throw', save: 'wis', otherModifier: -1, context: 'Dread'});
  const beforeFavor = await reactionView();
  assert.deepEqual(beforeFavor.classActions.sorcerer.favoredByGods.saveIds, [saveId]);
  await react({ability: 'favored-by-gods-save', rollId: saveId, failedSave: true, stillResolving: true, rolls: [1, 4]});
  const revisedSave = await reactionView();
  assert.equal(revisedSave.history[0].total, beforeFavor.history[0].total + 5);
  assert.equal(revisedSave.history[0].favoredByGods.outcome, 'pending');
  assert.deepEqual(revisedSave.classActions.sorcerer.favoredByGods.saveIds, []);

  let mover = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Desktop movement and effects', race_id: 'human', class_id: 'fighter', level: 5, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":10}',
    custom_overrides_json: '{"speed":30}',
    _classes: [{class_id: 'fighter', level: 5}],
  }), 201);
  const moveView = () => request<CombatView>('GET', `/desktop/combat/${mover.id}`);
  async function move(selection: Record<string, unknown>, status = 200) {
    const requestId = crypto.randomUUID();
    const record = await request('POST', `/characters/${mover.id}/actions`, {
      type: 'resolveClassAction', expectedRevision: mover.revision, requestId, selection,
    }, status);
    if (status === 200) mover = record;
    return requestId;
  }
  const beforeMovement = await moveView();
  assert.deepEqual(beforeMovement.movement.modes.walk, {speed: 30, extraCost: 0, remaining: 30});
  assert.equal(beforeMovement.movement.modes.climb.extraCost, 1);
  await move({ability: 'longstrider-receive', caster: 'Druid', remainingSeconds: 3600, selfTargetAndSpellResolved: true});
  const hasteId = await move({ability: 'haste-receive', caster: 'Wizard', remainingSeconds: 60, willingSelfAndSpellResolved: true, concentrationMaintained: true});
  const buffed = await moveView();
  assert.equal(buffed.speedEffects.haste.receipts[0].id, hasteId);
  assert.equal(buffed.speedEffects.haste.actionReady, true);
  assert.deepEqual(buffed.movement.modes.walk, {speed: 80, extraCost: 0, remaining: 80});
  const sourceId = await move({ability: 'apply-self-effect', kind: 'other', name: 'Covered in spores', conditions: ['prone', 'poisoned'],
    expiry: {boundary: 'end-own-turn', remaining: 2}});
  const onlyProne = await move({ability: 'apply-self-effect', kind: 'other', name: 'Shoved', conditions: ['prone']});
  const crawling = await moveView();
  assert.equal(crawling.movement.prone, true);
  assert.deepEqual(crawling.movement.stand, {speed: 80, cost: 40, ready: true});
  assert.deepEqual(crawling.selfEffects.active, ['prone', 'poisoned']);
  assert.equal(crawling.selfEffects.last.id, onlyProne);
  const trail = {ability: 'ordinary-move', locomotion: 'climb', walkingSpeed: true, feet: 5, difficult: true, route: 'Wall to ledge', pathConfirmed: true};
  await move(trail);
  assert.equal((await moveView()).movement.spent, 20);
  await move({...trail, feet: 16}, 400);
  assert.equal((await moveView()).movement.spent, 20);
  await move({ability: 'haste-utility', action: 'dash', note: 'Dash', legalActionResolved: true, notMagicItemActivation: true});
  assert.equal((await moveView()).movement.modes.walk.remaining, 140);
  assert.equal((await moveView()).speedEffects.haste.actionReady, false);
  await move({ability: 'ordinary-dash', source: 'normal'});
  assert.equal((await moveView()).movement.modes.walk.remaining, 220);
  assert.deepEqual((await moveView()).movement.dashSources, []);
  await move({ability: 'stand-up', canStand: true});
  const upright = await moveView();
  assert.equal(upright.movement.spent, 60);
  assert.equal(upright.movement.prone, false);
  assert.equal(upright.movement.last.nameEn, 'Stand up');
  assert.deepEqual(upright.selfEffects.active, ['poisoned']);
  assert.equal(upright.selfEffects.records.some((row: {id: string}) => row.id === onlyProne), false);
  assert.deepEqual(upright.selfEffects.records.find((row: {id: string}) => row.id === sourceId).effective, ['poisoned']);
  await move({ability: 'haste-end', id: hasteId, reason: 'concentration-ended', resolvedAtTable: true});
  const exhausted = await moveView();
  assert.equal(exhausted.movement.modes.walk.speed, 0);
  assert.equal(exhausted.movement.canMove, false);
  assert.deepEqual(exhausted.movement.dashSources, []);
  await move({ability: 'next-turn'});
  assert.equal((await moveView()).selfEffects.records[0].expiry.remaining, 1);
  await move({ability: 'start-own-turn'});
  await move({ability: 'next-turn'});
  const restedMovement = await moveView();
  assert.equal(restedMovement.movement.spent, 0);
  assert.equal(restedMovement.movement.modes.walk.speed, 40);
  assert.deepEqual(restedMovement.selfEffects.records, []);
  const poison = await move({ability: 'apply-self-effect', kind: 'poison', name: 'Venom', conditions: ['poisoned']});
  const petrified = await move({ability: 'apply-self-effect', kind: 'other', name: 'Petrified', conditions: ['petrified']});
  const stone = await moveView();
  assert.equal(stone.selfEffects.records.find((row: {id: string}) => row.id === poison).suppressed, true);
  assert.deepEqual(stone.selfEffects.active, ['petrified', 'incapacitated']);
  const ended = await move({ability: 'end-self-effect', effectId: petrified});
  const cured = await moveView();
  assert.deepEqual(cured.selfEffects.active, ['poisoned']);
  assert.equal(cured.selfEffects.records.length, 1);
  assert.equal(cured.selfEffects.last.id, ended);

  const clockwork = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Desktop Trance', race_id: 'human', class_id: 'sorcerer', level: 14, max_hp: 50, current_hp: 50,
    _classes: [{ class_id: 'sorcerer', subclass_id: 'clockwork-soul', level: 14 }],
    _features: [{ feature_id: 'clockwork-soul--trance-of-order--lvl14', name: 'Trance of Order' }],
  }), 201);
  const incomingPath = `/desktop/combat/${clockwork.id}/incoming-attack-plan`;
  const context = { attacker: 'Scout', modifier: 5, distance: 30, otherMode: 'advantage', visibleAttacker: true };
  assert.equal((await request('POST', incomingPath, context)).mode, 'advantage');
  const activeTrance = await request('POST', `/characters/${clockwork.id}/actions`, {
    type: 'resolveClassAction', expectedRevision: clockwork.revision, requestId: crypto.randomUUID(),
    selection: { ability: 'trance-of-order', applyMinimum: true },
  });
  const attackPlan = await request('POST', incomingPath, context);
  assert.equal(attackPlan.mode, 'normal');
  assert.deepEqual(attackPlan.advantageSources, ['external']);
  assert.ok(attackPlan.tranceId);
  const adjusted = await request('POST', incomingPath, {...context, otherMode: 'both'});
  assert.equal(adjusted.mode, 'disadvantage');
  const unchanged = await request('GET', `/characters/${clockwork.id}`);
  assert.equal(unchanged.revision, activeTrance.revision);

  const makeWildMage = (name: string) => request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name, race_id: 'human', class_id: 'sorcerer', subclass_id: 'wild-magic', level: 6, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":10,"dex":10,"con":14,"int":10,"wis":10,"cha":16}',
    _classes: [{class_id: 'sorcerer', subclass_id: 'wild-magic', level: 6}],
    _features: ['font-of-magic', 'wild-magic--wild-magic-surge--lvl1', 'wild-magic--bend-luck--lvl6']
      .map(feature_id => ({feature_id, name: feature_id})),
    _spells: [{spell_id: 'misty-step', spellcasting_source: 'sorcerer'}],
  }), 201);
  const helper = await makeWildMage('Luck source');
  let recipient = await makeWildMage('Pending sheep');
  const targetsPath = `/desktop/combat/${helper.id}/bend-luck-targets`;
  assert.deepEqual((await request<{ candidates: Array<{ casterId: number; casterRevision: number; castId: string; issue?: string; forceDamage: number; plane: string }> }>('GET', targetsPath)).candidates, []);
  async function mageAction(mage: CharacterRecord, selection: Record<string, unknown>) {
    const requestId = crypto.randomUUID();
    return {requestId, record: await request('POST', `/characters/${mage.id}/actions`, {
      type: 'resolveClassAction', expectedRevision: mage.revision, requestId, selection,
    })};
  }
  const paidSpell = await mageAction(recipient, {ability: 'cast-spell', spellId: 'misty-step', pool: 'regular', slotLevel: 2});
  const surge = await mageAction(paidSpell.record, {ability: 'wild-magic-surge', castId: paidSpell.requestId, reason: 'check', dmRequires: true, roll: 1});
  recipient = (await mageAction(surge.record, {ability: 'wild-surge-roll', id: surge.requestId, rolls: [77]})).record;
  recipient = (await mageAction(recipient, {
    ability: 'wild-surge-effect', id: surge.requestId, polymorph: {componentsAvailable: true, shapechanger: false, rolls: [12]},
  })).record;
  const list = (await request<{ candidates: Array<{ casterId: number; casterRevision: number; castId: string; issue?: string; forceDamage: number; plane: string }> }>('GET', targetsPath)).candidates;
  assert.equal(list.length, 1);
  const {characterId, revision, castId, rollId, name, total} = list[0];
  assert.equal(characterId, recipient.id);
  assert.equal(revision, recipient.revision);
  assert.equal(total, 12);
  const helperView = (await request<CombatView>('GET', `/desktop/combat/${helper.id}`)).classActions.sorcerer;
  assert.equal(helperView.bendLuck.ready, true);
  assert.equal(helperView.availablePoints, 6);
  const luck = await mageAction(helper, {
    ability: 'bend-luck', target: name, kind: 'saving-throw', original: total, direction: 'bonus', roll: 4,
    otherVisibleCreature: true, beforeEffects: true, targetSave: {characterId, revision, castId, rollId},
    visual: {observerId: helperView.bendLuck.observerId, revision: helperView.bendLuck.revision, target: name,
      targetInvisible: false, otherObstruction: false, fog: []},
  });
  const refreshed = (await request<{ candidates: Array<{ casterId: number; casterRevision: number; castId: string; issue?: string; forceDamage: number; plane: string }> }>('GET', targetsPath)).candidates[0];
  assert.equal(refreshed.total, 16);
  assert.equal(refreshed.rollId, luck.requestId);
  assert.equal(refreshed.revision, revision + 1);
  recipient = await request('GET', `/characters/${characterId}`);
  await mageAction(recipient, {ability: 'wild-surge-polymorph-resolve', castId, rollId: refreshed.rollId});
  assert.deepEqual((await request<{ candidates: Array<{ casterId: number; casterRevision: number; castId: string; issue?: string; forceDamage: number; plane: string }> }>('GET', targetsPath)).candidates, []);

  let aberrant = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Pliable sorcerer', race_id: 'human', class_id: 'sorcerer', subclass_id: 'aberrant-mind', level: 14,
    max_hp: 55, current_hp: 50, _classes: [{class_id: 'sorcerer', subclass_id: 'aberrant-mind', level: 14}],
    _features: ['font-of-magic', 'aberrant-mind--revelation-in-flesh--lvl14'].map(feature_id => ({feature_id, name: feature_id})),
  }), 201);
  const fleshView = async () => (await request<CombatView>('GET', `/desktop/combat/${aberrant.id}`)).classActions.sorcerer.flesh;
  aberrant = (await mageAction(aberrant, {ability: 'revelation-in-flesh', benefits: ['pliable', 'flight']})).record;
  assert.equal((await fleshView()).flight, 30);
  aberrant = (await mageAction(aberrant, {ability: 'apply-self-effect', kind: 'other', name: 'Rope', conditions: ['restrained']})).record;
  const restrained = await fleshView();
  assert.equal(restrained.canMove, false);
  assert.equal(restrained.escapes[0].remaining, 30);
  aberrant = (await mageAction(aberrant, {
    ability: 'flesh-escape', effectId: restrained.escapes[0].id, condition: 'restrained', nonmagical: true, movementAvailable: true,
  })).record;
  const free = await fleshView();
  assert.equal(free.canMove, true);
  assert.deepEqual(free.escapes, []);
  assert.deepEqual(free.passage, [{walking: false, costPerFoot: 1, remaining: 25}]);

  let shadow = await request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Hound caster', race_id: 'human', class_id: 'sorcerer', subclass_id: 'shadow-magic', level: 6,
    max_hp: 40, current_hp: 40, _classes: [{class_id: 'sorcerer', subclass_id: 'shadow-magic', level: 6}],
    _features: ['font-of-magic', 'shadow-magic--hound-of-ill-omen--lvl6'].map(feature_id => ({feature_id, name: feature_id})),
    _spells: [{spell_id: 'thunderwave', spellcasting_source: 'sorcerer'}],
  }), 201);
  const shadowView = () => request<CombatView>('GET', `/desktop/combat/${shadow.id}`);
  assert.equal((await shadowView()).classActions.sorcerer.hounds.ready, true);
  const thunderCard = (await shadowView()).spells.find((row: {spellId: string}) => row.spellId === 'thunderwave');
  assert.match(thunderCard.summary.en.roll, /^CON DC \d+$/);
  assert.match(thunderCard.summary.en.damage, /2d8 Thunder/);
  const summon = await mageAction(shadow, {
    ability: 'hound-of-ill-omen', target: 'Guard', visibleWithin120: true, unoccupiedWithin30: true, initiative: 10,
  });
  shadow = (await mageAction(summon.record, {ability: 'hound-position', id: summon.requestId, distance: 5, confirmed: true})).record;
  const thunder = await mageAction(shadow, {
    ability: 'cast-spell', spellId: 'thunderwave', pool: 'regular', slotLevel: 1,
    targets: {targets: [{name: 'Guard', metamagic: false}, {name: 'Mage', metamagic: false}],
      eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false},
  });
  shadow = thunder.record;
  async function thunderTargets() {
    return (await shadowView()).casts.find((row: Record<string, unknown>) => row.id === thunder.requestId).saves.targets;
  }
  const affected = await thunderTargets();
  assert.deepEqual(affected[0].houndIds, [summon.requestId]);
  assert.equal(affected[0].saveModes.normal.mode, 'disadvantage');
  assert.equal(affected[0].saveModes.advantage.mode, 'normal');
  assert.deepEqual(affected[1].houndIds, []);
  const settled = await mageAction(shadow, {
    ability: 'spell-target-save', castId: thunder.requestId, index: 0, number: 1, saveAbility: 'con', result: 'roll', rolls: [19, 2],
  });
  const sessionNote = {id: crypto.randomUUID(), at: new Date().toISOString(), text: 'Guard failed his save'};
  shadow = await request('PUT', `/characters/${shadow.id}`, {
    combat_state_json: JSON.stringify({...JSON.parse(settled.record.combat_state_json), notes: [sessionNote]}),
  });
  const activity = (await shadowView()).activity;
  assert.deepEqual(activity.find(row => row.id === sessionNote.id), {
    ...sessionNote, kind: 'note', savingThrow: false,
  });
  const savingThrow = activity.find(row => row.id === settled.requestId);
  assert.ok(savingThrow && savingThrow.kind !== 'note' && savingThrow.savingThrow);
  assert.ok(savingThrow.detail && savingThrow.detailEn);
  assert.equal(activity.filter(row => row.id === settled.requestId).length, 1);
  const castEntry = activity.find(row => row.id === thunder.requestId);
  assert.ok(castEntry?.kind === 'cast');
  assert.match(castEntry.detailEn, /slot/);
  shadow = (await mageAction(shadow, {ability: 'hound-position', id: summon.requestId, distance: 15, confirmed: true})).record;
  shadow = (await mageAction(shadow, {ability: 'spell-save-applied', castId: thunder.requestId, index: 0, saveId: settled.requestId})).record;
  const applied = (await thunderTargets())[0];
  assert.deepEqual(applied.houndIds, []);
  assert.deepEqual(applied.saves[0].houndIds, [summon.requestId]);
  assert.equal(applied.saves[0].total, 2);

  const draconic = await request('POST', '/characters', {
    name: 'Red dragon sorcerer', race_id: 'human', class_id: 'sorcerer', subclass_id: 'draconic', level: 7,
    max_hp: 45, current_hp: 45, ability_scores_json: '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
    _classes: [{class_id: 'sorcerer', subclass_id: 'draconic', level: 7}],
    _features: ['spellcasting-sorcerer', 'font-of-magic', 'dragon-ancestor', 'elemental-affinity']
      .map(feature_id => ({feature_id, name: feature_id})),
    _rule_choices: [{choice_id: 'choice--class-feature--dragon-ancestor--1--1', owner_type: 'class_feature',
      owner_id: 'dragon-ancestor', option_type: 'class_feature', option_id: 'draconic--option--red-dragon', class_id: 'sorcerer', level: 1}],
    _spells: [{spell_id: 'wall-of-fire', spellcasting_source: 'sorcerer'}],
  }, 201);
  const wall = await mageAction(draconic, {ability: 'cast-spell', spellId: 'wall-of-fire', pool: 'regular', slotLevel: 4});
  const draconicView = () => request<CombatView>('GET', `/desktop/combat/${draconic.id}`);
  const wallView = (view: CombatView) => view.casts.find((row: {id: string}) => row.id === wall.requestId);
  const wallDraft = wallView(await draconicView());
  assert.equal(wallDraft.affinity.type, 'fire');
  assert.equal(wallDraft.affinity.bonus, 4);
  assert.equal(wallDraft.affinity.canResist, true);
  assert.deepEqual(wallDraft.stages.find((stage: {id: string}) => stage.id === 'burn').affinityParts, {'': ['spell-base']});
  await mageAction(wall.record, {
    ability: 'spell-stage-damage', castId: wall.requestId, index: 0, stageId: 'burn', target: 'Guard',
    damageTriggered: true,
    elementalAffinity: {partId: 'spell-base', spellDamageNow: true, resistance: true},
  });
  const draconicAfter = await draconicView(), wallAfter = wallView(draconicAfter);
  assert.equal(wallAfter.affinity, undefined);
  assert.equal(wallAfter.rolls.affinityUsed.resistance, true);
  const wallDamage = wallAfter.rolls.instances[0].damage;
  const wallDice = wallDamage.parts[0].dice as {value: number}[];
  assert.equal(wallDice.length, 5);
  assert.equal(wallDamage.total, wallDice.reduce((sum, die) => sum + die.value, 4));
  assert.equal(draconicAfter.classActions.sorcerer.affinityResistance.remainingSeconds, 3600);
  console.log('Desktop combat sequences: initiative, bound damage, returned missiles, Favored by the Gods, Trance, linked Bend Luck, movement, hound saves and Elemental Affinity passed');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
