import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { SORCERER_FEATURES as F, SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import { castMetamagicProfiles as M } from '../shared/spell-metamagic.js';
import type { CastMetamagic } from '../shared/spell-cast-state.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
const options: CastMetamagic[] = ['careful', 'heightened'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...options.map((option) => M[option].feature)];
const picks = options.map((option, i) => { const level = i < 2 ? 3 : i === 2 ? 10 : 17; return { choice_id: `choice--core--metamagic--${level}`, option_type: 'class_feature', option_id: M[option].feature, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`, class_id: 'sorcerer', level }; });
const session = (record: { combat_state_json: string }) => combat(record).classState.spellRolls.at(-1)!;
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): Extract<ClassCombatSelection, { ability: 'cast-spell' }> => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
const points = (record: { feature_resources_json: string }) => JSON.parse(record.feature_resources_json)[SORCERY_POINTS];
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'feature_resources_json', 'spell_slots_used_json']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}
async function runtime(id: number, body: unknown) {
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, 200, await response.clone().text()); return response.json();
}
async function update(id: number, body: unknown) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, 200, await response.clone().text()); return read(id);
}
async function create(level = 20, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Sorcerer API acceptance', race_id: 'human', class_id: 'sorcerer', level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
    _classes: [{ class_id: 'sorcerer', level }], _rule_choices: picks, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'contact-other-plane', 'tenser-transformation', 'fireball', 'hold-person', 'web', 'hypnotic-pattern', 'thunderwave', 'healing-word', 'fire-bolt', 'mage-hand', 'mage-armor', 'haste', 'invisibility', 'counterspell', 'shield', 'cure-wounds', 'chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer', is_prepared: 1 })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }], ...extra,
  });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); assert.equal(response.status, 201, await response.clone().text());
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}

features.push('metamagic-empowered-spell');
picks.push({ choice_id: 'choice--core--metamagic--10', option_type: 'class_feature', option_id: 'metamagic-empowered-spell', owner_type: 'class_feature', owner_id: 'metamagic-2', class_id: 'sorcerer', level: 10 });
const roll = (record: { combat_state_json: string }, index = 0) => session(record).instances[index];
const damageSelection = (record: { combat_state_json: string }, index = 0): ClassCombatSelection => ({ ability: 'spell-roll-damage', castId: session(record).cast.id, index, rolls: [[1, 2]] });
const empowerSelection = (record: { combat_state_json: string }, index = 0): ClassCombatSelection => ({ ability: 'spell-empower', castId: session(record).cast.id, index,
  damageId: roll(record, index).damage!.id, expectedDamageRevision: roll(record, index).damage!.revision, dice: [{ part: 0, die: 0 }], rolls: [6] });
async function attack(id: number, index = 0) {
  const { record } = await action(id, { ability: 'spell-roll-attack', castId: session(await read(id)).cast.id, index, target: 'Enemy', rolls: [12] });
  await action(id, { ability: 'spell-roll-outcome', castId: session(record).cast.id, index, attackId: roll(record, index).attack!.id, outcome: 'hit' });
}
try {
  const id = await create(); const casted = await action(id, cast('scorching-ray', undefined, 3));
  assert.equal(session(casted.record).instances.length, 4); assert.equal(points(casted.record).used, 0);
  await attack(id); const damage = await action(id, damageSelection(await read(id)));
  await action(id, damageSelection(await read(id)), 400);
  const command = empowerSelection(damage.record), empowered = await action(id, command);
  assert.equal(points(empowered.record).used, 1); assert.equal(roll(empowered.record).damage!.total, 8);
  const replay = await req(`/characters/${id}/actions`, 'POST', empowered.command); assert.equal(replay.status, 200); assert.equal(points(await replay.json()).used, 1);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...empowered.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  await action(id, command, 400);
  await attack(id, 1); await action(id, damageSelection(await read(id), 1)); await action(id, empowerSelection(await read(id), 1));
  const second = await read(id); assert.equal(points(second).used, 1); assert.equal(session(second).empowered!.used, 2);
  assert.equal(JSON.parse(second.spell_slots_used_json)[2], 1);
  for (const clone of await portable(id)) assert.deepEqual(combat(await read(clone)).classState.spellRolls, combat(second).classState.spellRolls);
  await runtime(id, { type: 'shortRest' }); await runtime(id, { type: 'longRest' });
  assert.deepEqual(combat(await read(id)).classState.spellRolls, combat(second).classState.spellRolls);
  const snapshot = session(await read(id));
  await update(id, { _spells: [], _features: [], _rule_choices: [] }); await runtime(id, { type: 'takeDamage', amount: 100 });
  await action(id, { ability: 'spell-roll-applied', castId: snapshot.cast.id, index: 0, damageId: snapshot.instances[0].damage!.id, expectedDamageRevision: snapshot.instances[0].damage!.revision });
  await action(id, { ability: 'close-spell-rolls', castId: snapshot.cast.id, resolvedOrCancelled: true }); assert.equal(combat(await read(id)).classState.spellRolls.length, 0);

  const poor = await create(); await action(poor, cast('scorching-ray', undefined, 2)); await attack(poor); await action(poor, damageSelection(await read(poor)));
  await runtime(poor, { type: 'useFeatureResource', resourceId: SORCERY_POINTS, amount: 20 });
  await action(poor, empowerSelection(await read(poor)), 400); assert.equal(roll(await read(poor)).damage!.total, 3);
  const fake = await create(20, { _rule_choices: [] }); await action(fake, cast('scorching-ray', undefined, 2)); await attack(fake); await action(fake, damageSelection(await read(fake)));
  await action(fake, empowerSelection(await read(fake)), 400);

  const area = await create(); const castArea = await action(area, { ...cast('fireball', 'careful', 3), targets: {
    targets: [{ name: 'Ally', metamagic: true }], eligibleTargets: true, carefulSavesNow: true, targetNotCharmer: false } });
  await action(area, { ability: 'spell-roll-damage', castId: session(castArea.record).cast.id, index: 0, rolls: [[1,1,1,1,1,1,1,1]] });
  await action(area, empowerSelection(await read(area))); const areaRecord = await read(area), areaRoll = roll(areaRecord).damage!;
  const target = combat(areaRecord).classState.spellSaves[0].targets[0].saves[0];
  const targetDamage: ClassCombatSelection = { ability: 'spell-save-damage', castId: session(areaRecord).cast.id, index: 0, saveId: target.id,
    mode: 'base', groups: [{ type: 'fire', amount: 13, resistant: true }], sourceRoll: { id: areaRoll.id, revision: areaRoll.revision }, damageUsesThisSave: true };
  await action(area, { ...targetDamage, sourceRoll: { id: areaRoll.id, revision: 1 } }, 400);
  await action(area, targetDamage); assert.equal(roll(await read(area)).damage!.locked, true);
  assert.equal(combat(await read(area)).classState.spellSaves[0].targets[0].saves[0].damage!.total, 3);
  assert.equal(points(await read(area)).used, 2); assert.equal((await read(area)).current_hp, 100);

  const monk = await create(20, { _classes: [{ class_id: 'sorcerer', level: 17 }, { class_id: 'monk', level: 3 }],
    _features: [...features, 'deflect-missiles'].map(feature_id => ({ feature_id, name: feature_id })) });
  await action(monk, cast('fireball', undefined, 3)); const bookkeeping = combat(await read(monk)), missileId = crypto.randomUUID();
  bookkeeping.classState.monk.missile = { id: missileId, weaponId: null, attackId: null, damageId: null, outcome: 'pending' };
  await update(monk, { combat_state_json: JSON.stringify(bookkeeping) });
  await action(monk, { ability: 'close-spell-rolls', castId: session(await read(monk)).cast.id, resolvedOrCancelled: true });
  assert.equal(combat(await read(monk)).classState.monk.missile!.id, missileId);

  const wizard = await create(20, { _classes: [{ class_id: 'wizard', level: 20 }], _spells: [
    { spell_id: 'fireball', spellcasting_source: 'wizard', is_prepared: 0 }, { spell_id: 'fire-bolt', spellcasting_source: 'wizard', is_prepared: 0 }] });
  await action(wizard, cast('fireball', undefined, 3), 400); await action(wizard, cast('fire-bolt'));
  await turn(wizard); assert.equal(session(await read(wizard)).cast.castingClass, 'wizard');
  console.log('Spell rolls API: atomic cast/damage/Empowered, replay/conflicts, shared ray budget, target revision bindings, preparation, copy/import, rests and zero-HP bookkeeping passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
