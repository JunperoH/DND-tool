import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F } from '../shared/wild-shape-forms.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
const base = process.env.API_BASE;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (r: { combat_state_json: string }) => readCombatState(r.combat_state_json);
const moon = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.beastSpells, F.archdruid];
const transform = (formId = 'wolf', timing: 'action' | 'bonus' = 'bonus'): ClassCombatSelection => ({ ability: 'wild-shape', formId, timing, seen: true, mergeEquipment: true });
async function create(level = 20, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Druid runtime acceptance', race_id: 'human', class_id: 'druid', level,
    max_hp: 30, current_hp: 21, ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}', skill_prof_json: '["athletics"]',
    _classes: [{ class_id: 'druid', level }], _features: moon.map(feature_id => ({ feature_id, name: feature_id })),
    _spells: ['primal-savagery', 'thorn-whip', 'produce-flame', 'fire-bolt', 'shatter', 'earthquake'].map(spell_id => ({ spell_id, spellcasting_source: 'druid', is_prepared: 1 })),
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

async function cast(id: number, spellId: string, level = 0) {
  await action(id, { ability: 'cast-spell', spellId, ...(level ? { slotLevel: level, pool: 'regular' as const } : {}) });
  return state(await read(id)).classState.spellRolls.at(-1)!;
}
try {
  const wolf = await create(); await action(wolf, transform());
  await action(wolf, { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {}, context: { formTarget: { target: 'Guard', packTactics: true } } }, 400);
  const attack = await action(wolf, { ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'attack', options: {}, manual: [17], context: { formTarget: { target: 'Guard', packTactics: true } } });
  assert.equal(state(attack.record).history[0].mode, 'advantage');
  const hitId = state(attack.record).classState.druid.weaponHits[0].id;
  assert.equal((await req(`/characters/${wolf}/actions`, 'POST', attack.command)).status, 200);
  assert.equal((await read(wolf)).revision, attack.record.revision);
  for (const child of await portable(wolf)) {
    const damage = await action(child, { ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formAttackId: hitId, formTarget: { target: 'Changed', creature: false } } });
    assert.equal(state(damage.record).history[0].total, 2); assert.equal(state(damage.record).history[0].target, 'Guard');
    assert.equal((await req(`/characters/${child}/actions`, 'POST', damage.command)).status, 200);
    await action(child, damage.command.selection, 400);
  }
  const rested = (await portable(wolf))[0]; await runtime(rested, { type: 'shortRest' });
  await action(rested, { ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formAttackId: hitId } }, 400);

  const sequence = await create(); await action(sequence, transform());
  const started = await action(sequence, { ability: 'start-attack-action', source: 'normal', actionAvailable: true });
  const sequenceId = state(started.record).classState.attacks.action!.id;
  await action(sequence, { ability: 'sequence-strike', source: 'action', sequenceId, index: 0, weaponId: UNARMED_STRIKE, kind: 'attack', options: {}, manual: [17], context: { formTarget: { target: 'Guard', packTactics: true } } });
  for (const child of await portable(sequence)) {
    const pending = state(await read(child)).classState.druid.weaponHits[0];
    await action(child, { ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formAttackId: pending.id } }, 400);
    await action(child, { ability: 'sequence-strike', source: 'action', sequenceId, index: 0, weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true });
    assert.equal(state(await read(child)).classState.druid.weaponHits.length, 0);
    assert.ok(state(await read(child)).classState.attacks.action!.strikes[0].damageId);
  }

  const siege = await create(); await action(siege, transform('earth-elemental')); const fire = await cast(siege, 'fire-bolt');
  const gate: ClassCombatSelection = { ability: 'spell-roll-attack', castId: fire.cast.id, index: 0, target: 'Gate', formTarget: { creature: false }, rolls: [20] };
  await action(siege, gate, 400); await action(siege, { ...gate, eligibleObject: true });
  for (const child of await portable(siege)) {
    await turn(child); await action(child, { ability: 'end-wild-shape' });
    const damage = await action(child, { ability: 'spell-roll-damage', castId: fire.cast.id, index: 0, rolls: [[1,2,3,4,5,6,7,8]] });
    assert.equal(state(damage.record).history[0].total, 72); assert.match(state(damage.record).history[0].formula, /^2 ×/);
    assert.equal((await req(`/characters/${child}/actions`, 'POST', damage.command)).status, 200);
    await action(child, damage.command.selection, 400);
  }

  const area = await create(); await action(area, transform('earth-elemental')); const thunder = await cast(area, 'shatter', 2);
  await action(area, { ability: 'spell-roll-damage', castId: thunder.cast.id, index: 0, rolls: [[3,4,5]] });
  const roll = state(await read(area)).classState.spellRolls.at(-1)!.instances[0].damage!;
  for (const child of await portable(area)) {
    await turn(child); await action(child, { ability: 'end-wild-shape' }); await update(child, { current_hp: 0, life_status: 'dead', _features: [], _spells: [] });
    const object: ClassCombatSelection = { ability: 'spell-object-damage', castId: thunder.cast.id, index: 0, damageId: roll.id, expectedDamageRevision: roll.revision, target: 'Gate', eligibleObject: true, modifiers: [{ type: 'thunder', resistant: true }] };
    await action(child, { ...object, modifiers: [{ type: 'fire', immune: true }] }, 400);
    const damage = await action(child, object);
    const original = state(damage.record).classState.spellRolls.at(-1)!.instances[0].damage!;
    assert.equal(original.total, 12); assert.equal(original.objects![0].groups[0].base, 24); assert.equal(original.objects![0].total, 12); assert.ok(original.locked);
    assert.equal((await req(`/characters/${child}/actions`, 'POST', damage.command)).status, 200); await action(child, object, 400);
    await action(child, { ability: 'spell-roll-applied', castId: thunder.cast.id, index: 0, damageId: roll.id, expectedDamageRevision: roll.revision });
    const applied = await action(child, { ability: 'spell-object-applied', castId: thunder.cast.id, index: 0, objectId: original.objects![0].id });
    assert.equal((await req(`/characters/${child}/actions`, 'POST', applied.command)).status, 200);
    assert.equal(applied.record.current_hp, 0);
  }
  const manual = await create(); await action(manual, transform('earth-elemental')); const hunger = await cast(manual, 'earthquake', 8);
  await action(manual, { ability: 'spell-manual-damage', castId: hunger.cast.id, index: 0, effect: 'Confirmed object effect', damageTriggered: true, groups: [{ type: 'bludgeoning', amount: 50 }] });
  const mr = state(await read(manual)).classState.spellRolls.at(-1)!.instances[0].damage!;
  const mixed = await action(manual, { ability: 'spell-object-damage', castId: hunger.cast.id, index: 0, damageId: mr.id, expectedDamageRevision: mr.revision, target: 'Eligible object', eligibleObject: true, modifiers: [{ type: 'bludgeoning', resistant: true }] });
  assert.equal(state(mixed.record).history[0].total, 50); assert.equal(state(mixed.record).classState.spellRolls.at(-1)!.instances[0].damage!.total, 50);

  const shark = await create(); await action(shark, transform('hunter-shark')); const thorn = await cast(shark, 'thorn-whip');
  assert.equal(thorn.profile.delivery, 'melee');
  const legacy = state(await read(shark));
  delete legacy.classState.spellRolls.at(-1)!.profile.delivery;
  await update(shark, { combat_state_json: JSON.stringify(legacy) });
  assert.equal(state(await read(shark)).classState.spellRolls.at(-1)!.profile.delivery, undefined);
  await action(shark, { ability: 'spell-roll-attack', castId: thorn.cast.id, index: 0, target: 'Guard', mode: 'disadvantage', formTarget: { bloodFrenzy: true }, rolls: [9] });
  assert.equal(state(await read(shark)).history[0].mode, 'normal');
  const hyena = await create(); await action(hyena, transform('giant-hyena')); await turn(hyena); const primal = await cast(hyena, 'primal-savagery');
  await action(hyena, { ability: 'spell-roll-attack', castId: primal.cast.id, index: 0, target: 'Guard', rolls: [20] });
  await action(hyena, { ability: 'spell-roll-damage', castId: primal.cast.id, index: 0, rolls: [[1,1,1,1,1,1,1,1]] });
  await action(hyena, { ability: 'wild-shape-rampage', hitId: state(await read(hyena)).classState.druid.rampageHits[0].id, reducedToZero: true, movement: 20 });
  assert.ok(state(await read(hyena)).classState.spellRolls.at(-1)!.instances[0].damage!.locked);
  for (const child of await portable(hyena)) assert.equal(state(await read(child)).classState.druid.rampage!.used, false);
  console.log('Form cross attacks API passed: portable unarmed/sequence targets, scope/replay/rest guards, merged equipment gate, spell attack type and Siege critical after reversion, typed area/manual object receipts at zero HP, and persisted spell Rampage');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
