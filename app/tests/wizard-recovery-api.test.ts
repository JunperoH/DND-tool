import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}

const choice=(level=1,count=1,pool:'regular'|'created'='regular')=>({studiedSpellbook:true as const,slots:[{pool,level,count}]});
async function runtime(id:number,input:object,status=200){const before=await read(id),command={...input,requestId:crypto.randomUUID(),expectedRevision:before.revision};const response=await req(`/characters/${id}/actions`,'POST',command);assert.equal(response.status,status,(await response.clone().text()).slice(0,2000));if(status!==200){const after=await read(id);for(const field of ['revision','combat_state_json','current_hp','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[field],before[field],`rollback ${field}`);}return {record:await response.json(),command};}
async function put(id:number,patch:unknown){const before=await read(id),response=await req(`/characters/${id}`,'PUT',patch,before.revision);assert.equal(response.status,200);return read(id);}
async function create(classes=[{class_id:'wizard',level:3},{class_id:'warlock',level:2},{class_id:'bard',level:2},{class_id:'fighter',level:1}],features=['arcane-recovery','second-wind','song-of-rest-d6','bardic-inspiration-d6']){const response=await req('/characters','POST',{name:'Arcane Recovery API acceptance',race_id:'human',class_id:'wizard',level:classes.reduce((sum,cls)=>sum+cls.level,0),max_hp:60,current_hp:30,spell_slots_total_json:JSON.stringify(classes.some(cls=>cls.class_id==='bard')?[4,3,2]:[4,3]),spell_slots_used_json:'[0,0,0]',computed_snapshot_json:JSON.stringify({pactSlots:classes.some(cls=>cls.class_id==='warlock')?2:0,pactLevel:1}),hit_dice_pools_json:JSON.stringify(Object.fromEntries(classes.map(cls=>[cls.class_id,{die:cls.class_id==='wizard'||cls.class_id==='sorcerer'?6:cls.class_id==='fighter'?10:8,total:cls.level,used:0}]))),ability_scores_json:'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}',_classes:classes,_features:features.map(feature_id=>({feature_id,name:feature_id}))});assert.equal(response.status,201);const id=(await response.json()).id;ids.push(id);return id;}
const used=(r:{spell_slots_used_json:string})=>JSON.parse(r.spell_slots_used_json) as number[];
try{
 const id=await create();await runtime(id,{type:'spendSpellSlot',pool:'regular',level:1});await runtime(id,{type:'spendSpellSlot',pool:'regular',level:1});await runtime(id,{type:'spendSpellSlot',pool:'regular',level:2});await runtime(id,{type:'spendSpellSlot',pool:'pact'});await runtime(id,{type:'useFeatureResource',resourceId:'rule:fighter:second-wind'});
 await runtime(id,{type:'shortRest',arcaneRecovery:choice(1,3)},400);await runtime(id,{type:'shortRest',arcaneRecovery:choice(6)},400);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{type:'shortRest',arcaneRecovery:choice()})).status,400);
 await runtime(id,{type:'spendHitDie',classId:'wizard',roll:4});await runtime(id,{type:'shortRest',arcaneRecovery:choice(2),songOfRest:{roll:7}},400);
 const before=await read(id),done=await runtime(id,{type:'shortRest',arcaneRecovery:choice(2),songOfRest:{roll:3}});
 assert.equal(used(done.record)[1],0);assert.equal(used(done.record)[0],2);assert.equal(done.record.pact_slots_used,0);assert.equal(JSON.parse(done.record.feature_resources_json)['rule:fighter:second-wind'].used,0);assert.equal(done.record.current_hp,before.current_hp+3);assert.equal(combat(done.record).classState.wizard.arcaneUsedDay,1);assert.equal(combat(done.record).classState.wizard.recoveries[0].budget,2);
 assert.equal((await req(`/characters/${id}/actions`,'POST',done.command)).status,200);assert.equal((await read(id)).revision,done.record.revision);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{...done.command,requestId:crypto.randomUUID()})).status,409);
 await runtime(id,{type:'shortRest',arcaneRecovery:choice()},400);await runtime(id,{type:'longRest',recoverHitDice:{wizard:1}});await runtime(id,{type:'spendSpellSlot',pool:'regular',level:1});await runtime(id,{type:'shortRest',arcaneRecovery:choice()},400);
 const afterRest=await read(id);const day=await action(id,{ability:'wizard-new-day',expectedDay:1,newDayStarted:true});assert.equal(combat(day.record).classState.wizard.day,2);assert.equal(day.record.spell_slots_used_json,afterRest.spell_slots_used_json);assert.equal(day.record.current_hp,afterRest.current_hp);
 assert.equal((await req(`/characters/${id}/actions`,'POST',day.command)).status,200);await action(id,{ability:'wizard-new-day',expectedDay:1,newDayStarted:true},400);
 const saved=combat(await read(id)),forged=structuredClone(saved);forged.classState.wizard={day:999,arcaneUsedDay:null,recoveries:[]};const protectedRecord=await put(id,{combat_state_json:JSON.stringify(forged)});assert.deepEqual(combat(protectedRecord).classState.wizard,saved.classState.wizard);
 await runtime(id,{type:'shortRest',arcaneRecovery:choice()});await put(id,{_features:[]});await put(id,{_features:[{feature_id:'arcane-recovery',name:'Arcane Recovery'}]});await runtime(id,{type:'shortRest',arcaneRecovery:choice()},400);
 const exported=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201);const copy=(await imported.json()).id;ids.push(copy);assert.deepEqual(combat(await read(copy)).classState.wizard,combat(await read(id)).classState.wizard);
 await runtime(copy,{type:'shortRest',arcaneRecovery:choice()},400);await action(copy,{ability:'wizard-new-day',expectedDay:2,newDayStarted:true});await runtime(copy,{type:'spendSpellSlot',pool:'regular',level:1});await runtime(copy,{type:'shortRest',arcaneRecovery:choice()});assert.equal(combat(await read(id)).classState.wizard.day,2);
 const created=await create([{class_id:'wizard',level:1},{class_id:'sorcerer',level:3}],['arcane-recovery','font-of-magic','flexible-casting-creating-spell-slots']);await action(created,{ability:'create-spell-slot',level:1,bonusAvailable:true});await runtime(created,{type:'spendSpellSlot',pool:'created',level:1});const original=await read(created);const restored=await runtime(created,{type:'shortRest',arcaneRecovery:choice(1,1,'created')});assert.equal(combat(restored.record).classState.sorcerer.createdSlots[0].used,0);assert.equal(restored.record.spell_slots_used_json,original.spell_slots_used_json);assert.equal(restored.record.feature_resources_json,original.feature_resources_json);
 await action(created,{ability:'wizard-new-day',expectedDay:1,newDayStarted:true});await runtime(created,{type:'spendSpellSlot',pool:'regular',level:2});await runtime(created,{type:'shortRest',arcaneRecovery:choice(2)},400);
 const olderRecovery=combat(await read(created)).classState.wizard.recoveries[0];
 await put(created,{level:6,_classes:[{class_id:'wizard',level:3},{class_id:'sorcerer',level:3}],spell_slots_total_json:'[4,3,3]'});
 const upgraded=await runtime(created,{type:'shortRest',arcaneRecovery:choice(2)});assert.equal(combat(upgraded.record).classState.wizard.recoveries[0].budget,2);assert.deepEqual(combat(upgraded.record).classState.wizard.recoveries[1],olderRecovery);
 await put(created,{level:4,_classes:[{class_id:'wizard',level:1},{class_id:'sorcerer',level:3}],spell_slots_total_json:'[4,3]'});await runtime(created,{type:'spendSpellSlot',pool:'regular',level:1});await runtime(created,{type:'shortRest',arcaneRecovery:choice()},400);
 await action(created,{ability:'wizard-new-day',expectedDay:2,newDayStarted:true});await runtime(created,{type:'spendSpellSlot',pool:'regular',level:2});await runtime(created,{type:'shortRest',arcaneRecovery:choice(2)},400);await runtime(created,{type:'shortRest',arcaneRecovery:choice()});
 await runtime(created,{type:'longRest'});assert.equal(combat(await read(created)).classState.sorcerer.createdSlots.some(slot=>slot.total>0),false);
 const fullRing=combat(await read(id));fullRing.classState.requests=Array.from({length:64},()=>crypto.randomUUID());await put(id,{combat_state_json:JSON.stringify(fullRing)});
 const remembered=await runtime(id,{type:'shortRest'});await action(id,{ability:'wizard-new-day',expectedDay:combat(remembered.record).classState.wizard.day,newDayStarted:true});const afterOther=await read(id);assert.equal((await req(`/characters/${id}/actions`,'POST',remembered.command)).status,200);assert.equal((await read(id)).revision,afterOther.revision);assert.ok(combat(afterOther).classState.requests.includes(remembered.command.requestId));
 console.log('PASS Arcane Recovery API: combined short-rest/Song/Pact/resource transaction, failure rollback, idempotent replay/conflict, daily vs long-rest gate, protected day/history, source removal, portable use, actual multiclass and created-slot recovery');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
