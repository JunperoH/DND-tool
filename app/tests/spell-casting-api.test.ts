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
const options: CastMetamagic[] = ['quickened', 'subtle', 'distant', 'extended'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...options.map((option) => M[option].feature)];
const picks = options.map((option, i) => { const level = i < 2 ? 3 : i === 2 ? 10 : 17; return { choice_id: `choice--core--metamagic--${level}`, option_type: 'class_feature', option_id: M[option].feature, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`, class_id: 'sorcerer', level }; });
const latest = (record: { combat_state_json: string }) => combat(record).classState.spellCasts[0];
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): ClassCombatSelection => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
const state = (record: { combat_state_json: string }) => combat(record).classState.sorcerer;
const points = (record: { feature_resources_json: string }) => JSON.parse(record.feature_resources_json)[SORCERY_POINTS];
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  const text = await response.text();
  assert.equal(response.status, status, text);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'feature_resources_json', 'spell_slots_used_json']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: text ? JSON.parse(text) : null, command };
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
    _spells: ['thunderwave', 'healing-word', 'fire-bolt', 'mage-hand', 'mage-armor', 'haste', 'invisibility', 'counterspell', 'shield', 'cure-wounds', 'chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer' })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }], ...extra,
  });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
const make = (level = 1): ClassCombatSelection => ({ ability: 'create-spell-slot', level, bonusAvailable: true });
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); assert.equal(response.status, 201, await response.clone().text());
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}

try {
  const id = await create(20,{subclass_id:'divine-soul',_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:20}],_features:[...features,'divine-soul--divine-magic--lvl1'].map(feature_id=>({feature_id,name:feature_id}))}), before = await read(id);
  assert.equal(combat(before).classState.spellCasts.length, 0);
  const q = await action(id, cast('thunderwave', 'quickened', 3));
  assert.equal(points(q.record).used, 2); assert.equal(JSON.parse(q.record.spell_slots_used_json)[2], 1);
  assert.equal(latest(q.record).id, q.command.requestId); assert.equal(latest(q.record).metamagic, 'quickened');
  assert.equal(latest(q.record).baseLevel, 1); assert.equal(latest(q.record).castLevel, 3);
  assert.equal(latest(q.record).original.castingTime, '1 action'); assert.equal(latest(q.record).effective.castingTime, '1 bonus action');
  const replay = await req(`/characters/${id}/actions`, 'POST', q.command); assert.equal(replay.status, 200);
  assert.equal(points(await replay.json()).used, 2); assert.equal(combat(await read(id)).classState.spellCasts.length, 1);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...q.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  await action(id, cast('mage-armor', undefined, 1), 400); await action(id, cast('fire-bolt', 'quickened'), 400);
  await action(id, cast('mage-hand')); assert.equal(points(await read(id)).used, 2);
  for (const clone of await portable(id)) {
    const saved = await read(clone); assert.deepEqual(combat(saved).classState.spellCasts, combat(await read(id)).classState.spellCasts);
    await action(clone, cast('fire-bolt', 'quickened'), 400);
  }
  await turn(id); await action(id, cast('chromatic-orb', 'subtle', 1));
  const subtle = latest(await read(id)); assert.equal(subtle.effective.components, '["M"]'); assert.deepEqual(JSON.parse(subtle.original.components!), ['V', 'S', 'M']);
  assert.equal(subtle.effective.material, subtle.original.material); assert.ok(subtle.effective.material);
  await turn(id);  await action(id, cast('haste', 'extended', 3)); assert.equal(latest(await read(id)).effective.duration, 'Concentration, up to 2 minutes');
  await turn(id);  await action(id, cast('mage-armor', 'extended', 1)); assert.equal(latest(await read(id)).effective.duration, '16 hours');
  assert.equal(combat(await read(id)).concentration, 'haste');
  await action(id, cast('shield', 'extended', 1), 400);
  await turn(id);  await action(id, cast('cure-wounds', 'distant', 1)); assert.equal(latest(await read(id)).effective.range, '30 feet');
  await turn(id);  await action(id, cast('fire-bolt', 'distant')); assert.equal(latest(await read(id)).effective.range, '240 feet');
  await action(id, cast('shield', 'distant', 1), 400);
  const counter = await action(id, cast('counterspell', 'distant', 3));
  assert.equal(latest(counter.record).effective.range, '120 feet'); assert.match(latest(counter.record).effective.castingTime, /within 60 feet/);
  assert.equal(combat(counter.record).classState.reactionUsed, true); await action(id, cast('shield', 'subtle', 1), 400);
  await turn(id); await action(id, cast('shield', 'subtle', 1));
  const historic = combat(await read(id)).classState.spellCasts;
  await runtime(id, { type: 'shortRest' }); assert.deepEqual(combat(await read(id)).classState.spellCasts, historic);
  await runtime(id, { type: 'longRest' }); assert.deepEqual(combat(await read(id)).classState.spellCasts, historic);
  assert.equal(points(await read(id)).used, 0);
  await update(id, { _rule_choices: [] }); assert.deepEqual(combat(await read(id)).classState.spellCasts, historic);
  await action(id, cast('fire-bolt', 'quickened'), 400);

  const durations = await create();
  for (const spellId of ['control-flames', 'mold-earth', 'shape-water']) {
    await turn(durations);
    const previousPoints = points(await read(durations)).used;
    await action(durations, cast(spellId, 'extended'), 400);
    const lasting = await action(durations, { ability: 'cast-spell', spellId, metamagic: 'extended', extendedMode: 'lasting' });
    assert.equal(latest(lasting.record).extendedMode, 'lasting'); assert.equal(latest(lasting.record).effective.duration, '2 hours');
    assert.equal(latest(lasting.record).original.duration, 'Instantaneous or 1 hour (see below)');
    assert.equal(points(lasting.record).used, previousPoints + 1); assert.ok(JSON.parse(lasting.record.spell_slots_used_json).every((n: number) => n === 0));
    await action(durations, { ability: 'cast-spell', spellId, metamagic: 'subtle', extendedMode: 'lasting' }, 400);
    await action(durations, { ability: 'cast-spell', spellId, extendedMode: 'lasting' }, 400);
    await turn(durations);await action(durations, cast(spellId)); assert.equal(latest(await read(durations)).extendedMode, null);
  }
  await action(durations, { ability: 'cast-spell', spellId: 'mage-armor', slotLevel: 1, pool: 'regular', metamagic: 'extended', extendedMode: 'lasting' }, 400);
  await turn(durations);
  const summon = await action(durations, cast('summon-aberration', 'extended', 4));
  assert.equal(latest(summon.record).effective.duration, 'Concentration, up to 2 hours');
  assert.equal(latest(summon.record).original.duration, 'Concentration, up to 1 hour.');
  assert.equal(points(summon.record).used, 4); assert.equal(JSON.parse(summon.record.spell_slots_used_json)[3], 1);
  for (const clone of await portable(durations)) assert.deepEqual(combat(await read(clone)).classState.spellCasts, combat(await read(durations)).classState.spellCasts);

  const created = await create(); await action(created, make(3)); await turn(created);
  await action(created, cast('thunderwave', 'quickened', 3, 'created'));
  const paid = await read(created); assert.equal(latest(paid).pool, 'created'); assert.equal(state(paid).createdSlots[2].used, 1);
  assert.equal(points(paid).used, 7); assert.ok(JSON.parse(paid.spell_slots_used_json).every((n: number) => n === 0));
  const exhausted = await create(); await runtime(exhausted, { type: 'useFeatureResource', resourceId: SORCERY_POINTS, amount: 20 });
  await action(exhausted, cast('thunderwave', 'quickened', 1), 400);
  assert.equal(combat(await read(exhausted)).classState.spellCasts.length, 0);
  await runtime(exhausted, { type: 'returnFeatureResource', resourceId: SORCERY_POINTS, amount: 20 });
  await action(exhausted, { ability: 'next-turn' }); await action(exhausted, cast('fire-bolt', 'quickened'), 400);
  await action(exhausted, { ability: 'start-own-turn' }); await runtime(exhausted, { type: 'takeDamage', amount: 100 });
  await action(exhausted, cast('fire-bolt', 'quickened'), 400);

  const mixed = await create(6, { _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'bard', level: 3 }], _spells: [{ spell_id: 'thunderwave' }, { spell_id: 'fire-bolt' }] });
  await action(mixed, cast('thunderwave', 'quickened', 1), 400);
  const sourced = await action(mixed, { ...cast('thunderwave', 'quickened', 1), castingClass: 'bard' });
  assert.equal(latest(sourced.record).castingClass, 'bard'); assert.equal(points(sourced.record).max, 3);
  const pact = await create(6, { _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'warlock', level: 3 }] });
  await action(pact, cast('thunderwave', 'quickened', 3, 'pact'), 400);
  const p = await action(pact, cast('thunderwave', 'quickened', 2, 'pact'));
  assert.equal(latest(p.record).pool, 'pact'); assert.equal(p.record.pact_slots_used, 1);
  for (const level of [1, 2]) { const low = await create(level); await action(low, cast('fire-bolt', 'quickened'), 400); }
  const legacy = await create(20, { _rule_choices: [] }); await action(legacy, cast('fire-bolt', 'quickened'), 400);
  const oldState = combat(await read(legacy)); delete (oldState.classState as Partial<typeof oldState.classState>).spellCasts;
  await update(legacy, { combat_state_json: JSON.stringify(oldState) }); await action(legacy, cast('fire-bolt'));
  assert.equal(combat(await read(legacy)).classState.spellCasts.length, 1);
  console.log('Spell casting API: atomic Metamagic/slot payments, retries/stale revision, cast snapshots, actual choices, sources and three pools, reactions, rollback, rest/copy/export and legacy defaults passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
