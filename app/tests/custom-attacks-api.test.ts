import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { makePart, newPreset } from '../shared/combat-rolls.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const latest = (c: {combat_state_json: string}) => state(c).classState.customAttacks![0];
const strip = (c: Awaited<ReturnType<typeof read>>) => {delete c.derived?.snapshot?.generatedAt; return c;};
async function command(id: number, body: unknown, expected = 200) {
  const before = strip(await read(id)), response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, expected, await response.clone().text());
  if (expected !== 200) assert.deepEqual(strip(await read(id)), before, 'failed command rolls back all character state');
  return response.json();
}
async function action(id: number, selection: unknown, expected = 200) {
  const body = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: (await read(id)).revision, selection};
  return {record: await command(id, body, expected), body};
}
async function patch(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body); assert.equal(r.status, 200, await r.clone().text()); return r.json();}
async function create(extra: Record<string, unknown> = {}) {
  const r = await req('/characters', 'POST', {name: 'Custom attack API', race_id: 'human', class_id: 'fighter', level: 2, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":14}',
    _classes: [{class_id: 'fighter', level: 2}], _features: [{feature_id: 'action-surge-1-use', name: 'Action Surge'}], ...extra});
  assert.equal(r.status, 201, await r.clone().text()); const c = await r.json(); ids.push(c.id); return c;
}
const preset = () => ({...newPreset(), name: 'Custom bolt', attack: true, attackAbility: 'int' as const, attackProficiency: true, attackBonus: 1,
  parts: [makePart({id: 'base', name: 'Base', damageType: 'lightning', count: 1, die: 6, bonus: 2, ability: 'int'}),
    makePart({id: 'optional', name: 'Extra', damageType: 'fire', count: 1, die: 4, optional: true, enabled: false}),
    makePart({id: 'healing', name: 'Healing', damageType: 'healing', count: 1, die: 4, critical: true})]});
async function save(id: number, presets: ReturnType<typeof preset>[]) {const c = state(await read(id)); c.presets = presets; return patch(id, {combat_state_json: JSON.stringify(c)});}
async function next(id: number) {await action(id, {ability: 'next-turn'}); await action(id, {ability: 'start-own-turn'});}
try {
  let c = await create(); const id = c.id, p = preset(); c = await save(id, [p]);
  const attack = {ability: 'custom-preset-attack', presetId: p.id, target: 'Ogre', rolls: [20]};
  await action(id, {...attack, target: ' '}, 400); await action(id, {...attack, rolls: [20, 2]}, 400);
  const a = await action(id, attack); c = a.record;
  assert.equal(latest(c).total, 27); assert.equal(latest(c).outcome, 'critical'); assert.ok(state(c).classState.attacks.normalUsed);
  assert.equal((await command(id, a.body)).revision, c.revision); await command(id, {...a.body, requestId: randomUUID()}, 409);
  await action(id, attack, 400);
  const result = {ability: 'custom-preset-result', attackId: a.body.requestId, outcome: 'critical', enabled: ['optional'], rolls: [[3, 4], [2, 3], [4]]};
  await action(id, {...result, outcome: 'hit'}, 400); await action(id, {...result, rolls: [[3, 4], [2, 3], [4, 4]]}, 400);
  await action(id, {...result, enabled: ['missing']}, 400);
  // Future preset and level edits cannot change the committed target, ability bonus or dice.
  c = await save(id, [{...p, name: 'Edited', parts: [makePart({id: 'replacement', count: 10, die: 20})]}]);
  c = await patch(id, {ability_scores_json: '{"str":14,"dex":14,"con":14,"int":8,"wis":14,"cha":14}', level: 3, _classes: [{class_id: 'fighter', level: 3}]});
  const forged = state(c); forged.classState.customAttacks = []; forged.classState.attacks.normalUsed = false; forged.history[0].total = 999;
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.equal(latest(c).total, 27); assert.ok(state(c).classState.attacks.normalUsed); assert.equal(state(c).history[0].total, 27);
  c = await save(id, []); const d = await action(id, result); c = d.record;
  assert.equal(latest(c).damage!.total, 18); assert.equal(latest(c).damage!.healing, 4); assert.equal(latest(c).name, 'Custom bolt');
  assert.equal(state(c).history[0].total, 18); assert.equal(state(c).history[1].purpose, 'healing'); assert.equal(state(c).history[1].critical, false);
  assert.equal((await command(id, d.body)).revision, c.revision); await action(id, result, 400);
  const applied = {ability: 'custom-preset-applied', attackId: a.body.requestId, damageId: d.body.requestId, appliedOnTargetSheet: true};
  c = (await action(id, applied)).record; await action(id, applied, 400);
  assert.deepEqual(state(await read(id)).classState.customAttacks, state(c).classState.customAttacks);
  for (const mode of ['copy', 'import']) {
    const response = mode === 'copy' ? await req(`/characters/${id}/copy`, 'POST') : await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json());
    assert.equal(response.status, 201, await response.clone().text()); const copied = await response.json(); ids.push(copied.id);
    assert.deepEqual(state(await read(copied.id)).classState.customAttacks, state(c).classState.customAttacks);
  }
  c = await save(id, [p]); await action(id, attack, 400); await next(id);
  const miss = await action(id, {...attack, rolls: [1]}); await action(id, {ability: 'custom-preset-result', attackId: miss.body.requestId, outcome: 'hit'}, 400);
  c = (await action(id, {ability: 'custom-preset-result', attackId: miss.body.requestId, outcome: 'miss', rolls: []})).record;
  assert.equal(latest(c).damage!.total, 0); assert.ok(latest(c).damage!.applied); assert.ok(state(c).classState.attacks.normalUsed);
  const surge = await action(id, {ability: 'action-surge'}); assert.ok(state(surge.record).classState.attacks.surgeAvailable);
  const sa = await action(id, {...attack, source: 'surge', rolls: [10]}); assert.equal(latest(sa.record).source, 'surge'); assert.equal(state(sa.record).classState.attacks.surgeAvailable, false);
  await action(id, {ability: 'custom-preset-result', attackId: sa.body.requestId, outcome: 'miss'}); await action(id, {...attack, source: 'surge'}, 400);
  await command(id, {type: 'shortRest'}); assert.equal(state(await read(id)).classState.attacks.normalUsed, false);
  c = await save(id, [{...p, category: 'bonus'}]); const ba = await action(id, {...attack, rolls: [10]}); assert.ok(state(ba.record).classState.attacks.bonusUsed);
  await action(id, {ability: 'custom-preset-result', attackId: ba.body.requestId, outcome: 'miss'}); await action(id, attack, 400);
  await action(id, {ability: 'next-turn'}); await action(id, attack, 400);
  c = await save(id, [{...p, category: 'reaction'}]); const ra = await action(id, {...attack, rolls: [10]}); assert.ok(state(ra.record).classState.reactionUsed);
  await action(id, {ability: 'custom-preset-result', attackId: ra.body.requestId, outcome: 'miss'}); await action(id, {ability: 'next-turn'}); await action(id, attack, 400);
  await action(id, {ability: 'start-own-turn'}); const again = await action(id, {...attack, rolls: [10]}); assert.ok(state(again.record).classState.reactionUsed);
  await command(id, {type: 'longRest'}); assert.equal(state(await read(id)).classState.reactionUsed, false);
  await action(id, {ability: 'custom-preset-result', attackId: again.body.requestId, outcome: 'miss'});
  c = await save(id, [{...p, category: 'other'}]); await action(id, attack, 400);
  const free = await action(id, {...attack, noActionRequired: true, rolls: [10]}); assert.equal(latest(free.record).costActive, false);
  await action(id, {ability: 'custom-preset-result', attackId: free.body.requestId, outcome: 'miss'});
  await patch(id, {current_hp: 0}); await action(id, {...attack, noActionRequired: true}, 400);

  // Legal 18-level multiclass: actual armor glimmer + Hex + Destructive Wrath on one custom attack.
  c = await create({class_id: 'artificer', level: 18, _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 15}, {class_id: 'warlock', level: 1}, {class_id: 'cleric', subclass_id: 'tempest', level: 2}],
    _features: ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--perfected-armor--lvl15', 'channel-divinity-1-rest', 'tempest--channel-divinity-destructive-wrath--lvl2'].map(feature_id => ({feature_id, name: feature_id})),
    _spells: [{spell_id: 'hex', spellcasting_source: 'warlock'}], _inventory: [{equipment_id: 'plate-armor', quantity: 1, is_equipped: 1}, {equipment_id: 'smiths-tools', quantity: 1}]});
  const armorCharacter = c.id, cp = {...preset(), parts: [makePart({id: 'base', damageType: 'fire', count: 1, die: 6})]}; await save(armorCharacter, [cp]);
  c = (await action(armorCharacter, {ability: 'arcane-armor', itemKey: c.inventory[0].instance_id, toolKey: c.inventory[1].instance_id, toolsHeld: true, wearingArmor: true})).record;
  c = (await action(armorCharacter, {ability: 'armor-model', armorId: state(c).classState.artificer.arcaneArmor.current!.id, model: 'infiltrator', toolKey: c.inventory[1].instance_id, toolsHeld: true})).record;
  const launcher = {ability: 'weapon-roll', weaponId: 'armorer:lightning-launcher', kind: 'attack', options: {}, context: {attackTarget: {target: 'Ogre', creature: true}}, manual: [30]};
  const la = await action(armorCharacter, launcher); const ld = await action(armorCharacter, {...launcher, kind: 'damage', attackId: la.body.requestId, hit: true, manual: [8]});
  const ca = {...attack, presetId: cp.id, rolls: [20, 8]}; await action(armorCharacter, ca, 400);
  await action(armorCharacter, {ability: 'glimmer-actual-damage', effectId: ld.body.requestId, actualLightning: 8, appliedInScene: true});
  await action(armorCharacter, {ability: 'cast-spell', spellId: 'hex', castingClass: 'warlock', pool: 'pact', slotLevel: 1, targetMark: {target: 'Ogre', eligibleCreature: true, hexAbility: 'wis'}});
  const marked = await action(armorCharacter, ca); c = marked.record; assert.equal(latest(c).mode, 'advantage'); assert.equal(latest(c).markAttack.glimmerId, ld.body.requestId);
  const markedResult = {ability: 'custom-preset-result', attackId: marked.body.requestId, outcome: 'critical', cleric: {maximize: true}, rolls: [[2, 3], [3, 4], []]};
  await action(armorCharacter, {...markedResult, rolls: [[2, 3], [3, 4], [6, 6]]}, 400);
  const markedDamage = await action(armorCharacter, markedResult); c = markedDamage.record;
  assert.deepEqual(latest(c).damage!.parts.map(p => [p.type, p.total]), [['fire', 5], ['necrotic', 7], ['lightning', 12]]);
  assert.equal(latest(c).damage!.total, 24); assert.equal(JSON.parse(c.feature_resources_json)['rule:channel-divinity'].used, 1);
  assert.equal(state(c).classState.artificer.arcaneArmor.glimmer![0].claim!.bonus, 12);
  await action(armorCharacter, markedResult, 400);
  c = (await action(armorCharacter, {ability: 'custom-preset-applied', attackId: marked.body.requestId, damageId: markedDamage.body.requestId, appliedOnTargetSheet: true})).record;
  assert.ok(state(c).classState.artificer.arcaneArmor.glimmer![0].claim!.applied);
  await action(armorCharacter, {ability: 'cleric-domain-damage', actionId: `preset:${cp.id}`, hit: true, choice: {maximize: true}}, 400);

  // Grave targeting is bound to this attack, with healing excluded from vulnerability.
  c = await create({class_id: 'cleric', level: 2, _classes: [{class_id: 'cleric', subclass_id: 'grave', level: 2}], _features: ['channel-divinity-1-rest', 'grave--channel-divinity-path-to-the-grave--lvl2'].map(feature_id => ({feature_id, name: feature_id}))});
  const graveId = c.id, gp = preset(); await save(graveId, [gp]);
  const curse = await action(graveId, {ability: 'path-to-grave', target: 'Ogre', visibleWithin30: true});
  await next(graveId); const ga = await action(graveId, {...attack, presetId: gp.id, rolls: [10]});
  const gr = await action(graveId, {ability: 'custom-preset-result', attackId: ga.body.requestId, outcome: 'hit', cleric: {graveId: curse.body.requestId, firstHit: true, modifiers: [{type: 'lightning', resistant: true}]}, rolls: [[3], [4]]});
  assert.equal(latest(gr.record).damage!.total, 8); assert.equal(latest(gr.record).damage!.healing, 4); assert.equal(latest(gr.record).damage!.targetDamage!.base, 9);
  c = await create({class_id: 'cleric', level: 2, _classes: [{class_id: 'cleric', subclass_id: 'war', level: 2}], _features: ['channel-divinity-1-rest', 'war--channel-divinity-guided-strike--lvl2'].map(feature_id => ({feature_id, name: feature_id}))});
  const warId = c.id, wp = preset(); await save(warId, [wp]);
  const wa = await action(warId, {...attack, presetId: wp.id, rolls: [10]});
  const guided = await action(warId, {ability: 'guided-strike', self: true, sourceId: wa.body.requestId, beforeOutcome: true});
  assert.equal(state(guided.record).history[0].total, 27); assert.equal(latest(guided.record).total, 17);
  await action(warId, {ability: 'custom-preset-result', attackId: wa.body.requestId, outcome: 'hit', rolls: [[3], [4]]});
  await action(warId, {ability: 'guided-strike', self: true, sourceId: wa.body.requestId, beforeOutcome: true}, 400);
  console.log('PASS custom attack API: frozen preset/ability/target, natural critical/miss, healing separation, optional raw dice, action/surge/bonus/reaction/free costs and recovery, atomic errors/replay/stale, protected edits/deletion/reload/copy/import, legal armor-Hex-Wrath multiclass and Grave grouped resistance');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
