import { assertHttpStatus } from './http-test-response.js';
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
const options: CastMetamagic[] = ['transmuted'];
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
  const payload = await response.text();
  assert.equal(response.status, status, payload);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'feature_resources_json', 'spell_slots_used_json']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: JSON.parse(payload), command };
}
async function runtime(id: number, body: unknown) {
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  const payload = await response.text();
  assert.equal(response.status, 200, payload);
  return JSON.parse(payload);
}
async function update(id: number, body: unknown) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  await assertHttpStatus(response, 200); return read(id);
}
async function create(level = 20, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Sorcerer API acceptance', race_id: 'human', class_id: 'sorcerer', level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
    _classes: [{ class_id: 'sorcerer', level }], _rule_choices: picks, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'contact-other-plane', 'tenser-transformation', 'fireball', 'hold-person', 'web', 'hypnotic-pattern', 'thunderwave', 'healing-word', 'fire-bolt', 'mage-hand', 'mage-armor', 'haste', 'invisibility', 'counterspell', 'shield', 'cure-wounds', 'chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer', is_prepared: 1 })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }], ...extra,
  });
  await assertHttpStatus(response, 201); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); await assertHttpStatus(response, 201);
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}


const seeking = 'tcoe2020--sorcerer-metamagic-seeking-spell';
features.push(seeking, 'metamagic-empowered-spell');
picks.push({ ...picks[0], option_id: seeking }, { ...picks[0], choice_id: 'choice--core--metamagic--10', level: 10, owner_id: 'metamagic-2', option_id: 'metamagic-empowered-spell' });
const roll = (record: { combat_state_json: string }, index = 0) => session(record).instances[index];
const converted = (spellId = 'scorching-ray', level = 2, pool: 'regular' | 'pact' | 'created' = 'regular'): ClassCombatSelection => ({ ...cast(spellId, 'transmuted', level, pool), damageConversion: { from: 'fire', to: 'cold' } });
const seekSelection = (record: { combat_state_json: string }, index = 0): ClassCombatSelection => ({ ability: 'spell-seek', castId: session(record).cast.id, index, attackId: roll(record, index).attack!.id, dieIndex: 0, roll: 15 });
async function missed(id: number, index = 0) {
  const { record } = await action(id, { ability: 'spell-roll-attack', castId: session(await read(id)).cast.id, index, target: 'Enemy', rolls: [1] }); return record;
}
try {
  const id = await create(); const casting = await action(id, converted());
  assert.equal(points(casting.record).used, 1); assert.equal(session(casting.record).profile.parts[0].type, 'cold');
  const castReplay = await req(`/characters/${id}/actions`, 'POST', casting.command); assert.equal(castReplay.status, 200); assert.equal(points(await castReplay.json()).used, 1);
  const failed = await missed(id), originalId = roll(failed).attack!.id;
  const sought = await action(id, seekSelection(failed)); assert.equal(points(sought.record).used, 3);
  const replay = await req(`/characters/${id}/actions`, 'POST', sought.command); assert.equal(replay.status, 200); assert.equal(points(await replay.json()).used, 3);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...sought.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  await action(id, { ability: 'spell-roll-outcome', castId: session(failed).cast.id, index: 0, attackId: originalId, outcome: 'hit' }, 400);
  await action(id, { ability: 'spell-roll-outcome', castId: session(sought.record).cast.id, index: 0, attackId: roll(sought.record).attack!.id, outcome: 'hit' });
  const damaged = (await action(id, { ability: 'spell-roll-damage', castId: session(sought.record).cast.id, index: 0, rolls: [[1, 2]] })).record;
  const result = (await action(id, { ability: 'spell-empower', castId: session(damaged).cast.id, index: 0, damageId: roll(damaged).damage!.id,
    expectedDamageRevision: 1, dice: [{ part: 0, die: 0 }], rolls: [6] })).record;
  assert.equal(points(result).used, 4); assert.equal(roll(result).damage!.total, 8); assert.equal(roll(result).damage!.parts[0].type, 'cold');
  assert.equal(JSON.parse(result.spell_slots_used_json)[1], 1);
  const otherRay = await missed(id, 1); await action(id, seekSelection(otherRay, 1), 400);
  const frozen = session(await read(id));
  for (const clone of await portable(id)) assert.deepEqual(session(await read(clone)), frozen);
  await runtime(id, { type: 'shortRest' }); await runtime(id, { type: 'longRest' }); assert.deepEqual(session(await read(id)), frozen);
  await update(id, { _spells: [], _features: [], _rule_choices: [] }); await runtime(id, { type: 'takeDamage', amount: 100 });
  await action(id, { ability: 'spell-roll-applied', castId: frozen.cast.id, index: 0, damageId: frozen.instances[0].damage!.id, expectedDamageRevision: 2 });
  await action(id, { ability: 'close-spell-rolls', castId: frozen.cast.id, resolvedOrCancelled: true });

  // Invalid selections and late resource failures leave the cast, slots, timing, HP and revision untouched.
  const invalid = await create();
  for (const selection of [cast('fireball', 'transmuted', 3), { ...cast('fireball', undefined, 3), damageConversion: { from: 'fire', to: 'cold' } },
    { ...cast('fireball', 'transmuted', 3), damageConversion: { from: 'fire', to: 'fire' } },
    { ...cast('fireball', 'transmuted', 3), damageConversion: { from: 'cold', to: 'fire' } }, converted('mage-hand', 0),
    { ...converted('fireball', 3), targets: { targets: [{ name: 'Enemy', metamagic: true }], eligibleTargets: true } }]) {
    await action(invalid, selection as ClassCombatSelection, 400);
  }
  await runtime(invalid, { type: 'useFeatureResource', resourceId: SORCERY_POINTS, amount: 20 });
  await action(invalid, converted(), 400);
  const poor = await create(); await action(poor, cast('scorching-ray', undefined, 2)); const missedPoor = await missed(poor);
  await runtime(poor, { type: 'useFeatureResource', resourceId: SORCERY_POINTS, amount: 19 }); await action(poor, seekSelection(missedPoor), 400);
  const unselected = await create(20, { _rule_choices: [] }); await action(unselected, converted(), 400);
  await action(unselected, cast('scorching-ray', undefined, 2)); await action(unselected, seekSelection(await missed(unselected)), 400);

  // Both alternate slot pools pay for exactly one cast; the reroll spends only sorcery points.
  const pact = await create(20, { _classes: [{ class_id: 'sorcerer', level: 17 }, { class_id: 'warlock', level: 3 }] });
  await action(pact, converted('scorching-ray', 2, 'pact')); await action(pact, seekSelection(await missed(pact)));
  const p = await read(pact); assert.equal(p.pact_slots_used, 1); assert.equal(points(p).used, 3); assert.equal(JSON.parse(p.spell_slots_used_json).some((used: number) => used > 0), false);
  const created = await create(); await action(created, { ability: 'create-spell-slot', level: 2, bonusAvailable: true }); await turn(created);
  await action(created, converted('scorching-ray', 2, 'created')); await action(created, seekSelection(await missed(created)));
  const made = await read(created); assert.equal(combat(made).classState.sorcerer.createdSlots[1].used, 1); assert.equal(points(made).used, 6);
  assert.equal(JSON.parse(made.spell_slots_used_json).some((used: number) => used > 0), false);

  // The exact converted roll is the only accepted source for linked saving-throw reductions.
  const area = await create(); const areaCast = (await action(area, { ...converted('fireball', 3), targets: { targets: [{ name: 'Enemy', metamagic: false }], eligibleTargets: true } })).record;
  const castId = session(areaCast).cast.id;
  await action(area, { ability: 'spell-target-save', castId, index: 0, number: 1, saveAbility: 'dex', result: 'passed', resolvedWithRequiredMode: true });
  const areaDamage = (await action(area, { ability: 'spell-roll-damage', castId, index: 0, rolls: [Array(8).fill(2)] })).record;
  const saveId = combat(areaDamage).classState.spellSaves[0].targets[0].saves[0].id, damage = roll(areaDamage).damage!;
  const reduce = { ability: 'spell-save-damage' as const, castId, index: 0, saveId, mode: 'base' as const, damageUsesThisSave: true as const,
    sourceRoll: { id: damage.id, revision: damage.revision }, groups: [{ type: 'cold' as const, amount: 16, resistant: true }] };
  await action(area, { ...reduce, groups: [{ type: 'fire', amount: 16 }] }, 400);
  const reduced = (await action(area, reduce)).record; assert.equal(combat(reduced).classState.spellSaves[0].targets[0].saves[0].damage!.total, 4);
  assert.equal(roll(reduced).damage!.locked, true); assert.equal(points(reduced).used, 1); assert.equal(reduced.current_hp, 100);
  console.log('Seeking/Transmuted API: exact-once costs, stale attack IDs, atomic failures, alternate slot pools, linked typed reductions and copy/export/import/rest persistence passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
