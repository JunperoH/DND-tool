import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE } from '../shared/wild-shape-forms.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import { abilityCheckBonus } from '../shared/ability-checks.js';
const base = process.env.API_BASE;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (r: { combat_state_json: string }) => readCombatState(r.combat_state_json);
const shape = (r: { combat_state_json: string }) => state(r).classState.druid.shape;
const uses = (r: { feature_resources_json: string }) => JSON.parse(r.feature_resources_json)[WILD_SHAPE_RESOURCE]?.used ?? 0;
const moon = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape];
const transform = (formId = 'wolf', timing: 'action' | 'bonus' = 'bonus'): ClassCombatSelection => ({ ability: 'wild-shape', formId, timing, seen: true, mergeEquipment: true });
async function create(level = 6, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Druid runtime acceptance', race_id: 'human', class_id: 'druid', level,
    max_hp: 30, current_hp: 21, ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}', skill_prof_json: '["athletics"]',
    _classes: [{ class_id: 'druid', level }], _features: moon.map(feature_id => ({ feature_id, name: feature_id })),
    _spells: ['cure-wounds', 'barkskin', 'produce-flame', 'goodberry'].map(spell_id => ({ spell_id, spellcasting_source: 'druid', is_prepared: 1 })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1, is_equipped: 1 }], ...extra });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: before.revision };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  const responseBody = await response.text();
  assert.equal(response.status, status, `${selection.ability}: ${responseBody}`);
  if (status !== 200) for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'life_status', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used', 'hit_dice_used']) assert.deepEqual((await read(id))[field], before[field], `rollback ${field}`);
  return { record: JSON.parse(responseBody), command };
}
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id), response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) assert.equal((await read(id)).revision, before.revision);
  return response.json();
}
async function update(id: number, body: unknown, status = 200) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, status, await response.clone().text()); return read(id);
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); assert.equal(response.status, 201, await response.clone().text());
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}
try {
  const id = await create();
  await action(id, { ability: 'cast-spell', spellId: 'barkskin', slotLevel: 2, pool: 'regular' });
  const transformed = await action(id, transform());
  assert.deepEqual([shape(transformed.record)?.currentHp, transformed.record.current_hp, transformed.record.max_hp, uses(transformed.record)], [11, 21, 30, 1]);
  assert.equal(state(transformed.record).concentration, 'barkskin');
  const replay = await req(`/characters/${id}/actions`, 'POST', transformed.command); assert.equal(replay.status, 200);
  assert.equal((await replay.json()).revision, transformed.record.revision);
  assert.equal((await req(`/characters/${id}/actions`, 'POST', { ...transformed.command, requestId: crypto.randomUUID() })).status, 409);
  await action(id, { ability: 'cast-spell', spellId: 'cure-wounds', slotLevel: 1, pool: 'regular' }, 400);
  await action(id, { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {} }, 400);
  const damaged = await runtime(id, { type: 'takeDamage', amount: 8 });
  assert.equal(shape(damaged)?.currentHp, 3); assert.equal(damaged.current_hp, 21);
  assert.match(state(damaged).classState.events[0].summary, /形态生命 11 → 3/);
  const focusSave = state(damaged).classState.concentrationChecks.at(-1)!;
  assert.equal(focusSave.dc, 10);
  const maintained = await action(id, {ability: 'roll-concentration-save', checkId: focusSave.id, rolls: [20]});
  assert.equal(state(maintained.record).classState.concentrationChecks.at(-1)!.status, 'passed');
  assert.equal(state(maintained.record).concentration, 'barkskin');
  await runtime(id, { type: 'spendHitDie', classId: 'druid', roll: 4 }, 400);
  const die = await runtime(id, { type: 'spendHitDie', classId: 'wild-shape:wolf', roll: 4 });
  assert.deepEqual([shape(die)?.currentHp, shape(die)?.hitDiceUsed, die.hit_dice_used], [8, 1, 0]);
  assert.deepEqual(state(die).history[0].rows[0].dice, [4]); assert.equal(state(die).history[0].total, 5);
  await turn(id);
  const healed = (await action(id, { ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 2, rolls: [4, 5] })).record;
  assert.deepEqual([shape(healed)?.currentHp, healed.current_hp, JSON.parse(healed.spell_slots_used_json)[1]], [11, 21, 2]);
  assert.deepEqual([state(healed).history[0].formula, state(healed).history[0].total, state(healed).history[0].purpose], ['2d8', 9, 'healing']);
  assert.equal(shape(await read(id))?.currentHp, 11, 'GET rehydrates without clamping form HP to the body');
  for (const copy of await portable(id)) {
    const record = await read(copy); assert.deepEqual(shape(record), shape(healed)); assert.equal(record.current_hp, 21);
    await turn(copy);
    const returned = (await action(copy, { ability: 'end-wild-shape' })).record;
    assert.equal(shape(returned), null); assert.equal(returned.current_hp, 21); assert.equal(returned.hit_dice_used, 0);
    assert.equal(JSON.parse(returned.spell_slots_used_json)[1], 2); assert.deepEqual(state(returned).history[0], state(healed).history[0]);
  }
  const skill = (await action(id, { ability: 'roll-ability-check', attribute: 'str', skill: 'athletics', rolls: [10] })).record;
  assert.equal(state(skill).classState.abilityChecks.at(-1)?.bonus, 1 + skill.derived.snapshot.proficiencyBonus, 'skill uses wolf STR instead of the frozen body STR');
  const overflow = (await action(id, { ability: 'receive-damage', amount: 15 })).record;
  assert.deepEqual([shape(overflow), overflow.current_hp, overflow.life_status], [null, 17, 'alive']);
  assert.equal(state(overflow).concentration, 'barkskin', 'reversion with a conscious body does not itself end concentration');
  await action(id, {ability: 'end-concentration-check', checkId: state(overflow).classState.concentrationChecks.at(-1)!.id, endConcentration: true});
  await action(id, { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {} });
  assert.equal((await read(id)).inventory[0].quantity, 1, 'merged gear is restored without rewriting inventory');

  const bear = await create(); await action(bear, transform('brown-bear'));
  assert.equal(shape(await read(bear))?.currentHp, 34, 'form HP may exceed stored original maximum');
  await runtime(bear, { type: 'takeDamage', amount: 20 });
  await action(bear, { ability: 'extend-wild-shape' }); assert.deepEqual([shape(await read(bear))?.currentHp, uses(await read(bear))], [14, 2]);
  await action(bear, { ability: 'extend-wild-shape' }, 400);
  await runtime(bear, { type: 'shortRest' }); assert.deepEqual([shape(await read(bear))?.remainingSeconds, shape(await read(bear))?.currentHp, uses(await read(bear))], [7200, 14, 0]);
  await runtime(bear, { type: 'longRest' }); assert.equal(shape(await read(bear)), null); assert.equal((await read(bear)).current_hp, 30);

  const moonHealing = await create(10, { level: 15, _classes: [{ class_id: 'druid', level: 10 }, { class_id: 'warlock', level: 3 }, { class_id: 'sorcerer', level: 2 }],
    _features: [...moon, 'font-of-magic', 'flexible-casting-creating-spell-slots'].map(feature_id => ({ feature_id, name: feature_id })) });
  await action(moonHealing, { ability: 'create-spell-slot', level: 1, bonusAvailable: true });
  await turn(moonHealing);
  await action(moonHealing, transform('brown-bear')); await runtime(moonHealing, { type: 'takeDamage', amount: 30 });
  await turn(moonHealing);
  await action(moonHealing, { ability: 'combat-wild-shape-healing', pool: 'pact', slotLevel: 1, rolls: [5] }, 400);
  const pact = (await action(moonHealing, { ability: 'combat-wild-shape-healing', pool: 'pact', slotLevel: 2, rolls: [3, 4] })).record;
  assert.deepEqual([shape(pact)?.currentHp, pact.pact_slots_used], [11, 1]);
  await turn(moonHealing);
  const created = await action(moonHealing, { ability: 'combat-wild-shape-healing', pool: 'created', slotLevel: 1, rolls: [5] });
  assert.equal(shape(created.record)?.currentHp, 16); assert.equal(state(created.record).classState.sorcerer.createdSlots[0].used, 1);
  const healReplay = await req(`/characters/${moonHealing}/actions`, 'POST', created.command); assert.equal(healReplay.status, 200);
  assert.equal((await healReplay.json()).revision, created.record.revision);
  await action(moonHealing, { ability: 'combat-wild-shape-healing', pool: 'created', slotLevel: 1, rolls: [8] }, 400);
  await turn(moonHealing);
  await action(moonHealing, { ability: 'combat-wild-shape-healing', pool: 'created', slotLevel: 1, rolls: [8] }, 400);
  await action(moonHealing, { ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 2, rolls: [8] }, 400);

  const sourceRemoved = await create(); await action(sourceRemoved, transform()); await update(sourceRemoved, { _features: [] });
  assert.ok(shape(await read(sourceRemoved)));
  await action(sourceRemoved, { ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 1 }, 400);
  await turn(sourceRemoved); await action(sourceRemoved, transform(), 400); await action(sourceRemoved, { ability: 'end-wild-shape' });
  const asleep = await create(); await action(asleep, transform());
  await action(asleep, { ability: 'apply-self-effect', name: 'Sleep', kind: 'spell', conditions: ['unconscious'] });
  assert.equal(shape(await read(asleep)), null); assert.equal((await read(asleep)).current_hp, 21);

  const raging = await create(6, { level: 17, _classes: [{ class_id: 'druid', level: 6 }, { class_id: 'barbarian', level: 11 }],
    _features: [...moon, 'rage', 'relentless-rage'].map(feature_id => ({ feature_id, name: feature_id })) });
  await action(raging, transform('wolf', 'action')); await action(raging, { ability: 'rage' });
  const survived = (await action(raging, { ability: 'receive-damage', amount: 22, damageType: 'slashing', relentless: true, relentlessRoll: 20 })).record;
  assert.deepEqual([shape(survived)?.currentHp, survived.current_hp, state(survived).classState.effects.relentlessUses], [1, 21, 1]);
  assert.equal(state(survived).history[0].rows[0].bonus, 1, 'Relentless Rage uses active form CON before reversion');
  const failed = (await action(raging, { ability: 'receive-damage', amount: 4, damageType: 'force', relentless: true, relentlessRoll: 1 })).record;
  assert.deepEqual([shape(failed), failed.current_hp], [null, 18]);
  assert.ok(state(failed).classState.effects.rage, 'a failed form save need not end Rage when the original body stays conscious');

  const massive = await create(); await runtime(massive, { type: 'gainTempHp', amount: 5 }); await action(massive, transform());
  await runtime(massive, { type: 'takeDamage', amount: 67 });
  assert.deepEqual([shape(await read(massive)), (await read(massive)).current_hp, (await read(massive)).life_status], [null, 0, 'dead']);
  const invalid = await create(); await action(invalid, transform());
  const corrupt = state(await read(invalid)); corrupt.classState.druid.shape!.currentHp = 0;
  await update(invalid, { combat_state_json: JSON.stringify(corrupt) }, 400);
  const dead = await update(invalid, { current_hp: 0, life_status: 'dead', death_save_failures: 3 }); assert.equal(shape(dead), null, 'manual death cannot leave a living transformation');

  const eighteen = await create(18, { _features: [...moon, F.beastSpells].map(feature_id => ({ feature_id, name: feature_id })) });
  await action(eighteen, transform()); await action(eighteen, { ability: 'cast-spell', spellId: 'produce-flame' });
  await action(eighteen, { ability: 'cast-spell', spellId: 'barkskin', slotLevel: 2, pool: 'regular' }, 400);
  const twenty = await create(20, { _features: [...moon, F.beastSpells, F.archdruid].map(feature_id => ({ feature_id, name: feature_id })) });
  for (let i = 0; i < 3; i++) { await turn(twenty); await action(twenty, transform('fire-elemental')); }
  assert.equal(uses(await read(twenty)), 0);
  await action(twenty, { ability: 'cast-spell', spellId: 'barkskin', slotLevel: 2, pool: 'regular' });
  assert.equal(shape(await read(twenty))?.form.id, 'fire-elemental');
  const natural = await create(); await action(natural, transform('brown-bear'));
  const bearShape = shape(await read(natural))!, multiAction = bearShape.form.actions.find(a => a.nameEn === 'Multiattack')!;
  const sequence = state((await action(natural, { ability: 'wild-shape-multiattack', shapeId: bearShape.id, actionId: multiAction.id })).record).classState.druid.sequence!;
  const bite: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: bearShape.id, sequenceId: sequence.id, index: 0, actionId: sequence.strikes[0].actionId, kind: 'attack', target: 'Troll', rolls: [20] };
  const attack = await action(natural, bite);
  const duplicate = await req(`/characters/${natural}/actions`, 'POST', attack.command); assert.equal(duplicate.status, 200);
  assert.equal((await duplicate.json()).revision, attack.record.revision);
  await action(natural, bite, 400);
  const damage: ClassCombatSelection = { ...bite, kind: 'damage', hit: true, rolls: [3, 4] };
  for (const [index, rested] of (await portable(natural)).entries()) {
    await runtime(rested, { type: index === 0 ? 'shortRest' : 'longRest' });
    assert.equal(state(await read(rested)).classState.druid.sequence, null, 'Rest closes paid Multiattack strikes');
    await action(rested, damage, 400);
  }
  await action(natural, { ...damage, target: 'Other troll' }, 400);
  const damagedAttack = (await action(natural, damage)).record;
  assert.equal(state(damagedAttack).history[0].total, 11); assert.equal(state(damagedAttack).history[0].critical, true);
  await action(natural, damage, 400);
  const view = projectDruidCharacter(damagedAttack);
  assert.deepEqual([view.current_hp, view.max_hp, view.derived!.snapshot.abilityScores.str, damagedAttack.derived.snapshot.abilityScores.str], [34, 34, 19, 8]);
  assert.equal(view.inventory[0].quantity, 0); assert.equal(damagedAttack.inventory[0].quantity, 1);
  assert.equal(abilityCheckBonus(view, 'str', 'athletics').bonus, abilityCheckBonus(damagedAttack, 'str', 'athletics').bonus);
  for (const copied of await portable(natural)) {
    assert.deepEqual(state(await read(copied)).classState.druid.sequence, state(damagedAttack).classState.druid.sequence);
    await action(copied, { ability: 'wild-shape-miss', shapeId: bearShape.id, sequenceId: sequence.id, index: 1 });
    await action(copied, damage, 400);
  }

  const spider = await create(); await action(spider, transform('giant-spider'));
  const spiderShape = shape(await read(spider))!, webAction = spiderShape.form.actions.find(a => a.nameEn === 'Web')!;
  const web: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: spiderShape.id, actionId: webAction.id, kind: 'attack', target: 'Goblin', rolls: [1] };
  await action(spider, web); await action(spider, web, 400);
  for (const copied of await portable(spider)) await action(copied, web, 400);
  await runtime(spider, { type: 'shortRest' });
  assert.deepEqual(shape(await read(spider))!.spentActions, {}, 'a short rest recharges while retaining a long-enough form');
  await action(spider, web);
  await turn(spider);
  const biteAction = spiderShape.form.actions.find(a => a.nameEn === 'Bite')!;
  await action(spider, { ability: 'wild-shape-roll', shapeId: spiderShape.id, actionId: biteAction.id, kind: 'damage', target: 'Goblin', hit: true, critical: true, rolls: [4, 4] });
  const rider = state(await read(spider)).classState.druid.venom[0];
  for (const copied of await portable(spider)) assert.deepEqual(state(await read(copied)).classState.druid.venom[0], rider);
  await update(spider, { _features: [], current_hp: 0, life_status: 'dead', death_save_failures: 3 });
  const poison = await action(spider, { ability: 'wild-shape-venom', id: rider.id, outcome: 'passed', rolls: [3, 4], resistant: true });
  assert.deepEqual([state(poison.record).classState.druid.venom[0].result?.damage, poison.record.current_hp, poison.record.life_status], [1, 0, 'dead']);
  const poisonReplay = await req(`/characters/${spider}/actions`, 'POST', poison.command); assert.equal(poisonReplay.status, 200);
  assert.equal((await poisonReplay.json()).revision, poison.record.revision);
  await action(spider, { ability: 'wild-shape-venom', id: rider.id, outcome: 'failed' }, 400);
  await action(spider, { ability: 'wild-shape-venom-applied', id: rider.id, reducedToZero: true });
  const held = await create(); await action(held, transform('giant-constrictor-snake'));
  const heldShape = shape(await read(held))!, constrict = heldShape.form.actions.find(a => a.nameEn === 'Constrict')!;
  const constrictHit: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: heldShape.id, actionId: constrict.id, kind: 'damage', hit: true, target: 'Ogre A', rolls: [2, 3] };
  const heldHit = await action(held, constrictHit), heldEffect = state(heldHit.record).classState.druid.targets[0];
  const heldReplay = await req(`/characters/${held}/actions`, 'POST', heldHit.command); assert.equal(heldReplay.status, 200);
  assert.equal((await heldReplay.json()).revision, heldHit.record.revision);
  await action(held, { ...constrictHit, target: 'Ogre B' }, 400);
  for (const copied of await portable(held)) {
    assert.deepEqual(state(await read(copied)).classState.druid.targets[0], heldEffect);
    await action(copied, { ...constrictHit, target: 'Ogre B' }, 400);
    await action(copied, { ability: 'wild-shape-target-escape', id: heldEffect.id, method: 'acrobatics', actionConfirmed: true, rolls: [12], bonus: 4 });
    await turn(copied);
    await action(copied, { ...constrictHit, target: 'Ogre B' });
  }
  await action(held, { ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
  assert.equal(state(await read(held)).classState.druid.targets[0].reason, 'incapacitated'); assert.ok(shape(await read(held)));
  const overflowGrip = await create(); await action(overflowGrip, transform('constrictor-snake'));
  const overflowShape = shape(await read(overflowGrip))!;
  await action(overflowGrip, { ...constrictHit, shapeId: overflowShape.id, actionId: overflowShape.form.actions.find(a => a.nameEn === 'Constrict')!.id, rolls: [3] });
  await runtime(overflowGrip, { type: 'takeDamage', amount: overflowShape.form.maxHp });
  assert.equal(state(await read(overflowGrip)).classState.druid.targets[0].reason, 'form-ended');

  const lion = await create(); await action(lion, transform('lion')); await turn(lion);
  const lionShape = shape(await read(lion))!, lionClaw = lionShape.form.actions.find(a => a.nameEn === 'Claw')!;
  await action(lion, { ability: 'wild-shape-roll', shapeId: lionShape.id, actionId: lionClaw.id, kind: 'attack', target: 'Guard', rolls: [20], charge: true });
  const singleClaw = state(await read(lion)).classState.druid.singleAttacks[0];
  assert.equal(singleClaw.hitOptions.charge, true);
  await action(lion, { ability: 'wild-shape-roll', shapeId: lionShape.id, actionId: lionClaw.id, singleId: singleClaw.id, kind: 'damage', target: 'Wrong guard', hit: true, rolls: [2, 3] }, 400);
  await action(lion, { ability: 'wild-shape-roll', shapeId: lionShape.id, actionId: lionClaw.id, singleId: singleClaw.id, kind: 'damage', target: 'Guard', hit: true, rolls: [2, 3] });
  const knockdown = state(await read(lion)).classState.druid.targets[0]; assert.equal(knockdown.kind, 'prone', 'stored charge options survive a reloaded damage command');
  const delayedPounce = (await portable(lion))[0];
  await runtime(delayedPounce, { type: 'shortRest' });
  await action(delayedPounce, { ability: 'wild-shape-target-save', id: knockdown.id, outcome: 'failed' });
  assert.equal(state(await read(delayedPounce)).classState.druid.targets[0].status, 'active', 'A late save can still resolve the existing knockdown');
  assert.equal(state(await read(delayedPounce)).classState.druid.targets[0].bonus!.eligible, false, 'A late save must not recreate a pre-rest Pounce opportunity');
  await action(lion, { ability: 'wild-shape-target-save', id: knockdown.id, rolls: [2], bonus: 0 });
  await action(lion, { ability: 'wild-shape-target-apply', id: knockdown.id });
  const bonusSelection: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: lionShape.id, actionId: knockdown.bonus!.actionId, bonusId: knockdown.id, kind: 'attack', target: 'Guard', targetProne: true, rolls: [20, 12] };
  const paidBonus = await action(lion, bonusSelection);
  const bonusReplay = await req(`/characters/${lion}/actions`, 'POST', paidBonus.command); assert.equal(bonusReplay.status, 200);
  assert.equal((await bonusReplay.json()).revision, paidBonus.record.revision);
  await action(lion, bonusSelection, 400);
  await action(lion, { ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 1 }, 400);
  for (const [index, rested] of (await portable(lion)).entries()) {
    await runtime(rested, { type: index === 0 ? 'shortRest' : 'longRest' });
    const target = state(await read(rested)).classState.druid.targets[0];
    assert.equal(target.status, 'active', 'Rest does not stand up an external prone target');
    assert.equal(target.bonus!.eligible, false); assert.ok(target.bonus!.damageId);
    await action(rested, { ...bonusSelection, kind: 'damage', hit: true, rolls: [3, 4] }, 400);
  }
  for (const copied of await portable(lion)) {
    const damage = (await action(copied, { ...bonusSelection, kind: 'damage', hit: true, rolls: [3, 4] })).record;
    assert.equal(state(damage).history[0].total, 10); assert.equal(state(damage).classState.attacks.bonusUsed, true);
    assert.ok(state(damage).classState.druid.targets[0].bonus?.damageId);
  }
  await turn(lion); await action(lion, { ...bonusSelection, kind: 'damage', hit: true, rolls: [3, 4] }, 400);

  const net = await create(); await action(net, transform('giant-spider'));
  const netShape = shape(await read(net))!;
  await action(net, { ability: 'wild-shape-roll', shapeId: netShape.id, actionId: netShape.form.actions.find(a => a.nameEn === 'Web')!.id, kind: 'attack', target: 'Kobold', rolls: [20] });
  const netId = state(await read(net)).classState.druid.targets[0].id;
  await update(net, { _features: [], current_hp: 0, life_status: 'dead', death_save_failures: 3 });
  await action(net, { ability: 'wild-shape-web-hit', id: netId, hit: true });
  for (const copied of await portable(net)) assert.equal(state(await read(copied)).classState.druid.targets[0].status, 'active');
  const destroyed = await action(net, { ability: 'wild-shape-web-damage', id: netId, amount: 3, damageType: 'fire' });
  assert.deepEqual([state(destroyed.record).classState.druid.targets[0].webHp, state(destroyed.record).classState.druid.targets[0].reason, destroyed.record.current_hp], [0, 'web-destroyed', 0]);
  const destroyedReplay = await req(`/characters/${net}/actions`, 'POST', destroyed.command); assert.equal(destroyedReplay.status, 200);
  assert.equal((await destroyedReplay.json()).revision, destroyed.record.revision);
  await action(net, { ability: 'wild-shape-web-damage', id: netId, amount: 3, damageType: 'fire' }, 400);
  const special = (record: { combat_state_json: string }) => state(record).classState.druid.specials;
  const frog = await create(); await action(frog, transform('giant-frog'));
  const frogShape = shape(await read(frog))!, frogBite = frogShape.form.actions.find(a => a.nameEn === 'Bite')!;
  await action(frog, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, kind: 'damage', hit: true, target: 'Goblin 1', rolls: [4] }); await turn(frog);
  await action(frog, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, kind: 'attack', target: 'Goblin 1', swallow: true, swallowSize: 'Large', rolls: [20, 3] }, 400);
  const swallowing = await action(frog, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, kind: 'attack', target: 'Goblin 1', swallow: true, swallowSize: 'Small', rolls: [20, 3] });
  const swallowAttack = state(swallowing.record).classState.druid.singleAttacks.find(a => a.swallow)!;
  assert.ok(state(swallowing.record).classState.attacks.normalUsed);
  assert.equal((await req(`/characters/${frog}/actions`, 'POST', swallowing.command)).status, 200);
  assert.equal((await read(frog)).revision, swallowing.record.revision);
  const forkedSwallows = await portable(frog);
  for (const [index, restedSwallow] of (await portable(frog)).entries()) {
    await runtime(restedSwallow, { type: index === 0 ? 'shortRest' : 'longRest' });
    assert.equal(state(await read(restedSwallow)).classState.druid.singleAttacks.length, 0, 'Paid Swallow must expire on a real rest');
    if (index === 0) assert.equal(shape(await read(restedSwallow))!.id, frogShape.id, 'Short-rest expiry applies while the original form remains');
    await action(restedSwallow, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, singleId: swallowAttack.id, kind: 'damage', hit: true, target: 'Goblin 1', rolls: [3, 4] }, 400);
  }
  for (const child of [frog, ...forkedSwallows]) {
    await action(child, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, singleId: swallowAttack.id, kind: 'damage', hit: true, target: 'Wrong goblin', rolls: [3, 4] }, 400);
    const hit = await action(child, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, singleId: swallowAttack.id, kind: 'damage', hit: true, target: 'Goblin 1', rolls: [3, 4] });
    assert.equal(state(hit.record).history[0].total, 8); assert.ok(state(hit.record).history[0].critical);
    assert.equal(state(hit.record).classState.druid.targets[0].reason, 'swallowed');
    await action(child, { ability: 'wild-shape-roll', shapeId: frogShape.id, actionId: frogBite.id, singleId: swallowAttack.id, kind: 'damage', hit: true, target: 'Goblin 1', rolls: [3, 4] }, 400);
    const swallowedId = special(hit.record)[0].id;
    assert.equal(state(hit.record).classState.druid.targets[0].applied, false);
    await action(child, { ability: 'wild-shape-special-apply', id: swallowedId });
    assert.ok(state(await read(child)).classState.druid.targets[0].applied, 'One Swallow confirmation also confirms the ended source grapple');
    await turn(child);
    const queued = special(await read(child))[0].pendingTurns[0];
    await runtime(child, { type: 'shortRest' });
    assert.deepEqual(special(await read(child))[0].pendingTurns, [queued], 'Rest preserves recorded acid debt without inventing external turns');
    await action(child, { ability: 'end-wild-shape' });
    assert.equal(special(await read(child))[0].status, 'needs-release');
    await action(child, { ability: 'wild-shape-special-apply', id: swallowedId });
    const acid = await action(child, { ability: 'wild-shape-special-tick', id: swallowedId, triggerTurn: queued, damageRolls: [4, 3], resistant: true });
    assert.equal(special(acid.record)[0].result!.total, 3); assert.equal(acid.record.current_hp, 21);
    const acidReplay = await req(`/characters/${child}/actions`, 'POST', acid.command); assert.equal(acidReplay.status, 200); assert.equal((await acidReplay.json()).revision, acid.record.revision);
    await action(child, { ability: 'wild-shape-special-apply', id: swallowedId });
    await action(child, { ability: 'wild-shape-special-tick', id: swallowedId, triggerTurn: queued, damageRolls: [4, 3] }, 400);
    await action(child, { ability: 'wild-shape-special-end', id: swallowedId, reason: 'source-ended' });
    assert.ok(special(await read(child))[0].result!.applied, 'release does not re-open already applied damage');
  }
  const flood = await create(10); await action(flood, transform('water-elemental')); const floodShape = shape(await read(flood))!;
  const flooded = await action(flood, { ability: 'wild-shape-area', shapeId: floodShape.id, kind: 'whelm', targets: [
    { target: 'Large ogre', size: 'Large', inSpace: true }, { target: 'Guard 1', size: 'Medium', inSpace: true }, { target: 'Guard 2', size: 'Small', inSpace: true },
  ], damageRolls: [3, 4] });
  assert.equal(uses(flooded.record), 2); assert.ok(state(flooded.record).classState.attacks.normalUsed);
  assert.equal((await req(`/characters/${flood}/actions`, 'POST', flooded.command)).status, 200); assert.equal((await read(flood)).revision, flooded.record.revision);
  const floodIds = special(flooded.record).map(e => e.id);
  await action(flood, { ability: 'wild-shape-area', shapeId: floodShape.id, kind: 'whelm', targets: [{ target: 'Other', size: 'Tiny', inSpace: true }] }, 400);
  for (const id of floodIds) { await action(flood, { ability: 'wild-shape-special-save', id, outcome: 'failed' }); await action(flood, { ability: 'wild-shape-special-apply', id }); }
  await action(flood, { ability: 'wild-shape-whelm-capture', id: floodIds[0], capture: true });
  await action(flood, { ability: 'wild-shape-whelm-capture', id: floodIds[1], capture: true }, 400);
  for (const child of await portable(flood)) {
    assert.equal(special(await read(child))[0].status, 'active');
    await action(child, { ability: 'wild-shape-whelm-escape', id: floodIds[0], method: 'pull-strength', actionConfirmed: true, outcome: 'passed' }, 400);
    const escape = await action(child, { ability: 'wild-shape-whelm-escape', id: floodIds[0], method: 'pull-strength', actionConfirmed: true, helperWithin5: true, rolls: [14] });
    assert.equal(special(escape.record)[0].reason, 'pulled-out'); assert.equal((await req(`/characters/${child}/actions`, 'POST', escape.command)).status, 200);
    await action(child, { ability: 'wild-shape-whelm-capture', id: floodIds[1], capture: true });
    await action(child, { ability: 'wild-shape-whelm-capture', id: floodIds[2], capture: true });
    await turn(child); const ownTrigger = special(await read(child))[1].pendingTurns[0];
    await action(child, { ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
    assert.equal(special(await read(child))[1].reason, 'incapacitated');
    await action(child, { ability: 'wild-shape-special-apply', id: floodIds[1] });
    const crush = await action(child, { ability: 'wild-shape-special-tick', id: floodIds[1], triggerTurn: ownTrigger, damageRolls: [5, 6], vulnerable: true });
    assert.equal(special(crush.record)[1].result!.total, 30);
  }
  const cyclone = await create(10); await action(cyclone, transform('air-elemental')); const airShape = shape(await read(cyclone))!;
  const blast = await action(cyclone, { ability: 'wild-shape-area', shapeId: airShape.id, kind: 'whirlwind', damageRolls: [3, 4, 5], targets: [{ target: 'Victim', size: 'Huge', inSpace: true }] });
  const blastId = special(blast.record)[0].id;
  const staleSave = await req(`/characters/${cyclone}/actions`, 'POST', { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: blast.command.expectedRevision, selection: { ability: 'wild-shape-special-save', id: blastId, outcome: 'failed' } });
  assert.equal(staleSave.status, 409); assert.equal(special(await read(cyclone))[0].status, 'pending-save');
  await update(cyclone, { _features: [], current_hp: 0, life_status: 'dead' });
  await action(cyclone, { ability: 'wild-shape-special-save', id: blastId, rolls: [2], bonus: 1 }); await action(cyclone, { ability: 'wild-shape-special-apply', id: blastId });
  const impactCopies = await portable(cyclone);
  for (const child of [cyclone, ...impactCopies]) {
    await action(child, { ability: 'wild-shape-whirlwind-impact', id: blastId, kind: 'creature', target: 'Bystander', distance: 21, direction: 'East', outcome: 'failed' }, 400);
    const collision = await action(child, { ability: 'wild-shape-whirlwind-impact', id: blastId, kind: 'creature', target: 'Bystander', distance: 20, direction: 'East', rolls: [12], bonus: 0, damageRolls: [4, 5], resistant: true });
    assert.equal(special(collision.record)[0].impact!.result!.total, 4); assert.ok(special(collision.record)[0].impact!.prone); assert.equal(collision.record.current_hp, 0);
    const repeated = await req(`/characters/${child}/actions`, 'POST', collision.command); assert.equal(repeated.status, 200); assert.equal((await repeated.json()).revision, collision.record.revision);
    await action(child, { ability: 'wild-shape-whirlwind-impact', id: blastId, kind: 'none', distance: 0, direction: 'None' }, 400);
  }
  const blaze = await create(10); await action(blaze, transform('fire-elemental')); const blazeShape = shape(await read(blaze))!;
  const ignited = await action(blaze, { ability: 'wild-shape-fire-contact', shapeId: blazeShape.id, target: 'Guard 3', cause: 'entered-space', confirmed: true, damageRolls: [9] });
  const blazeId = special(ignited.record)[0].id;
  assert.equal((await req(`/characters/${blaze}/actions`, 'POST', ignited.command)).status, 200);
  await action(blaze, { ability: 'wild-shape-special-apply', id: blazeId });
  await action(blaze, { ability: 'wild-shape-fire-contact', shapeId: blazeShape.id, target: ' guard 3 ', cause: 'entered-space', confirmed: true }, 400);
  const restedFire = (await portable(blaze))[0];
  const preRestBurn = special(await read(restedFire))[0];
  await runtime(restedFire, { type: 'shortRest' });
  assert.deepEqual(special(await read(restedFire))[0], preRestBurn, 'Rest preserves external burning and its applied damage receipt');
  assert.equal(state(await read(restedFire)).classState.druid.fireEntries.length, 0);
  await action(restedFire, { ability: 'wild-shape-fire-contact', shapeId: blazeShape.id, target: 'Guard 3', cause: 'entered-space', confirmed: true, damageRolls: [4] });
  assert.equal(special(await read(restedFire)).length, 1, 'A later entry reuses the existing burning record');
  assert.equal(special(await read(restedFire))[0].result!.total, 4);
  for (const child of [blaze, ...await portable(blaze)]) {
    await update(child, { _features: [], current_hp: 0, life_status: 'dead' }); await action(child, { ability: 'next-turn' });
    const burnTurn = state(await read(child)).classState.turn;
    const burned = await action(child, { ability: 'wild-shape-special-tick', id: blazeId, triggerTurn: burnTurn, targetTurnConfirmed: true, damageRolls: [10], resistant: true });
    assert.equal(special(burned.record)[0].result!.total, 5); assert.equal(burned.record.current_hp, 0); assert.equal(shape(burned.record), null);
    await action(child, { ability: 'wild-shape-special-apply', id: blazeId });
    await action(child, { ability: 'wild-shape-special-tick', id: blazeId, triggerTurn: burnTurn, targetTurnConfirmed: true }, 400);
    await action(child, { ability: 'wild-shape-special-end', id: blazeId, reason: 'doused' }, 400);
    const doused = await action(child, { ability: 'wild-shape-special-end', id: blazeId, reason: 'doused', actionConfirmed: true });
    assert.ok(special(doused.record)[0].result!.applied); assert.equal((await req(`/characters/${child}/actions`, 'POST', doused.command)).status, 200);
  }
  const inkOwner = await create(10); await action(inkOwner, transform('giant-octopus')); await turn(inkOwner);
  const inkShape = shape(await read(inkOwner))!;
  const inkCast = await action(inkOwner, { ability: 'wild-shape-ink', shapeId: inkShape.id, underwater: true, location: 'Bridge pool' });
  const inkId = state(inkCast.record).classState.druid.inkClouds[0].id;
  assert.equal((await req(`/characters/${inkOwner}/actions`, 'POST', inkCast.command)).status, 200); assert.equal((await read(inkOwner)).revision, inkCast.record.revision);
  for (const child of await portable(inkOwner)) {
    assert.equal(state(await read(child)).classState.druid.inkClouds[0].radius, 20);
    const dashed = await action(child, { ability: 'wild-shape-ink-dash', id: inkId });
    assert.equal((await req(`/characters/${child}/actions`, 'POST', dashed.command)).status, 200);
    await action(child, { ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 1 }, 400);
    await runtime(child, { type: 'shortRest' });
    assert.equal(state(await read(child)).classState.druid.inkClouds[0].active, false);
    assert.deepEqual(shape(await read(child))!.spentActions, {});
    await action(child, { ability: 'wild-shape-ink-dash', id: inkId }, 400);
    await action(child, { ability: 'wild-shape-ink', shapeId: inkShape.id, underwater: true, location: 'Second pool' });
  }
  await turn(inkOwner); await action(inkOwner, { ability: 'end-wild-shape' });
  await update(inkOwner, { _features: [], current_hp: 0, life_status: 'dead' });
  const dispersed = await action(inkOwner, { ability: 'wild-shape-ink-dispersed', id: inkId, currentConfirmed: true });
  assert.equal(state(dispersed.record).classState.druid.inkClouds[0].reason, 'current');
  await action(inkOwner, { ability: 'wild-shape-trait-apply', kind: 'ink', id: inkId }); await action(inkOwner, { ability: 'close-wild-shape-trait', kind: 'ink', id: inkId });
  const waterVictim = await create(10); await action(waterVictim, transform('water-elemental'));
  await action(waterVictim, { ability: 'receive-damage', amount: 4, damageType: 'cold' });
  for (const child of await portable(waterVictim)) {
    assert.equal(projectDruidCharacter(await read(child)).derived!.snapshot.speed, 10);
    await runtime(child, { type: 'shortRest' }); assert.equal(shape(await read(child))!.freeze, null);
  }
  const exposed = await create(10); await action(exposed, transform('fire-elemental')); const exposedId = shape(await read(exposed))!.id;
  await runtime(exposed, { type: 'takeDamage', amount: 100 });
  const wet = await action(exposed, { ability: 'wild-shape-water', shapeId: exposedId, cause: 'splashed', units: 5, confirmed: true });
  assert.equal(shape(wet.record), null); assert.equal(wet.record.current_hp, 18); assert.equal(state(wet.record).history[0].total, 5);
  assert.equal((await req(`/characters/${exposed}/actions`, 'POST', wet.command)).status, 200); assert.equal((await read(exposed)).revision, wet.record.revision);
  await action(exposed, { ability: 'wild-shape-water', shapeId: exposedId, cause: 'moved', units: 1, confirmed: true }, 400);
  const draining = await create(10); await action(draining, transform('stirge'));
  const drainShape = shape(await read(draining))!, bloodAction = drainShape.form.actions.find(a => a.nameEn === 'Blood Drain')!;
  await action(draining, { ability: 'wild-shape-roll', shapeId: drainShape.id, actionId: bloodAction.id, kind: 'damage', target: 'Guard 9', hit: true, rolls: [4] });
  const drainId = state(await read(draining)).classState.druid.drains[0].id;
  await action(draining, { ability: 'wild-shape-trait-apply', kind: 'drain', id: drainId }); await turn(draining);
  const drainTurn = state(await read(draining)).classState.druid.drains[0].pendingTurns[0];
  for (const child of await portable(draining)) {
    const detached = await action(child, { ability: 'wild-shape-drain-detach', id: drainId, method: 'creature-action', confirmed: true });
    assert.equal((await req(`/characters/${child}/actions`, 'POST', detached.command)).status, 200);
    await action(child, { ability: 'wild-shape-trait-apply', kind: 'drain', id: drainId });
    await update(child, { _features: [], current_hp: 0, life_status: 'dead' });
    const lost = await action(child, { ability: 'wild-shape-drain-tick', id: drainId, triggerTurn: drainTurn, roll: 4 });
    assert.equal(state(lost.record).history[0].purpose, 'hp-loss'); assert.equal(lost.record.current_hp, 0);
    assert.equal((await req(`/characters/${child}/actions`, 'POST', lost.command)).status, 200); assert.equal((await read(child)).revision, lost.record.revision);
    await action(child, { ability: 'wild-shape-trait-apply', kind: 'drain', id: drainId });
    await action(child, { ability: 'wild-shape-drain-tick', id: drainId, triggerTurn: drainTurn, roll: 4 }, 400);
    await action(child, { ability: 'close-wild-shape-trait', kind: 'drain', id: drainId });
  }
  console.log('Druid trait API: Ink Cloud recharge/shared bonus/persistence/external dispersal, Freeze projection/rest, water overflow/replay and portable blood loss after source death passed');
  console.log('Druid special API: paid Swallow replay/critical/copy, durable source-turn debts, Whelm capacity/escape/release, portable area saves/collisions at zero HP, independent burning, stale revisions and exact-once results passed');
  console.log('Druid target API: atomic grapples, occupancy, independent escape dice, incapacity/overflow release, portable hit options and paid Pounce, shared bonus action, expiry, persistent webbing and exact-once destruction passed');
  console.log('Druid API: exact-once transforms/healing, active vitals, 3 slot pools, rests, spell gates, Multiattack replay/targets/copy, derived projection, Web recharge and independent venom after source removal/death passed');
  const economy = await create(6, { level: 11, _classes: [{ class_id: 'druid', level: 6 }, { class_id: 'fighter', level: 5 }],
    _features: [...moon, 'extra-attack-1', 'action-surge-1-use'].map(feature_id => ({ feature_id, name: feature_id })) });
  await action(economy, transform('brown-bear'));
  const economyShape = shape(await read(economy))!, biteId = economyShape.form.actions.find(a => a.nameEn === 'Bite')!.id;
  const strike: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: economyShape.id, actionId: biteId, kind: 'attack', target: 'Guard', rolls: [20] };
  const paid = await action(economy, strike), single = state(paid.record).classState.druid.singleAttacks[0];
  assert.deepEqual(single.payment, { kind: 'action', id: state(paid.record).classState.attacks.action!.id, index: 0 });
  assert.equal(state(paid.record).classState.attacks.action!.strikes.length, 2);
  const rolledAgain = await req(`/characters/${economy}/actions`, 'POST', paid.command);
  assert.equal(rolledAgain.status, 200); assert.equal((await rolledAgain.json()).revision, paid.record.revision);
  const hit: ClassCombatSelection = { ...strike, kind: 'damage', singleId: single.id, hit: true, rolls: [3, 4] };
  for (const child of await portable(economy)) {
    assert.deepEqual(state(await read(child)).classState.attacks, state(paid.record).classState.attacks);
    const damage = await action(child, hit); assert.equal(state(damage.record).history[0].total, 11);
    assert.equal(state(damage.record).history[0].critical, true);
    await action(child, hit, 400);
    await action(child, { ...strike, kind: 'damage', hit: true, rolls: [3] });
    await action(child, { ...strike, kind: 'damage', hit: true, rolls: [3] }, 400);
    await action(child, { ability: 'wild-shape-multiattack', shapeId: economyShape.id, actionId: economyShape.form.actions.find(a => a.nameEn === 'Multiattack')!.id }, 400);
  }
  for (const [index, child] of (await portable(economy)).entries()) {
    await runtime(child, { type: index === 0 ? 'shortRest' : 'longRest' }); await action(child, hit, 400);
  }
  const forgone = (await portable(economy))[0];
  await action(forgone, { ability: 'finish-attack-action', sequenceId: state(paid.record).classState.attacks.action!.id });
  await action(forgone, hit, 400); assert.equal(state(await read(forgone)).classState.druid.singleAttacks.length, 0);
  await action(economy, hit);
  await action(economy, { ...strike, kind: 'damage', hit: true, rolls: [3] });
  await action(economy, { ability: 'next-turn' });
  await action(economy, { ...strike, source: 'reaction', opportunityConfirmed: true, creature: false }, 400);
  const opportunity = await action(economy, { ...strike, source: 'reaction', opportunityConfirmed: true });
  const reactionSingle = state(opportunity.record).classState.druid.singleAttacks.find(a => !a.damageId)!;
  assert.deepEqual(reactionSingle.payment, { kind: 'reaction' }); assert.ok(state(opportunity.record).classState.reactionUsed);
  for (const child of await portable(economy)) {
    await action(child, { ...hit, singleId: reactionSingle.id });
    await action(child, { ...strike, source: 'reaction', opportunityConfirmed: true }, 400);
    assert.ok(state(await read(child)).classState.reactionUsed);
  }
  await action(economy, { ...hit, singleId: reactionSingle.id });
  await action(economy, { ability: 'start-own-turn' });
  assert.equal(state(await read(economy)).classState.reactionUsed, false);
  await action(economy, { ability: 'action-surge' });
  await action(economy, { ...strike, kind: 'damage', hit: true, rolls: [3], source: 'surge' });
  await action(economy, { ...strike, kind: 'damage', hit: true, rolls: [3], source: 'surge' });
  assert.equal(JSON.parse((await read(economy)).feature_resources_json)['rule:fighter:action-surge'].used, 1);
  console.log('Druid economy API passed: shared Extra Attack, replay, copied/imported paid critical, no extra damage shortcut, rest/forgo expiry, opportunity reaction continuation and Action Surge resource');
  const relentlessBoar = await create(20); await action(relentlessBoar, transform('boar'));
  await runtime(relentlessBoar, { type: 'takeDamage', amount: 10 });
  const heldAtOne = await runtime(relentlessBoar, { type: 'takeDamage', amount: 7 });
  assert.deepEqual([shape(heldAtOne)!.currentHp, shape(heldAtOne)!.relentlessUsed, heldAtOne.current_hp], [1, true, 21]);
  assert.match(state(heldAtOne).classState.events[0].summaryEn, /Relentless/);
  for (const [index, child] of (await portable(relentlessBoar)).entries()) {
    assert.equal(shape(await read(child))!.relentlessUsed, true);
    if (index === 0) {
      const dropped = await runtime(child, { type: 'takeDamage', amount: 2 }); assert.equal(shape(dropped), null); assert.equal(dropped.current_hp, 20);
    } else {
      await runtime(child, { type: 'shortRest' }); assert.equal(shape(await read(child))!.relentlessUsed, false);
      const saved = await runtime(child, { type: 'takeDamage', amount: 1 }); assert.equal(shape(saved)!.currentHp, 1); assert.equal(shape(saved)!.relentlessUsed, true);
      await runtime(child, { type: 'longRest' }); assert.equal(shape(await read(child))!.relentlessUsed, false);
    }
  }
  const packedWolf = await create(); await action(packedWolf, transform()); const packedShape = shape(await read(packedWolf))!;
  const packStrike: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: packedShape.id, actionId: packedShape.form.actions.find(a => a.nameEn === 'Bite')!.id, kind: 'attack', target: 'Guard', packTactics: true, rolls: [2, 16] };
  await action(packedWolf, { ...packStrike, creature: false }, 400);
  const packAttack = await action(packedWolf, packStrike); assert.equal(state(packAttack.record).history[0].mode, 'advantage');
  const packSingle = state(packAttack.record).classState.druid.singleAttacks[0]; assert.equal(packSingle.hitOptions.packTactics, true);
  for (const child of await portable(packedWolf)) {
    await action(child, { ...packStrike, singleId: packSingle.id, kind: 'damage', hit: true, rolls: [2, 3], packTactics: false });
    assert.ok(state(await read(child)).classState.druid.singleAttacks[0].damageId);
  }
  const siegeForm = await create(10); await action(siegeForm, transform('earth-elemental')); const earthShape = shape(await read(siegeForm))!;
  const slam: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: earthShape.id, actionId: earthShape.form.actions.find(a => a.nameEn === 'Slam')!.id, kind: 'attack', target: 'Gate', creature: false, rolls: [20] };
  const gateHit = await action(siegeForm, slam), gateSingle = state(gateHit.record).classState.druid.singleAttacks[0];
  for (const child of await portable(siegeForm)) {
    const result = await action(child, { ...slam, kind: 'damage', singleId: gateSingle.id, hit: true, creature: true, rolls: [1, 2, 3, 4] });
    assert.equal(state(result.record).history[0].total, 30); assert.equal(state(result.record).history[0].formula, '2 × (4d8+5)');
    const replayed = await req(`/characters/${child}/actions`, 'POST', result.command); assert.equal(replayed.status, 200); assert.equal((await replayed.json()).revision, result.record.revision);
  }
  const rampaging = await create(); await action(rampaging, transform('giant-hyena')); await turn(rampaging);
  const hyenaShape = shape(await read(rampaging))!;
  const hyenaBite: ClassCombatSelection = { ability: 'wild-shape-roll', shapeId: hyenaShape.id, actionId: hyenaShape.form.actions.find(a => a.nameEn === 'Bite')!.id, kind: 'damage', hit: true, target: 'Guard A', rolls: [3, 4] };
  await action(rampaging, hyenaBite); const trigger = state(await read(rampaging)).classState.druid.rampageHits[0];
  await action(rampaging, { ability: 'wild-shape-rampage', hitId: trigger.id, reducedToZero: true, movement: 26 }, 400);
  const activated = await action(rampaging, { ability: 'wild-shape-rampage', hitId: trigger.id, reducedToZero: true, movement: 20 });
  const activeRampage = state(activated.record).classState.druid.rampage!;
  assert.equal(state(activated.record).classState.attacks.bonusUsed, true);
  const rampageReplay = await req(`/characters/${rampaging}/actions`, 'POST', activated.command); assert.equal(rampageReplay.status, 200);
  for (const child of await portable(rampaging)) {
    const attack = await action(child, { ...hyenaBite, source: 'rampage', rampageId: activeRampage.id, kind: 'attack', target: 'Guard B', rolls: [20] });
    const single = state(attack.record).classState.druid.singleAttacks.find(s => !s.damageId)!;
    const damage: ClassCombatSelection = { ...hyenaBite, singleId: single.id, target: 'Guard B', rolls: [1, 2, 3, 4] };
    const critical = await action(child, damage); assert.equal(state(critical.record).history[0].total, 13); assert.ok(state(critical.record).history[0].critical);
    await action(child, damage, 400); await action(child, { ...hyenaBite, source: 'rampage', rampageId: activeRampage.id }, 400);
  }
  await runtime(rampaging, { type: 'shortRest' }); assert.equal(state(await read(rampaging)).classState.druid.rampage, null);
  await action(rampaging, { ...hyenaBite, source: 'rampage', rampageId: activeRampage.id }, 400);
  console.log('Form battle traits API passed: persisted Relentless/overflow/rest, Pack Tactics target guards/frozen dice, copied Siege critical/replay, paid Rampage/limited movement/copy/import/critical/rest expiry');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
