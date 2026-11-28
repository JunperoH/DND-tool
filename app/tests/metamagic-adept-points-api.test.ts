import { trackedCreationBody } from './tracked-api-fixture.js';
import {spendMetamagicPoints,ADEPT_POINTS,CLASS_POINTS} from '../shared/metamagic-points.js';
import type {CharacterRuntimeState} from '../shared/character-runtime.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { SORCERER_FEATURES as F, SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import { castMetamagicProfiles as M } from '../shared/spell-metamagic.js';
import type { CastMetamagic } from '../shared/spell-cast-state.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
const options: CastMetamagic[] = ['transmuted'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...options.map((option) => M[option].feature)];
const picks = options.map((option, i) => { const level = i < 2 ? 3 : i === 2 ? 10 : 17; return { choice_id: `choice--core--metamagic--${level}`, option_type: 'class_feature', option_id: M[option].feature, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`, class_id: 'sorcerer', level }; });
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): Extract<ClassCombatSelection, { ability: 'cast-spell' }> => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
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


const adept='rule:feat:metamagic-adept';
const grant=[{class_id:'sorcerer',level:4,choice_type:'feat',feat_id:'metamagic-adept'}];
const pools=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json);
try{
 const current:CharacterRuntimeState={maxHp:10,currentHp:10,tempHp:0,deathSaveSuccesses:0,deathSaveFailures:0,hitDiceTotal:5,hitDiceUsed:0,spellSlotsTotal:[],spellSlotsUsed:[],pactSlotsTotal:0,pactSlotsUsed:0,featureResources:{[ADEPT_POINTS]:{max:2,used:0,reset:'long'},[CLASS_POINTS]:{max:5,used:4,reset:'long'}}};
 const snapshot=JSON.stringify(current);const combined=spendMetamagicPoints(current,3);assert.equal(combined.featureResources[ADEPT_POINTS].used,2);assert.equal(combined.featureResources[CLASS_POINTS].used,5);assert.equal(JSON.stringify(current),snapshot);assert.throws(()=>spendMetamagicPoints(current,4));assert.equal(JSON.stringify(current),snapshot);

 const id=await create(5,{_level_choices:grant});let r=await read(id);assert.equal(pools(r)[adept].max,2);assert.equal(points(r).max,5);
 const spell={...cast('fire-bolt','transmuted'),damageConversion:{from:'fire' as const,to:'cold' as const}};
 const first=await action(id,spell);r=first.record;assert.equal(pools(r)[adept].used,1);assert.equal(points(r).used,0);await req(`/characters/${id}/actions`,'POST',first.command);assert.equal((await read(id)).revision,r.revision);
 await turn(id);await action(id,{...spell,damageConversion:{from:'fire',to:'fire'}},400);assert.equal(pools(await read(id))[adept].used,1);
 r=await runtime(id,{type:'shortRest'});assert.equal(pools(r)[adept].used,1);
 await turn(id);r=(await action(id,spell)).record;assert.equal(pools(r)[adept].used,2);assert.equal(points(r).used,0);await turn(id);r=(await action(id,spell)).record;assert.equal(points(r).used,1);
 await portable(id);await update(id,{_level_choices:[]});assert.equal(pools(await read(id))[adept].max,0);await update(id,{_level_choices:grant});assert.equal(pools(await read(id))[adept].used,2);
 r=await runtime(id,{type:'longRest'});assert.equal(pools(r)[adept].used,0);assert.equal(points(r).used,0);
 await runtime(id,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:5});await turn(id);await action(id,{ability:'create-spell-slot',level:1,bonusAvailable:true},400);assert.equal(pools(await read(id))[adept].used,0);r=(await action(id,spell)).record;assert.equal(pools(r)[adept].used,1);assert.equal(points(r).used,5);
 const invalid=await create(3,{_level_choices:grant});assert.equal(pools(await read(invalid))[adept],undefined);
 const wrong=await create(5,{_level_choices:[{...grant[0],level:3}]});assert.equal(pools(await read(wrong))[adept],undefined);
 console.log('PASS Adept point pool: ASI level qualification, separate cap, restricted-first casts, no flexible conversion, invalid rollback, replay, rest, inactive retention, copy/export/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
