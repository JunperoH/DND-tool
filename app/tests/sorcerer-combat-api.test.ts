import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { SORCERER_FEATURES as F, SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import { newPreset } from '../shared/combat-rolls.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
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
async function create(level = 7, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Sorcerer API acceptance', race_id: 'human', class_id: 'sorcerer', level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
    _classes: [{ class_id: 'sorcerer', level }], _features: Object.values(F).map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['thunderwave', 'healing-word', 'fire-bolt'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer' })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }], ...extra,
  });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
const make = (level = 1): ClassCombatSelection => ({ ability: 'create-spell-slot', level, bonusAvailable: true });
const convert = (pool: 'regular' | 'pact' | 'created', level = 1, allowOverflow = false): ClassCombatSelection => ({ ability: 'convert-spell-slot', pool, level, bonusAvailable: true, allowOverflow });
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); assert.equal(response.status, 201, await response.clone().text());
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}
try {
  const id = await create(), before = await read(id);
  assert.equal(points(before).max, 7); assert.equal((JSON.parse(before.spell_slots_total_json ?? 'null') ?? before.derived.snapshot.spellSlots)[4] ?? 0, 0);
  await action(id, make(6), 400); await action(id, convert('regular'), 400);
  const created = await action(id, make(5));
  assert.equal(points(created.record).used, 7); assert.deepEqual(state(created.record).createdSlots[4], { total: 1, used: 0 });
  assert.equal(created.record.spell_slots_total_json, before.spell_slots_total_json);
  assert.equal(JSON.parse(created.record.spell_slots_used_json).some((used: number) => used > 0), false);
  const retry = await req(`/characters/${id}/actions`, 'POST', created.command); assert.equal(retry.status, 200); assert.equal((await retry.json()).revision, created.record.revision);
  const stale = await req(`/characters/${id}/actions`, 'POST', { ...created.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  await action(id, make(), 400); await action(id, { ability: 'cast-spell', spellId: 'healing-word', pool: 'created', slotLevel: 5 }, 400);
  for (const other of [...await portable(id), id]) {
    assert.deepEqual(state(await read(other)).createdSlots[4], { total: 1, used: 0 });
    const casting = await action(other, { ability: 'cast-spell', spellId: 'thunderwave', pool: 'created', slotLevel: 5 });
    assert.equal(state(casting.record).createdSlots[4].used, 1); assert.equal(JSON.parse(casting.record.spell_slots_used_json).some((used: number) => used > 0), false);
    const duplicate = await req(`/characters/${other}/actions`, 'POST', casting.command); assert.equal(duplicate.status, 200); assert.equal(state(await duplicate.json()).createdSlots[4].used, 1);
    await action(other, { ability: 'cast-spell', spellId: 'thunderwave', pool: 'created', slotLevel: 5 }, 400);
    const short = await runtime(other, { type: 'shortRest' }); assert.equal(points(short).used, 7); assert.deepEqual(state(short).createdSlots[4], { total: 1, used: 1 });
    const returned = await runtime(other, { type: 'returnSpellSlot', pool: 'created', level: 5 }); assert.equal(state(returned).createdSlots[4].used, 0);
    await runtime(other, { type: 'spendSpellSlot', pool: 'created', level: 5 });
    const rested = await runtime(other, { type: 'longRest' }); assert.equal(points(rested).used, 0); assert.equal(state(rested).createdSlots.reduce((n, slot) => n + slot.total, 0), 0);
    const oldReturn = await req(`/characters/${other}/actions`, 'POST', { type: 'returnSpellSlot', pool: 'created', level: 5 }); assert.equal(oldReturn.status, 400);
  }

  const mixed = await create(12, { _classes: [{ class_id: 'sorcerer', level: 7 }, { class_id: 'paladin', level: 2 }, { class_id: 'warlock', level: 3 }],
    _features: [...Object.values(F), 'divine-smite'].map((feature_id) => ({ feature_id, name: feature_id })) });
  assert.equal(points(await read(mixed)).max, 7, 'multiclass total does not enlarge the pool');
  await action(mixed, make(3)); await turn(mixed);
  await action(mixed, convert('pact', 3), 400);
  const pact = (await action(mixed, convert('pact', 2))).record; assert.equal(points(pact).used, 3); assert.equal(pact.pact_slots_used, 1);
  await turn(mixed);
  const restoredPoints = (await action(mixed, convert('created', 3))).record; assert.equal(points(restoredPoints).used, 0); assert.equal(state(restoredPoints).createdSlots[2].used, 1);
  const restedMixed = await runtime(mixed, { type: 'shortRest' }); assert.equal(restedMixed.pact_slots_used, 0); assert.equal(state(restedMixed).createdSlots[2].used, 1);
  await action(mixed, make()); await turn(mixed);
  const snapshot = await read(mixed);
  await action(mixed, convert('regular', 4), 400); assert.equal((await read(mixed)).spell_slots_used_json, snapshot.spell_slots_used_json);
  const overflow = (await action(mixed, convert('regular', 4, true))).record;
  assert.equal(points(overflow).used, 0); assert.match(combat(overflow).classState.events[0].summary, /2 点舍弃/);
  await turn(mixed); await action(mixed, make(5));
  const smitePreset = { ...newPreset(), name: 'Temporary smite', sourceType: 'weapon', sourceId: 'rapier', parts: [], weaponOptions: { smite: { pool: 'created', level: 5 } } };
  const prepared = await update(mixed, { combat_state_json: JSON.stringify({ ...combat(await read(mixed)), presets: [smitePreset] }) });
  await action(mixed, { ability: 'weapon-roll', weaponId: 'rapier', presetId: smitePreset.id, kind: 'damage', hit: false, options: { smite: { pool: 'created', level: 5 } } }, 400);
  const smited = (await action(mixed, { ability: 'weapon-roll', weaponId: 'rapier', presetId: smitePreset.id, kind: 'damage', hit: true, options: { critical: true, smite: { pool: 'created', level: 5 } }, manual: [10, 40] })).record;
  assert.equal(state(smited).createdSlots[4].used, 1); assert.equal(smited.spell_slots_used_json, prepared.spell_slots_used_json); assert.equal(smited.pact_slots_used, prepared.pact_slots_used);
  assert.match(combat(smited).history[0].formula, /10d8/); assert.equal(combat(smited).history[0].total, 50);

  const keeper = await create(20); await action(keeper, make(5));
  const recovery = await runtime(keeper, { type: 'shortRest' }); assert.equal(points(recovery).used, 3); assert.deepEqual(state(recovery).createdSlots[4], { total: 1, used: 0 });
  assert.match(combat(recovery).classState.events[0].summary, /恢复 4 术法点/);
  const cap = await runtime(keeper, { type: 'shortRest' }); assert.equal(points(cap).used, 0); assert.match(combat(cap).classState.events[0].summary, /恢复 3 术法点/);
  await action(keeper, make(5));
  await update(keeper, { _features: Object.values(F).filter((feature) => feature !== F['sorcerous-restoration']).map((feature_id) => ({ feature_id, name: feature_id })) });
  const noFeature = await runtime(keeper, { type: 'shortRest' }); assert.equal(points(noFeature).used, 7);
  await update(keeper, { _features: [] });
  assert.equal(state(await read(keeper)).createdSlots[4].total, 2);
  await action(keeper, make(), 400);
  await action(keeper, { ability: 'cast-spell', spellId: 'thunderwave', pool: 'created', slotLevel: 5 });
  const erased = await runtime(keeper, { type: 'longRest' }); assert.equal(state(erased).createdSlots[4].total, 0);

  const divine = await create(18, { current_hp: 49, _classes: [{ class_id: 'sorcerer', level: 18, subclass_id: 'divine-soul' }] });
  const recoveryPool = 'rule:sorcerer:divine-soul--unearthly-recovery--lvl18';
  const recover = { ability: 'unearthly-recovery', bonusAvailable: true } as const;
  const healed = await action(divine, recover);
  assert.equal(healed.record.current_hp, 99); assert.equal(points(healed.record).used, 0);
  const replay = await req(`/characters/${divine}/actions`, 'POST', healed.command);
  assert.equal(replay.status, 200); assert.equal((await replay.json()).revision, healed.record.revision);
  const oldRecovery = await req(`/characters/${divine}/actions`, 'POST', { ...healed.command, requestId: crypto.randomUUID() });
  assert.equal(oldRecovery.status, 409);
  for (const portableId of [divine, ...await portable(divine)]) {
    assert.equal(JSON.parse((await read(portableId)).feature_resources_json)[recoveryPool].used, 1);
    await runtime(portableId, { type: 'shortRest' });
    await runtime(portableId, { type: 'takeDamage', amount: 60 }); await turn(portableId);
    await action(portableId, recover, 400);
    await runtime(portableId, { type: 'longRest' });
    await runtime(portableId, { type: 'takeDamage', amount: 51 }); await turn(portableId);
    const restored = await action(portableId, recover); assert.equal(restored.record.current_hp, 99);
  }
  const wrongOrigin = await create(18, { current_hp: 1, _classes: [{ class_id: 'sorcerer', level: 18, subclass_id: 'wild-magic' }] });
  await action(wrongOrigin, recover, 400);
  const angel = await create(14, { _classes: [{class_id:'sorcerer', level:14, subclass_id:'divine-soul'}],
    _features: [F['otherworldly-wings'], 'divine-soul--option--neutrality'].map(feature_id=>({feature_id,name:feature_id})) });
  const manifest = {ability:'otherworldly-wings', manifest:true, bonusAvailable:true} as const;
  const wings = await action(angel, manifest);
  assert.equal(state(wings.record).wings?.appearance,'dragonfly');
  const wingReplay = await req(`/characters/${angel}/actions`,'POST',wings.command); assert.equal(wingReplay.status,200);
  assert.equal((await wingReplay.json()).revision,wings.record.revision);
  await action(angel,{...manifest,manifest:false},400);
  for (const wingId of [angel,...await portable(angel)]) {
    const beforeRest = state(await read(wingId)).wings;
    await runtime(wingId,{type:'shortRest'}); assert.deepEqual(state(await read(wingId)).wings,beforeRest);
    await turn(wingId); await action(wingId,{...manifest,manifest:false}); assert.equal(state(await read(wingId)).wings,null);
    await turn(wingId); await action(wingId,manifest);
    await runtime(wingId,{type:'takeDamage',amount:100}); assert.equal(state(await read(wingId)).wings,null);
    await runtime(wingId,{type:'heal',amount:100}); assert.equal(state(await read(wingId)).wings,null);
  }
  await turn(angel); await action(angel,manifest);
  await update(angel,{_features:[]}); assert.equal(state(await read(angel)).wings,null);
  await action(angel,manifest,400);
  const divineMagic = 'divine-soul--divine-magic--lvl1';
  const divineCaster = await create(3,{_classes:[{class_id:'sorcerer',level:3,subclass_id:'divine-soul'}],
    _features:[{feature_id:divineMagic,name:'Divine Magic'}],_spells:[{spell_id:'inflict-wounds',is_prepared:0}]});
  const divineCast = await action(divineCaster,{ability:'cast-spell',spellId:'inflict-wounds',pool:'regular',slotLevel:1});
  assert.equal(combat(divineCast.record).classState.spellCasts.at(-1)?.castingClass,'sorcerer');
  await update(divineCaster,{_features:[]}); await turn(divineCaster);
  await action(divineCaster,{ability:'cast-spell',spellId:'inflict-wounds',pool:'regular',slotLevel:1},400);
  const gifted = await create(3,{_classes:[{class_id:'sorcerer',level:3,subclass_id:'divine-soul'}],
    _features:[divineMagic,'divine-soul--option--good'].map(feature_id=>({feature_id,name:feature_id})),
    _spells:[{spell_id:'aid',casting_origin:'feature',spellcasting_source:'sorcerer',grant_owner_type:'class_feature',grant_owner_id:'divine-soul--option--good',is_prepared:0}]});
  const giftCast = await action(gifted,{ability:'cast-spell',spellId:'aid',pool:'regular',slotLevel:2});
  assert.equal(combat(giftCast.record).classState.spellCasts.at(-1)?.castingClass,'sorcerer');
  await update(gifted,{_features:[{feature_id:divineMagic,name:'Divine Magic'}]}); await turn(gifted);
  await action(gifted,{ability:'cast-spell',spellId:'aid',pool:'regular',slotLevel:2},400);
  const expandedResponse = await req('/spells?class=sorcerer&subclass=divine-soul');
  assert.equal(expandedResponse.status,200); const expanded = await expandedResponse.json();
  assert.ok(expanded.some((spell:{id:string})=>spell.id==='sacred-flame'));
  assert.ok(expanded.some((spell:{id:string})=>spell.id==='inflict-wounds'));
  const low = await create(1); assert.equal(points(await read(low)), undefined); await action(low, make(), 400);
  const nineteen = await create(19); await action(nineteen, make(5)); assert.equal(points(await runtime(nineteen, { type: 'shortRest' })).used, 7);
  const unconscious = await create(); await runtime(unconscious, { type: 'takeDamage', amount: 100 }); await action(unconscious, make(), 400);
  const legacy = combat(await read(unconscious));
  const old = await req(`/characters/${unconscious}`, 'PUT', { combat_state_json: JSON.stringify({ ...legacy, classState: Object.fromEntries(Object.entries(legacy.classState).filter(([key]) => key !== 'sorcerer')) }) }, (await read(unconscious)).revision); assert.equal(old.status, 200, await old.clone().text());
  assert.equal(state(await read(unconscious)).createdSlots.length, 5, 'legacy combat records acquire empty pools');
  console.log('Sorcerer API: atomic conversions/created-slot payments, retry/stale requests, base/pact independence, copy/export/import, typed presets, rest restoration/expiry, Divine Soul recovery/replay/persistence and source/level gates passed');
} finally {
  for (const id of ids.reverse()) await req(`/characters/${id}`, 'DELETE');
}
