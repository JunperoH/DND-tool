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
const session = (record: { combat_state_json: string }) => combat(record).classState.spellSaves.at(-1)!;
const result = (record: { combat_state_json: string }, index = 0) => session(record).targets[index].saves.at(-1)!;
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
    _spells: ['dragon-breath', 'contact-other-plane', 'tenser-transformation', 'fireball', 'hold-person', 'web', 'hypnotic-pattern', 'thunderwave', 'healing-word', 'fire-bolt', 'mage-hand', 'mage-armor', 'haste', 'invisibility', 'counterspell', 'shield', 'cure-wounds', 'chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer' })),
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

const choice = (names: string[], careful = false) => ({ targets: names.map((name) => ({ name, metamagic: true })), eligibleTargets: true, carefulSavesNow: careful, targetNotCharmer: false });
const save = (record: { combat_state_json: string }, index = 0, extra = {}): ClassCombatSelection => ({ ability: 'spell-target-save', castId: session(record).cast.id, index,
  number: (session(record).targets[index].saves.at(-1)?.number ?? 0) + 1, saveAbility: session(record).profile.ability, result: 'roll', bonus: 2, rolls: [19, 3], ...extra });
const apply = (record: { combat_state_json: string }, index = 0): ClassCombatSelection => ({ ability: 'spell-save-applied', castId: session(record).cast.id, index, saveId: result(record, index).id });
try {
  const id = await create();
  assert.ok((await read(id)).spells.find((entry: { spell_id: string }) => entry.spell_id === 'fireball').dc_json);
  await action(id, cast('fireball', 'careful', 3), 400);
  await action(id, { ...cast('fireball', 'careful', 3), targets: choice(['A', 'B', 'C', 'D', 'E', 'F'], true) }, 400);
  await action(id, { ...cast('fireball', 'careful', 3), targets: choice(['Ally', ' ally '], true) }, 400);
  await action(id, { ...cast('fireball', 'careful', 3), targets: choice(['Ally']) }, 400);
  const casted = await action(id, { ...cast('fireball', 'careful', 3), targets: choice(['Ally'], true) });
  assert.equal(points(casted.record).used, 1); assert.equal(JSON.parse(casted.record.spell_slots_used_json)[2], 1);
  assert.equal(session(casted.record).profile.dc, 19); assert.equal(result(casted.record).result, 'passed'); assert.equal(result(casted.record).metamagic, 'careful');
  const replay = await req(`/characters/${id}/actions`, 'POST', casted.command); assert.equal(replay.status, 200); assert.equal(points(await replay.json()).used, 1);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...casted.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  const damage: ClassCombatSelection = { ability: 'spell-save-damage', castId: session(casted.record).cast.id, index: 0, saveId: result(casted.record).id,
    mode: 'base', groups: [{ type: 'fire', amount: 63, resistant: true, vulnerable: true }], damageUsesThisSave: true };
  const hurt = await action(id, damage); assert.equal(result(hurt.record).damage!.total, 30); assert.equal(hurt.record.current_hp, 100);
  await action(id, damage, 400); await action(id, apply(hurt.record));
  await turn(id); await action(id, save(await read(id), 0, { rolls: [20], bonus: -2 }), 400);
  const later = { record: await read(id) };
  assert.equal(result(later.record).metamagic, 'careful'); assert.equal(result(later.record).result, 'passed');
  for (const clone of await portable(id)) {
    const clonedCombat = combat(await read(clone));
    assert.deepEqual(clonedCombat.classState.spellSaves, combat(await read(id)).classState.spellSaves);
    assert.deepEqual(clonedCombat.history, combat(later.record).history);
  }

  const breath = await create(); await action(breath, { ...cast('dragon-breath', 'heightened', 2), targets: choice(['Enemy']) });
  const breathSave = await action(breath, save(await read(breath), 0, { rolls: [20, 19] }));
  assert.equal(result(breathSave.record).result, 'passed');
  const breathDamage = await action(breath, { ...damage, castId: session(breathSave.record).cast.id, saveId: result(breathSave.record).id,
    groups: [{ type: 'cold', amount: 25, resistant: true }] });
  assert.equal(result(breathDamage.record).damage!.total, 6);
  assert.equal(points(breathDamage.record).used, 3); assert.equal(breathDamage.record.current_hp, 100);
  for (const clone of await portable(breath)) assert.deepEqual(combat(await read(clone)).classState.spellSaves, combat(breathDamage.record).classState.spellSaves);

  const h = await create(); await action(h, { ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
  await action(h, save(await read(h), 0, { rolls: [19] }), 400);
  const first = await action(h, save(await read(h))); assert.equal(result(first.record).total, 5); assert.equal(result(first.record).mode, 'disadvantage');
  const retry = await req(`/characters/${h}/actions`, 'POST', first.command); assert.equal(retry.status, 200); assert.equal(session(await retry.json()).targets[0].saves.length, 1);
  await action(h, first.command.selection, 400); await action(h, apply(first.record));
  await update(h, { custom_ability_scores_json: '{"cha":30}' }); await turn(h);
  const second = await action(h, save(await read(h), 0, { rolls: [17] })); assert.equal(result(second.record).total, 19); assert.equal(result(second.record).result, 'passed');
  assert.equal(result(second.record).metamagic, null); assert.equal(session(second.record).profile.dc, 19); assert.equal(points(second.record).used, 3);
  const preserved = combat(await read(h)).classState.spellSaves;
  await runtime(h, { type: 'shortRest' }); assert.deepEqual(combat(await read(h)).classState.spellSaves, preserved);
  await runtime(h, { type: 'longRest' }); assert.deepEqual(combat(await read(h)).classState.spellSaves, preserved); assert.equal(points(await read(h)).used, 0);
  await update(h, { _rule_choices: [], _features: [], _spells: [] }); await runtime(h, { type: 'takeDamage', amount: 100 });
  await action(h, apply(await read(h))); assert.equal(result(await read(h)).applied, true);
  const closed = await action(h, { ability: 'close-spell-saves', castId: session(await read(h)).cast.id, resolvedOrCancelled: true }); assert.equal(combat(closed.record).classState.spellSaves.length, 0);

  const adv = await create(); await action(adv, { ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
  await action(adv, save(await read(adv), 0, { advantage: true }), 400);
  const cancelled = await action(adv, save(await read(adv), 0, { advantage: true, rolls: [17] })); assert.equal(result(cancelled.record).mode, 'normal'); assert.equal(result(cancelled.record).result, 'passed');
  const manual = await create(); await action(manual, { ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
  await action(manual, save(await read(manual), 0, { result: 'passed', rolls: undefined }), 400);
  await action(manual, save(await read(manual), 0, { result: 'passed', rolls: undefined, resolvedWithRequiredMode: true }));

  const created = await create(); await action(created, make(3)); await turn(created);
  const temp = await action(created, { ...cast('fireball', 'careful', 3, 'created'), targets: choice(['Ally'], true) });
  assert.equal(points(temp.record).used, 6); assert.equal(session(temp.record).cast.pool, 'created'); assert.equal(combat(temp.record).classState.sorcerer.createdSlots[2].used, 1);
  assert.ok(JSON.parse(temp.record.spell_slots_used_json).every((value: number) => value === 0));
  const pact = await create(6, { _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'warlock', level: 3 }] });
  await action(pact, { ...cast('hold-person', 'heightened', 3, 'pact'), targets: choice(['Enemy']) }, 400);
  const pactCast = await action(pact, { ...cast('hold-person', 'heightened', 2, 'pact'), targets: choice(['Enemy']) }); assert.equal(pactCast.record.pact_slots_used, 1); assert.equal(points(pactCast.record).used, 3);
  const poor = await create(3); await runtime(poor, { type: 'useFeatureResource', resourceId: SORCERY_POINTS, amount: 1 });
  await action(poor, { ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) }, 400);
  assert.equal(combat(await read(poor)).classState.spellSaves.length, 0);
  const own = await create(); const ownName = (await read(own)).name;
  await action(own, { ...cast('contact-other-plane', 'careful', 5), targets: choice([ownName], true) }, 400);
  const fixed = await action(own, { ...cast('contact-other-plane', 'heightened', 5), targets: choice([ownName]) }); assert.equal(session(fixed.record).profile.dc, 15);
  await action(own, { ability: 'spell-save-add-target', castId: session(fixed.record).cast.id, name: 'Other', eligibleTarget: true }, 400);
  console.log('Spell saves API: cast and target transactions, retries/conflicts, three slot pools, first-save mode, fixed and frozen DC, typed damage, copy/import, rests and removed-source/zero-HP followups passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
