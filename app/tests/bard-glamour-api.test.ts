import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { MANTLE_INSPIRATION, ENTHRALLING_PERFORMANCE, MANTLE_MAJESTY, UNBREAKABLE_MAJESTY } from '../shared/bard-glamour.js';
import { MAJESTY_FOCUS } from '../shared/glamour-state.js';
import { readCombatState } from '../shared/combat.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id);
  const command = { type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: before.revision };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp', 'temp_hp', 'spell_slots_used_json']) assert.equal(after[field], before[field]);
  }
  return { record: await response.json(), command };
}
async function create(classId: string, level: number, features: string[]) {
  const response = await req('/characters', 'POST', { name: 'Effect acceptance', race_id: 'human', class_id: classId, level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":18}',
    spell_slots_total_json: '[4,3,3]', spell_slots_used_json: '[0,0,0]',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['light', 'mage-armor', 'bless', 'healing-word', 'shield'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }] });
  assert.equal(response.status, 201, await response.clone().text());
  const character = await response.json(); ids.push(character.id); return character.id as number;
}

const bardState = (record: { combat_state_json: string }) => JSON.parse(record.combat_state_json).classState.bard;
const used = (record: { feature_resources_json: string }, key: string) => JSON.parse(record.feature_resources_json)[`rule:bard:${key}`].used;
const glamour = (record: { combat_state_json: string }) => bardState(record).glamour;
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id);
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) { const after = await read(id); for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp', 'temp_hp', 'spell_slots_used_json']) assert.equal(after[field], before[field]); }
  return response.json();
}

const features = ['bardic-inspiration-d10', MANTLE_INSPIRATION, ENTHRALLING_PERFORMANCE, MANTLE_MAJESTY, UNBREAKABLE_MAJESTY];
const command = (target = 'Guard'): ClassCombatSelection => ({ ability: 'mantle-of-majesty', target, word: 'halt', visibleWithin60: true, canCastVerbal: true, spellTimingConfirmed: true, understands: true, undead: false, directlyHarmful: false });
try {
  const id = await create('bard', 14, features);
  const name = (await read(id)).name;
  await runtime(id, { type: 'gainTempHp', amount: 20 });
  const grant = await action(id, { ability: 'mantle-of-inspiration', targets: [{name,self:true,accept:false},{name:'Ally'}], visibleWithin60:true });
  assert.equal(grant.record.temp_hp,20); assert.equal(used(grant.record,'bardic-inspiration'),1);
  await action(id,{ability:'glamour-move',grantId:grant.command.requestId,target:name,move:true,reactionAndMovementAvailable:true},400);
  const moved=await action(id,{ability:'glamour-move',grantId:grant.command.requestId,target:'Ally',move:true,reactionAndMovementAvailable:true});
  assert.equal(readCombatState(moved.record.combat_state_json).classState.reactionUsed,false);
  const selfGrant=await action(id,{ability:'mantle-of-inspiration',targets:[{name,self:true},{name:'Other'}],visibleWithin60:true});
  const copied=await (await req(`/characters/${id}/copy`,'POST')).json(); ids.push(copied.id); assert.deepEqual(glamour(copied),glamour(selfGrant.record));
  const exported=await (await req(`/characters/${id}/export`)).json();
  const imported=await (await req('/characters/import','POST',exported)).json(); ids.push(imported.id); assert.deepEqual(glamour(imported),glamour(selfGrant.record));
  const selfMove=await action(id,{ability:'glamour-move',grantId:selfGrant.command.requestId,target:name,move:true,reactionAndMovementAvailable:true});
  assert.equal(selfMove.record.temp_hp,11); assert.equal(readCombatState(selfMove.record.combat_state_json).classState.reactionUsed,true);
  const replayMove=await (await req(`/characters/${id}/actions`,'POST',selfMove.command)).json(); assert.equal(replayMove.revision,selfMove.record.revision);
  await runtime(id,{type:'heal',amount:1});
  await action(id,{ability:'glamour-move',grantId:selfGrant.command.requestId,target:'Other',move:true,reactionAndMovementAvailable:true},400);
  const perform=await action(id,{ability:'enthralling-performance',targets:[{name:'Guard'},{name:'Noble',save:'passed'}],watchedAndHeardMinute:true});
  await action(id,{ability:'enthralling-save',effectId:perform.command.requestId,target:'Guard',result:'failed'});
  const activation=await action(id,command());
  assert.equal(glamour(activation.record).commands[0].automatic,true); assert.equal(readCombatState(activation.record.combat_state_json).concentration,MAJESTY_FOCUS);
  assert.equal(used(activation.record,'mantle-of-majesty'),1); assert.deepEqual(JSON.parse(activation.record.spell_slots_used_json),[0,0,0]);
  await action(id,command(),400);
  await action(id,{ability:'cast-spell',spellId:'mage-armor',pool:'regular',slotLevel:1},400);
  await action(id,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1},400);
  await action(id,{ability:'cast-spell',spellId:'light'});
  await action(id,{ability:'next-turn'}); await action(id,{ability:'start-own-turn'});
  const continuation=await action(id,command()); assert.equal(glamour(continuation.record).majestySeconds,54); assert.equal(used(continuation.record,'mantle-of-majesty'),1);
  const state=readCombatState(continuation.record.combat_state_json); state.concentration='';
  const changed=await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(state)}); assert.equal(changed.status,200);
  assert.equal(glamour(await read(id)).majestySeconds,0,'saving cleared concentration removes Mantle');
  assert.equal(glamour(await read(id)).commands.length,1,'already cast Command survives concentration loss');
  const short=await runtime(id,{type:'shortRest'}); assert.equal(used(short,'enthralling-performance'),0); assert.equal(used(short,'mantle-of-majesty'),1); assert.equal(short.temp_hp,11);
  assert.equal(glamour(short).commands.length,0); assert.equal(glamour(short).enthralled.length,0);
  await action(id,command(),400);
  const long=await runtime(id,{type:'longRest'}); assert.equal(used(long,'mantle-of-majesty'),0); assert.equal(long.temp_hp,0);
  await action(id,{ability:'unbreakable-majesty'});
  const attacker=await action(id,{ability:'unbreakable-attack',target:'Ogre',firstAttackThisTurn:true});
  await action(id,{ability:'unbreakable-save',effectId:attacker.command.requestId,result:'passed'});
  await action(id,{ability:'unbreakable-attack',target:'ogre',firstAttackThisTurn:true},400);
  await action(id,{ability:'next-turn'}); await action(id,{ability:'start-own-turn'});
  const save=await action(id,{ability:'unbreakable-spell-save',target:'Ogre',againstMySpell:true,bonus:2,rolls:[4,18]});
  assert.equal(readCombatState(save.record.combat_state_json).history[0].total,6);
  const cmd=await action(id,command('Ogre')); assert.equal(glamour(cmd.record).commands[0].disadvantage,true);
  await action(id,{ability:'apply-self-effect',name:'Stunned',kind:'other',conditions:['stunned']});
  const stopped=await read(id); assert.equal(glamour(stopped).unbreakableSeconds,0); assert.equal(glamour(stopped).majestySeconds,0); assert.equal(readCombatState(stopped.combat_state_json).concentration,'');
  await action(id,{ability:'majesty-command-save',effectId:cmd.command.requestId,result:'failed'});
  const low=await create('bard',5,[MANTLE_MAJESTY]); await action(low,command(),400);
  const many=await create('bard',14,[ENTHRALLING_PERFORMANCE]); await req(`/characters/${many}`,'PUT',{custom_ability_scores_json:'{"cha":30}'});
  const audience=Array.from({length:10},(_,i)=>({name:`${i}${'A'.repeat(99)}`,save:'failed' as const}));
  const large=await action(many,{ability:'enthralling-performance',targets:audience,watchedAndHeardMinute:true});
  assert.equal(glamour(await read(many)).enthralled.length,10); assert.ok(readCombatState(large.record.combat_state_json).classState.events[0].summaryEn.length<=500);
  console.log('Glamour API: temporary HP and reactions, atomic costs/replay, copied effects, free Command/spell gates, concentration cleanup, rest recovery, target penalties and long target lists passed');
} finally { for(const id of ids) await req(`/characters/${id}`,'DELETE'); }
