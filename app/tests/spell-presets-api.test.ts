import { trackedCreationBody } from './tracked-api-fixture.js';
import { SPELL_DAMAGE_TYPES } from '../shared/spell-roll-state.js';
import { dicePresetSchema } from '../shared/combat.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { SORCERER_FEATURES as F } from '../shared/sorcerer-combat.js';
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
const preset = (spellId: string) => dicePresetSchema.parse({ id: 'cast-combo', name: 'Preset API combo', sourceType: 'spell', sourceId: spellId, category: 'action', attack: false, attackAbility: 'none', attackProficiency: false, attackBonus: 0,
  parts: [{ id: 'rider', name: 'Declared cold', count: 1, die: 6, bonus: 1, ability: 'cha', damageType: 'cold', optional: true, enabled: true, critical: true, condition: 'This hit qualifies' }] });
const install = async (id: number, spellId: string) => { const state = combat(await read(id)); state.presets = [preset(spellId)]; return update(id, { combat_state_json: JSON.stringify(state) }); };
try {
  const id = await create(); await install(id, 'scorching-ray');
  const casting = { ...cast('scorching-ray', undefined, 3), presetId: 'cast-combo' };
  const paid = await action(id, casting);
  assert.equal(JSON.parse(paid.record.spell_slots_used_json)[2], 1);
  assert.equal(session(paid.record).cast.preset!.parts[0].resolvedBonus, 6);
  const replayCast = await req(`/characters/${id}/actions`, 'POST', paid.command); assert.equal(replayCast.status, 200);
  assert.equal(JSON.parse((await replayCast.json()).spell_slots_used_json)[2], 1);
  const castId = session(paid.record).cast.id;
  await action(id, { ability: 'spell-roll-attack', castId, index: 0, target: 'Guard', rolls: [20] });
  const changed = combat(await read(id)); changed.presets = [];
  changed.classState.spellRolls[0].cast.preset!.parts[0].resolvedBonus = 999;
  changed.classState.spellRolls[0].instances[0].attack = null;
  await update(id, { combat_state_json: JSON.stringify(changed), custom_ability_scores_json: '{"cha":8}' });
  assert.equal(session(await read(id)).cast.preset!.parts[0].resolvedBonus, 6);
  assert.equal(roll(await read(id)).attack!.dice[0], 20);
  const damage: ClassCombatSelection = { ability: 'spell-roll-damage', castId, index: 0, rolls: [[1,2,3,4]], presetParts: ['rider'], presetConditionsConfirmed: true, presetRolls: [[2,3]] };
  await action(id, { ...damage, presetConditionsConfirmed: false }, 400);
  await action(id, { ...damage, presetRolls: [[2]] }, 400);
  const rolled = await action(id, damage); assert.equal(roll(rolled.record).damage!.total, 21);
  assert.equal(combat(rolled.record).history[0].target, 'Guard');
  assert.deepEqual(combat(rolled.record).history[0].spellPreset, { castId, id: 'cast-combo', name: 'Preset API combo' });
  const replay = await req(`/characters/${id}/actions`, 'POST', rolled.command); assert.equal(replay.status, 200);
  assert.equal((await replay.json()).revision, rolled.record.revision);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...rolled.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  await action(id, damage, 400);
  const snapshots = combat(await read(id)).classState.spellRolls;
  for (const clone of await portable(id)) assert.deepEqual(combat(await read(clone)).classState.spellRolls, snapshots);
  await runtime(id, { type: 'shortRest' }); await runtime(id, { type: 'longRest' });
  assert.deepEqual(combat(await read(id)).classState.spellRolls, snapshots);
  await action(id, casting, 400);
  await action(id, { ability: 'close-spell-rolls', castId, resolvedOrCancelled: true });
  assert.equal(combat(await read(id)).classState.spellRolls.length, 0);
  await action(id, { ability: 'resume-spell-rolls', castId }, 400);

  const area = await create(); await install(area, 'fireball');
  const castArea = await action(area, { ...cast('fireball', 'careful', 3), presetId: 'cast-combo', targets: { targets: [{ name: 'Ally', metamagic: true }], eligibleTargets: true, carefulSavesNow: true, targetNotCharmer: false } });
  const areaCast = session(castArea.record).cast.id;
  const areaRolled = await action(area, { ability: 'spell-roll-damage', castId: areaCast, index: 0, rolls: [[1,1,1,1,1,1,1,1]], presetParts: ['rider'], presetConditionsConfirmed: true, presetRolls: [[3]] });
  const damageRoll = roll(areaRolled.record).damage!;
  const save = combat(areaRolled.record).classState.spellSaves[0].targets[0].saves[0];
  await action(area, { ability: 'spell-save-damage', castId: areaCast, index: 0, saveId: save.id, mode: 'base', sourceRoll: { id: damageRoll.id, revision: damageRoll.revision }, damageUsesThisSave: true,
    groups: [{ type: 'fire', amount: 8, resistant: false }, { type: 'cold', amount: 9, resistant: true }] });
  assert.equal(combat(await read(area)).classState.spellSaves[0].targets[0].saves[0].damage!.total, 6, '4 fire + 2 cold after save then resistance');
  assert.equal(roll(await read(area)).damage!.locked, true);

  // Twelve user groups plus the source may contain all thirteen damage types.
  await turn(area);
  const full = combat(await read(area)), many = preset('fireball');
  many.parts = SPELL_DAMAGE_TYPES.filter(type => type !== 'fire').map((type, index) => ({ ...many.parts[0], id: `type-${index}`, damageType: type, ability: 'none', optional: false, condition: '' }));
  full.presets = [many]; await update(area, { combat_state_json: JSON.stringify(full) });
  const manyCast = await action(area, { ...cast('fireball', 'careful', 3), presetId: 'cast-combo', targets: { targets: [{ name: 'Other', metamagic: true }], eligibleTargets: true, carefulSavesNow: true, targetNotCharmer: false } });
  const manyId = session(manyCast.record).cast.id;
  const manyRoll = await action(area, { ability: 'spell-roll-damage', castId: manyId, index: 0, rolls: [[1,1,1,1,1,1,1,1]], presetRolls: Array.from({ length: 12 }, () => [1]) });
  assert.equal(roll(manyRoll.record).damage!.parts.length, 13);
  const manySave = combat(manyRoll.record).classState.spellSaves.find(entry => entry.cast.id === manyId)!.targets[0].saves[0];
  await action(area, { ability: 'spell-save-damage', castId: manyId, index: 0, saveId: manySave.id, mode: 'base', damageUsesThisSave: true,
    sourceRoll: { id: roll(manyRoll.record).damage!.id, revision: 1 }, groups: SPELL_DAMAGE_TYPES.map(type => ({ type, amount: type === 'fire' ? 8 : 2 })) });
  assert.equal(combat(await read(area)).classState.spellSaves.find(entry => entry.cast.id === manyId)!.targets[0].saves[0].damage!.total, 16);

  const transmuted = 'tcoe2020--sorcerer-metamagic-transmuted-spell';
  const converted = await create(20, { _features: [...features, transmuted].map(feature_id => ({ feature_id, name: feature_id })),
    _rule_choices: [...picks, { choice_id: 'choice--core--metamagic--17', option_type: 'class_feature', option_id: transmuted, owner_type: 'class_feature', owner_id: 'metamagic-3', class_id: 'sorcerer', level: 17 }] });
  const convertState = combat(await read(converted)), convertPreset = preset('fireball');
  convertPreset.parts[0].damageType = 'fire'; convertPreset.parts[0].optional = false; convertPreset.parts[0].condition = '';
  convertState.presets = [convertPreset]; await update(converted, { combat_state_json: JSON.stringify(convertState) });
  const convertedCast = await action(converted, { ...cast('fireball', 'transmuted', 3), presetId: 'cast-combo', damageConversion: { from: 'fire', to: 'cold' }, targets: { targets: [{ name: 'Other', metamagic: false }], eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false } });
  const convertedId = session(convertedCast.record).cast.id;
  const convertedRoll = await action(converted, { ability: 'spell-roll-damage', castId: convertedId, index: 0, rolls: [[1,1,1,1,1,1,1,1]], presetRolls: [[3]] });
  assert.deepEqual(roll(convertedRoll.record).damage!.parts.map(part => part.type), ['cold', 'fire']);
  const convertedSave = await action(converted, { ability: 'spell-target-save', castId: convertedId, index: 0, number: 1, saveAbility: 'dex', result: 'passed', resolvedWithRequiredMode: true });
  const convertedSaveId = combat(convertedSave.record).classState.spellSaves[0].targets[0].saves[0].id;
  await action(converted, { ability: 'spell-save-damage', castId: convertedId, index: 0, saveId: convertedSaveId, mode: 'base', damageUsesThisSave: true,
    sourceRoll: { id: roll(convertedRoll.record).damage!.id, revision: 1 }, groups: [{ type: 'cold', amount: 8 }, { type: 'fire', amount: 9 }] });
  assert.equal(combat(await read(converted)).classState.spellSaves[0].targets[0].saves[0].damage!.total, 8, 'custom fire retains its type through Transmuted Spell and target reductions');
  // A real warlock pact resource, Hex and independent blast instances use the same path.
  const warlock = await create(5, { class_id: 'warlock', _classes: [{ class_id: 'warlock', level: 5 }], _features: [], _rule_choices: [], _spells: ['hex','eldritch-blast','arms-of-hadar'].map(spell_id => ({ spell_id, spellcasting_source: 'warlock', is_prepared: 1 })) });
  await action(warlock, { ability: 'cast-spell', spellId: 'hex', pool: 'pact', slotLevel: 3, targetMark: { target: 'Guard', eligibleCreature: true, hexAbility: 'wis' } });
  await install(warlock, 'eldritch-blast');
  const blast = await action(warlock, { ability: 'cast-spell', spellId: 'eldritch-blast', presetId: 'cast-combo' });
  const blastId = session(blast.record).cast.id;
  await action(warlock, { ability: 'spell-roll-attack', castId: blastId, index: 0, target: 'Guard', rolls: [20] });
  await action(warlock, { ability: 'spell-roll-damage', castId: blastId, index: 0, rolls: [[2,3],[4,5]], presetParts: ['rider'], presetConditionsConfirmed: true, presetRolls: [[1,2]] });
  const blastRoll = roll(await read(warlock)).damage!;
  assert.deepEqual(blastRoll.parts.map(part => part.id), ['spell-base', 'mark:hex', 'preset:rider']);
  assert.equal((await read(warlock)).pact_slots_used, 1);
  await turn(warlock); await install(warlock, 'arms-of-hadar');
  await action(warlock, { ability: 'cast-spell', spellId: 'arms-of-hadar', presetId: 'cast-combo', pool: 'pact', slotLevel: 3 });
  await action(warlock, { ability: 'cast-spell', spellId: 'arms-of-hadar', presetId: 'cast-combo', pool: 'pact', slotLevel: 3 }, 400);
  await runtime(warlock, { type: 'shortRest' }); assert.equal((await read(warlock)).pact_slots_used, 0);
  console.log('PASS spell presets API: authoritative paid snapshot, pact exhaustion/rest, Hex per-hit, typed target reductions, rollback/replay/conflict, immutable edit, copy/import/reload and closure');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE'); }
