import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopCombatView } from '../server/desktop-routes.js';
import type { CharacterRecord } from '../shared/character-document.js';
import type { DesktopCall } from '../server/desktop-transport.js';
import { DRUID_FEATURES as F } from '../shared/wild-shape-forms.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-wild-shape-'));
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
type NaturalPlan = ReturnType<typeof import('../server/desktop-druid-natural.js').desktopNaturalDamage>;

async function call<T = CharacterRecord>(method: DesktopCall['method'], path: string, body?: unknown, status = 200) {
  const result = await dispatchDesktopCall(app, {method, path: `/api${path}`, body: trackedCreationBody(path, method, body)});
  assert.equal(result.status, status, JSON.stringify(result.body));
  return result.body as T;
}
function create() {
  return call('POST', '/characters', {
    name: 'Desktop Moon druid', race_id: 'human', class_id: 'druid', subclass_id: 'moon', level: 10, max_hp: 30, current_hp: 21,
    ability_scores_json: '{"str":10,"dex":12,"con":14,"int":14,"wis":18,"cha":12}',
    _classes: [{class_id: 'druid', subclass_id: 'moon', level: 10}],
    _features: [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{equipment_id: 'quarterstaff', quantity: 1, is_equipped: 1}, {equipment_id: 'rations-1-day', quantity: 3}],
  }, 201);
}
async function action(id: number, selection: Record<string, unknown>, status = 200) {
  const {revision} = await call('GET', `/characters/${id}`);
  return call('POST', `/characters/${id}/actions`, {
    type: 'resolveClassAction', expectedRevision: revision, requestId: crypto.randomUUID(), selection,
  }, status);
}
async function turn(id: number) {
  await action(id, {ability: 'next-turn'});
  await action(id, {ability: 'start-own-turn'});
}
const fetchCombat = (id: number) => call<CombatView>('GET', `/desktop/combat/${id}`);

try {
  await initDatabases();
  const actor = await create();
  const view = () => fetchCombat(actor.id);
  const controls = async () => (await view()).classActions.druidControls;
  const initial = await controls();
  const [staff, rations] = initial.inventory as {itemKey: string}[];
  function equipment(plan: CombatView['classActions']['druidControls'], key: string) {
    const item = plan.inventory.find(row => row.itemKey === key);
    assert.ok(item);
    return item;
  }
  await action(actor.id, {ability: 'wild-shape', formId: 'wolf', timing: 'bonus', seen: true, equipmentChoices: [
    {itemKey: rations.itemKey, mode: 'dropped'},
  ]});
  const beforeHeal = await view();
  assert.equal(beforeHeal.profileProjection.form, 'wild-shape');
  assert.equal(beforeHeal.profileProjection.abilityScores.str, 12);
  const shapeId = beforeHeal.classActions.druid.shape.id;
  assert.equal(equipment(beforeHeal.classActions.druidControls, staff.itemKey).mode, 'merged');
  assert.equal(equipment(beforeHeal.classActions.druidControls, rations.itemKey).mode, 'dropped');
  assert.equal(beforeHeal.spellCasting.inventory.length, 0);
  assert.deepEqual(beforeHeal.classActions.druidControls.body, {hp: 21, max: 30});
  assert.equal(beforeHeal.classActions.druidControls.movement.walk, 40);
  assert.deepEqual(beforeHeal.classActions.druidControls.transform, ['action']);
  await action(actor.id, {ability: 'receive-damage', amount: 8, damageType: 'force'});
  await turn(actor.id);
  const searchFixture = process.env.DND_FLUTTER_SHAPE_ACTION_FIXTURE;
  const activeFormView = await view();
  assert.ok(activeFormView.actions.some(row => row.classAbility === 'wild-shape' && row.category === 'bonus'));
  assert.ok(activeFormView.classActions.druidControls.formActions.some(row => row.name === '啮咬' && row.melee));
  const activeFormActor = searchFixture ? await call('GET', `/characters/${actor.id}`) : undefined;
  await action(actor.id, {ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 2, rolls: [1, 2]});
  const healed = await view();
  assert.equal(healed.classActions.druid.shape.currentHp, 6);
  assert.equal(healed.classActions.druidControls.heal.total, 3);
  assert.equal(healed.resources.find((slot: {id: string}) => slot.id === 'regular:2').remaining, 2);
  assert.equal(healed.classActions.druidControls.body.hp, 21);
  await action(actor.id, {ability: 'wild-shape-time', seconds: 30});
  assert.equal((await view()).classActions.druid.shape.remainingSeconds, healed.classActions.druid.shape.remainingSeconds - 30);
  await turn(actor.id);
  await action(actor.id, {ability: 'recover-form-equipment', itemKey: rations.itemKey, shapeId, interactionConfirmed: true}, 400);
  await action(actor.id, {ability: 'end-wild-shape'});
  const endedFormView = await view();
  assert.equal(endedFormView.profileProjection.form, undefined);
  assert.deepEqual(endedFormView.classActions.druidControls.formActions, []);
  if (searchFixture && activeFormActor) {
    const catalogue = await call<unknown>('GET', `/characters/${actor.id}/wild-shape-forms`);
    writeFileSync(searchFixture, JSON.stringify({
      character: activeFormActor,
      active: activeFormView,
      ended: endedFormView,
      catalogue,
    }));
  }
  assert.equal(equipment(await controls(), rations.itemKey).mode, 'dropped');
  await action(actor.id, {ability: 'recover-form-equipment', itemKey: rations.itemKey, shapeId: null, interactionConfirmed: true});
  assert.equal(equipment(await controls(), rations.itemKey).mode, 'retained');

  const paladin = await call('POST', '/characters', {
    name: 'Desktop natural damage preview', race_id: 'human', class_id: 'druid', subclass_id: 'moon', level: 4,
    max_hp: 28, current_hp: 28, ability_scores_json: '{"str":13,"dex":12,"con":14,"int":10,"wis":14,"cha":14}',
    _classes: [{class_id: 'druid', subclass_id: 'moon', level: 2}, {class_id: 'paladin', level: 2}],
    _features: [F.wildShape, F.circleForms, F.combatWildShape, 'divine-smite'].map(feature_id => ({feature_id, name: feature_id})),
  }, 201);
  await action(paladin.id, {ability: 'wild-shape', formId: 'wolf', timing: 'bonus', seen: true, mergeEquipment: true});
  const paladinShape = (await fetchCombat(paladin.id)).classActions.druid.shape;
  const paladinBite = paladinShape.form.actions.find(row => row.nameEn === 'Bite');
  assert.ok(paladinBite);
  const selection = {shapeId: paladinShape.id, actionId: paladinBite.id, target: 'Crypt Guard'};
  const previewPath = `/desktop/combat/${paladin.id}/natural-damage-plan`;
  // The derived view is regenerated on every read. Compare the stored character fields.
  const persisted = (character: CharacterRecord) => {
    const record = { ...character };
    delete record.derived;
    return record;
  };
  const beforeHit = await call('GET', `/characters/${paladin.id}`);
  const fresh = await call<NaturalPlan>('POST', previewPath, selection);
  assert.equal(fresh.normal?.parts[0].count, 2);
  assert.equal(fresh.critical?.parts[0].count, 4);
  assert.deepEqual(persisted(await call('GET', `/characters/${paladin.id}`)), persisted(beforeHit));

  await action(paladin.id, {ability: 'wild-shape-roll', ...selection, kind: 'attack', rolls: [20]});
  const captured = (await fetchCombat(paladin.id)).classActions.druid.singleAttacks.at(-1);
  assert.ok(captured);
  const damage = {...selection, singleId: captured.id,
    classOptions: {smite: {pool: 'regular', level: 1, undeadOrFiend: true}}};
  const locked = await call('GET', `/characters/${paladin.id}`);
  const plan = await call<NaturalPlan>('POST', previewPath, {...damage, expectedRevision: locked.revision});
  assert.equal(plan.normal, undefined);
  assert.equal(plan.critical?.ready, true);
  assert.deepEqual(plan.critical?.parts.map(part => [part.damageType, part.count, part.die]), [
    ['piercing', 4, 4], ['radiant', 6, 8],
  ]);
  await call('POST', previewPath, {...damage, target: 'Another Guard'}, 400);
  await call('POST', previewPath, {...damage, expectedRevision: locked.revision - 1}, 409);
  assert.deepEqual(persisted(await call('GET', `/characters/${paladin.id}`)), persisted(locked));
  await action(paladin.id, {ability: 'wild-shape-roll', ...damage, kind: 'damage', hit: true, rolls: Array(10).fill(1)});
  const previewCompared = await fetchCombat(paladin.id);
  assert.equal(previewCompared.history[0].critical, true);
  assert.deepEqual(previewCompared.history[0].rows.map(row => [row.damageType, row.dice.length]),
    plan.critical?.parts.map(part => [part.damageType, part.count]));
  assert.equal(JSON.parse((await call('GET', `/characters/${paladin.id}`)).spell_slots_used_json)[0], 1);
  await call('POST', previewPath, damage, 400);

  const earth = await create();
  const earthView = () => fetchCombat(earth.id);
  const earthStaff = (await earthView()).classActions.druidControls.inventory[0];
  await action(earth.id, {ability: 'wild-shape', formId: 'earth-elemental', timing: 'bonus', seen: true, equipmentChoices: [
    {itemKey: earthStaff.itemKey, mode: 'retained', fitConfirmed: true},
  ]});
  const earthShape = await earthView();
  assert.equal(earthShape.classActions.druidControls.traits.siege, true);
  const weapon = {ability: 'weapon-roll', weaponId: 'quarterstaff',
    options: {ability: 'str', delivery: 'melee', grip: 'one'}};
  const attack = { ...weapon, kind: 'attack', context: {formTarget: {target: 'Stone Gate', creature: false}} };
  await action(earth.id, {...attack, rolls: [1]});
  const earthMiss = (await earthView()).classActions.druid.weaponHits.at(-1);
  assert.equal(earthMiss.natural, 1);
  assert.equal(earthMiss.target.target, 'Stone Gate');
  assert.equal(earthMiss.target.creature, false);
  const looseDamage = {...weapon, kind: 'damage', hit: true};
  await action(earth.id, looseDamage, 400);
  await action(earth.id, {...looseDamage, context: {formAttackId: earthMiss.id}}, 400);
  await action(earth.id, {ability: 'wild-shape-weapon-miss', hitId: earthMiss.id});
  assert.ok(!(await earthView()).classActions.druid.weaponHits.some((entry: {id: string; completed: boolean}) =>
    entry.id === earthMiss.id && !entry.completed));
  await action(earth.id, {ability: 'wild-shape-weapon-miss', hitId: earthMiss.id}, 400);
  await turn(earth.id);
  await action(earth.id, {...attack, rolls: [12]});
  const earthHit = (await earthView()).classActions.druid.weaponHits.at(-1);
  await action(earth.id, {...looseDamage, context: {formAttackId: earthHit.id}});
  const smashed = await earthView();
  assert.ok(!smashed.classActions.druid.weaponHits.some((entry: {id: string; completed: boolean}) =>
    entry.id === earthHit.id && !entry.completed));
  assert.match(smashed.history[0].nameEn, /Siege Monster/);
  assert.equal(smashed.history[0].total % 2, 0);

  const water = await create();
  const waterView = async () => (await fetchCombat(water.id)).classActions;
  await action(water.id, {ability: 'wild-shape', formId: 'water-elemental', timing: 'bonus', mergeEquipment: true});
  const waterShape = (await waterView()).druid.shape;
  assert.deepEqual((await waterView()).druidControls.formActionSources, ['normal']);
  assert.equal((await waterView()).druidControls.traits.waterFreeze, true);
  await action(water.id, {ability: 'receive-damage', amount: 4, damageType: 'cold'});
  const frozen = (await waterView()).druidControls;
  assert.equal(frozen.traits.frozen, true);
  assert.equal(frozen.movement.walk, 10);
  assert.equal(frozen.movement.swim, 70);
  await action(water.id, {ability: 'wild-shape-area', shapeId: waterShape.id, kind: 'whelm', targets: [
    {target: 'Guard', size: 'Large', inSpace: true}, {target: 'Scout', size: 'Small', inSpace: true},
  ], damageRolls: [3, 5]});
  const [guard, scout] = (await waterView()).druidControls.specials;
  assert.equal(guard.initial.raw, scout.initial.raw);
  assert.equal(guard.initial.raw, 12);
  for (const effect of [guard, scout]) {
    await action(water.id, {ability: 'wild-shape-special-save', id: effect.id, outcome: 'failed'});
    await action(water.id, {ability: 'wild-shape-special-apply', id: effect.id});
  }
  assert.equal((await waterView()).druidControls.specials[0].canContain, true);
  await action(water.id, {ability: 'wild-shape-whelm-capture', id: guard.id, capture: true});
  assert.equal((await waterView()).druidControls.specials[1].capacity, false);
  await action(water.id, {ability: 'wild-shape-whelm-capture', id: scout.id, capture: false});
  await action(water.id, {ability: 'wild-shape-special-apply', id: guard.id});
  await turn(water.id);
  const beforeRevert = await waterView();
  assert.equal(beforeRevert.druidControls.specials[0].tickTurn, beforeRevert.turn);
  await action(water.id, {ability: 'end-wild-shape'});
  const owed = (await waterView()).druidControls.specials[0];
  assert.equal(owed.status, 'ended');
  assert.equal(owed.tickTurn, beforeRevert.turn);
  await action(water.id, {ability: 'wild-shape-special-apply', id: guard.id});
  await action(water.id, {ability: 'wild-shape-special-tick', id: guard.id, triggerTurn: owed.tickTurn});
  assert.equal((await waterView()).druidControls.specials[0].result.stage, 'ongoing');

  const spider = await create();
  const spiderView = async () => (await fetchCombat(spider.id)).classActions;
  await action(spider.id, {ability: 'wild-shape', formId: 'giant-spider', timing: 'bonus', seen: true, mergeEquipment: true});
  const spiderStart = await spiderView(), spiderShape = spiderStart.druid.shape.id;
  const web = spiderStart.druidControls.formActions.find((row: {name: string}) => row.name === '蛛网');
  const bite = spiderStart.druidControls.formActions.find((row: {name: string}) => row.name === '啮咬');
  assert.equal(web.hit.web, true);
  assert.equal(web.melee, false);
  assert.equal(bite.venom.formula, '2d8');
  assert.equal(bite.melee, true);
  await action(spider.id, {ability: 'wild-shape-roll', shapeId: spiderShape, actionId: web.id,
    kind: 'attack', target: 'Sentry', rolls: [20]});
  const afterWeb = await spiderView(), webTarget = afterWeb.druid.targets[0];
  assert.equal(afterWeb.druid.singleAttacks.length, 0);
  assert.equal(afterWeb.druid.shape.spentActions[web.id].spentTurn, afterWeb.turn);
  assert.equal(webTarget.status, 'pending-hit');
  await action(spider.id, {ability: 'wild-shape-web-hit', id: webTarget.id, hit: false}, 400);
  await action(spider.id, {ability: 'wild-shape-web-hit', id: webTarget.id, hit: true});
  await turn(spider.id);
  await action(spider.id, {ability: 'wild-shape-recharge', shapeId: spiderShape, actionId: web.id, roll: 6});
  assert.equal((await spiderView()).druid.shape.spentActions[web.id], undefined);
  await action(spider.id, {ability: 'wild-shape-roll', shapeId: spiderShape, actionId: bite.id,
    kind: 'attack', target: 'Sentry', rolls: [12, 13]});
  const hit = (await spiderView()).druid.singleAttacks[0];
  await action(spider.id, {ability: 'wild-shape-roll', shapeId: spiderShape, actionId: bite.id, singleId: hit.id,
    kind: 'damage', hit: true, target: 'Sentry', rolls: [4]});
  const venom = (await spiderView()).druid.venom[0];
  await action(spider.id, {ability: 'end-wild-shape'});
  assert.equal((await spiderView()).druidControls.active, false);
  await action(spider.id, {ability: 'wild-shape-web-damage', id: webTarget.id, amount: 3, damageType: 'fire'});
  assert.equal((await spiderView()).druid.targets[0].reason, 'web-destroyed');
  await action(spider.id, {ability: 'wild-shape-venom', id: venom.id, outcome: 'passed', rolls: [8, 7], resistant: true});
  const finalVenom = (await spiderView()).druid.venom[0];
  assert.equal(finalVenom.result.rolled, 15);
  assert.equal(finalVenom.result.damage, 3);
  await action(spider.id, {ability: 'wild-shape-venom-applied', id: venom.id, reducedToZero: true});
  assert.equal((await spiderView()).druid.venom[0].applied, true);

  const lion = await create();
  const lionView = async () => (await fetchCombat(lion.id)).classActions;
  await action(lion.id, {ability: 'wild-shape', formId: 'lion', timing: 'action', seen: true, mergeEquipment: true});
  await turn(lion.id);
  const lionStart = await lionView(), lionShape = lionStart.druid.shape.id;
  const claw = lionStart.druidControls.formActions.find((row: {name: string}) => row.name === '爪击');
  await action(lion.id, {ability: 'wild-shape-roll', shapeId: lionShape, actionId: claw.id,
    kind: 'attack', target: 'Guard', charge: true, rolls: [13]});
  const clawStrike = (await lionView()).druid.singleAttacks[0];
  await action(lion.id, {ability: 'wild-shape-roll', shapeId: lionShape, actionId: claw.id, singleId: clawStrike.id,
    kind: 'damage', hit: true, target: 'Guard', rolls: [4]});
  const prone = (await lionView()).druid.targets[0];
  await action(lion.id, {ability: 'wild-shape-target-save', id: prone.id, outcome: 'failed'});
  await action(lion.id, {ability: 'wild-shape-target-apply', id: prone.id});
  await action(lion.id, {ability: 'wild-shape-roll', shapeId: lionShape, actionId: prone.bonus.actionId, bonusId: prone.id,
    kind: 'attack', target: 'Guard', creature: true, targetProne: true, rolls: [9, 14]});
  await action(lion.id, {ability: 'wild-shape-target-end', id: prone.id, reason: 'stood-up'});
  await action(lion.id, {ability: 'close-wild-shape-target', id: prone.id}, 400);
  await action(lion.id, {ability: 'wild-shape-bonus-miss', shapeId: lionShape, bonusId: prone.id});
  await action(lion.id, {ability: 'close-wild-shape-target', id: prone.id});
  assert.equal((await lionView()).druid.targets.length, 0);

  const octopus = await create();
  const octopusView = async () => (await fetchCombat(octopus.id)).classActions.druidControls;
  await action(octopus.id, {ability: 'wild-shape', formId: 'giant-octopus', timing: 'action', seen: true, mergeEquipment: true});
  await turn(octopus.id);
  const octopusShape = (await fetchCombat(octopus.id)).classActions.druid.shape.id;
  assert.deepEqual((await octopusView()).traits.ink, {radius: 20, spent: false});
  await action(octopus.id, {ability: 'wild-shape-ink', shapeId: octopusShape, underwater: true, location: 'Cave pool'});
  const ink = (await octopusView()).traits.inkClouds[0];
  assert.equal(ink.dashReady, true);
  assert.equal((await octopusView()).traits.ink.spent, true);
  await action(octopus.id, {ability: 'wild-shape-ink-dash', id: ink.id});
  assert.equal((await octopusView()).traits.inkClouds[0].dashReady, false);
  assert.equal((await octopusView()).traits.inkClouds[0].dashUsed, true);
  await action(octopus.id, {ability: 'wild-shape-ink-dash', id: ink.id}, 400);
  await turn(octopus.id);
  await action(octopus.id, {ability: 'end-wild-shape'});
  await action(octopus.id, {ability: 'wild-shape-ink-time', seconds: 11});
  assert.equal((await octopusView()).traits.inkClouds[0].remainingSeconds, 43);
  await action(octopus.id, {ability: 'wild-shape-ink-dispersed', id: ink.id, currentConfirmed: true});
  await action(octopus.id, {ability: 'close-wild-shape-trait', id: ink.id, kind: 'ink'}, 400);
  await action(octopus.id, {ability: 'wild-shape-trait-apply', id: ink.id, kind: 'ink'});
  await action(octopus.id, {ability: 'close-wild-shape-trait', id: ink.id, kind: 'ink'});
  assert.equal((await octopusView()).traits.inkClouds.length, 0);

  const fire = await create();
  const fireView = async () => (await fetchCombat(fire.id)).classActions;
  await action(fire.id, {ability: 'wild-shape', formId: 'fire-elemental', timing: 'bonus', mergeEquipment: true});
  const fireStart = await fireView(), fireId = fireStart.druid.shape.id;
  assert.equal(fireStart.druidControls.traits.waterSusceptibility, true);
  await action(fire.id, {ability: 'wild-shape-water', shapeId: fireId, cause: 'moved', units: 4, confirmed: true, resistant: true});
  assert.equal((await fireView()).druidControls.traits.waterDamage.total, 0);
  assert.equal((await fireView()).druid.shape.currentHp, fireStart.druid.shape.currentHp);
  await action(fire.id, {ability: 'receive-damage', amount: fireStart.druid.shape.currentHp - 2, damageType: 'force'});
  await action(fire.id, {ability: 'wild-shape-water', shapeId: fireId, cause: 'splashed', units: 5, confirmed: true, vulnerable: true});
  const exposed = await fireView();
  assert.equal(exposed.druidControls.active, false);
  assert.equal(exposed.druidControls.traits.waterDamage.total, 10);
  assert.equal(exposed.druidControls.body.hp, 13);

  const stirge = await create();
  const stirgeView = async () => (await fetchCombat(stirge.id)).classActions;
  await action(stirge.id, {ability: 'wild-shape', formId: 'stirge', timing: 'bonus', seen: true, mergeEquipment: true});
  const stirgeStart = await stirgeView(), stirgeShape = stirgeStart.druid.shape.id;
  const blood = stirgeStart.druidControls.formActions.find((row: {name: string}) => row.name === '吸血');
  await action(stirge.id, {ability: 'wild-shape-roll', shapeId: stirgeShape, actionId: blood.id,
    kind: 'attack', target: 'Lookout', rolls: [14]});
  const drainStrike = (await stirgeView()).druid.singleAttacks[0];
  await action(stirge.id, {ability: 'wild-shape-roll', shapeId: stirgeShape, actionId: blood.id, singleId: drainStrike.id,
    kind: 'damage', hit: true, target: 'Lookout', rolls: [4]});
  const attached = (await stirgeView()).druidControls.traits, drain = attached.bloodDrains[0];
  assert.equal(attached.attached, true);
  assert.equal(drain.selfReady, true);
  await action(stirge.id, {ability: 'wild-shape-trait-apply', id: drain.id, kind: 'drain'});
  await turn(stirge.id);
  const turnWithDrain = await stirgeView();
  assert.deepEqual(turnWithDrain.druidControls.traits.bloodDrains[0].pendingTurns, [turnWithDrain.turn]);
  await action(stirge.id, {ability: 'end-wild-shape'});
  const detached = (await stirgeView()).druidControls.traits.bloodDrains[0];
  assert.equal(detached.attached, false);
  assert.equal(detached.reason, 'form-ended');
  assert.equal(detached.selfReady, false);
  await action(stirge.id, {ability: 'wild-shape-drain-tick', id: drain.id, triggerTurn: turnWithDrain.turn}, 400);
  await action(stirge.id, {ability: 'wild-shape-trait-apply', id: drain.id, kind: 'drain'});
  await action(stirge.id, {ability: 'wild-shape-drain-tick', id: drain.id, triggerTurn: turnWithDrain.turn, roll: 4});
  const bloodLoss = (await stirgeView()).druidControls.traits.bloodDrains[0];
  assert.equal(bloodLoss.result.total, 7);
  assert.equal(bloodLoss.applied, false);

  const hyena = await create();
  const hyenaView = async () => (await fetchCombat(hyena.id)).classActions;
  await action(hyena.id, {ability: 'wild-shape', formId: 'giant-hyena', timing: 'action', seen: true, mergeEquipment: true});
  await turn(hyena.id);
  const hyenaStart = await hyenaView(), hyenaShape = hyenaStart.druid.shape.id;
  const jaw = hyenaStart.druidControls.formActions.find((row: {name: string}) => row.name === '啮咬');
  await action(hyena.id, {ability: 'wild-shape-roll', shapeId: hyenaShape, actionId: jaw.id,
    kind: 'attack', target: 'Guard', rolls: [13]});
  const jawStrike = (await hyenaView()).druid.singleAttacks[0];
  await action(hyena.id, {ability: 'wild-shape-roll', shapeId: hyenaShape, actionId: jaw.id, singleId: jawStrike.id,
    kind: 'damage', hit: true, target: 'Guard', rolls: [4, 5]});
  const available = (await hyenaView()).druidControls.traits.rampage;
  assert.equal(available.canStart, true);
  assert.equal(available.limit, 25);
  await action(hyena.id, {ability: 'wild-shape-rampage', hitId: available.hits[0].id, movement: 25, reducedToZero: true});
  const paid = (await hyenaView()).druidControls.traits.rampage;
  assert.equal(paid.canStart, false);
  assert.equal(paid.canBite, true);
  await action(hyena.id, {ability: 'wild-shape-roll', shapeId: hyenaShape, actionId: jaw.id, source: 'rampage',
    rampageId: paid.paid.id, kind: 'attack', target: 'Guard B', rolls: [20]});
  const followUp = await hyenaView();
  assert.equal(followUp.druidControls.traits.rampage.canBite, false);
  await action(hyena.id, {ability: 'wild-shape-roll', shapeId: hyenaShape, actionId: jaw.id,
    singleId: followUp.druid.singleAttacks[0].id, kind: 'damage', hit: true, target: 'Guard B', rolls: [1, 2, 3, 4]});
  assert.equal((await fetchCombat(hyena.id)).history[0].total, 13);
  const retired = await create();
  await action(retired.id, {ability: 'wild-shape', formId: 'wolf', timing: 'action', seen: true, mergeEquipment: true});
  const retained = (await fetchCombat(retired.id)).classActions.druid.shape;
  const retiredCharacter = await call('PUT', `/characters/${retired.id}`, {
    _classes: [{class_id: 'fighter', level: 10}], _features: [],
  });
  const retiredView = await fetchCombat(retired.id);
  assert.equal(retiredView.classActions.druid.shape.id, retained.id);
  assert.equal(retiredView.classActions.druidControls.limits.enabled, false);
  assert.equal(retiredView.classActions.druidControls.active, true);
  assert.equal(retiredView.actions.some((row) => row.classAbility === 'wild-shape'), false);
  if (process.env.DND_FLUTTER_RETAINED_SHAPE_FIXTURE) {
    const portable = await call<unknown>('GET', `/characters/${retired.id}/export`);
    writeFileSync(process.env.DND_FLUTTER_RETAINED_SHAPE_FIXTURE, JSON.stringify({
      character: retiredCharacter, view: retiredView, portable,
    }));
  }
  await action(retired.id, {ability: 'end-wild-shape'});
  assert.equal((await fetchCombat(retired.id)).classActions.druid.shape, null);
  console.log('Desktop Wild Shape: retained form after changing class, gear, healing, Whelm, Web, venom, Pounce, Ink Cloud, Freeze, water exposure, Blood Drain and Rampage passed');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
