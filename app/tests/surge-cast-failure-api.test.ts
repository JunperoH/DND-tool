import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {surgeCastingFailure} from '../shared/surge-cast-failure.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use an isolated stack');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){
 const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()};
 const result=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(result, status);
 const after=await read(id);if(status!==200)assert.equal(after.combat_state_json,before.combat_state_json);
 return {after,command};
}
async function create(controlled=false,armor=false,rage=false,selected=false){
 const state=readCombatState(null),source=crypto.randomUUID();
 state.concentration='Existing concentration';state.classState.sorcerer.surge={records:[{id:source,castId:crypto.randomUUID(),at:new Date().toISOString(),name:'Recurring surge',nameEn:'Recurring surge',reason:'recurring',controlled,tidesId:null,d20:null,rolls:[],choice:null,applied:false,note:''}],
 ...(armor?{}:{mute:{sourceId:crypto.randomUUID(),seconds:60}}),nextSave:{sourceId:crypto.randomUUID(),seconds:60},nextDamage:{sourceId:crypto.randomUUID(),seconds:60},invisibility:{sourceId:crypto.randomUUID(),seconds:60}};
 if(rage)state.classState.effects.rage={roundsLeft:10,sustained:true};
 if(selected){state.classState.sorcerer.surge.records[0].rolls=[85];state.classState.sorcerer.surge.records[0].choice=0;}
 const response=await req('/characters','POST',{name:'Blocked surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:rage?4:3,max_hp:30,current_hp:21,spell_slots_used_json:'[0,0,0,0,0,0,0,0,0]',ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
 _classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},...(rage?[{class_id:'barbarian',level:1}]:[])],_features:[{feature_id:'wild-magic--wild-magic-surge--lvl1',name:'Surge'},...(rage?[{feature_id:'rage',name:'Rage'}]:[])],_inventory:armor?[{equipment_id:'chain-mail',quantity:1,is_equipped:1}]:[],combat_state_json:JSON.stringify(state)});
 await assertHttpStatus(response, 201);const id=(await response.json()).id;ids.push(id);return {id,source};
}
try{
 const pairs=[[7,'fireball'],[9,'magic-missile'],[13,'confusion'],[19,'grease'],[45,'levitate'],[63,'fog-cloud'],[77,'polymorph'],[85,'mirror-image'],[87,'fly']] as const;
 const mapping=await create(),mappingCharacter=await read(mapping.id),spellResults=new Set<number>(pairs.flatMap(([first])=>[first,first+1]));
 for(let roll=1;roll<=100;roll++)assert.equal(!!surgeCastingFailure(mappingCharacter,combat(mappingCharacter),roll),spellResults.has(roll),`table result ${roll}`);
 for(const [first,spellId] of pairs)for(const percentile of [first,first+1]){
  const {id,source}=await create(),before=await read(id),{after,command}=await act(id,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const state=combat(after),record=state.classState.sorcerer.surge!.records[0];
  assert(record.applied);assert.equal(record.castingFailure!.spellId,spellId);assert.equal(record.castingFailure!.reason,'verbal');
  assert.deepEqual(state.classState.spellCasts,combat(before).classState.spellCasts);assert.equal(state.concentration,'Existing concentration');
  assert.equal(after.feature_resources_json,before.feature_resources_json);assert.equal(after.spell_slots_used_json,before.spell_slots_used_json);
  assert.equal(state.classState.sorcerer.surge!.nextSave!.seconds,60);assert.equal(state.classState.sorcerer.surge!.nextDamage!.seconds,60);assert.equal(state.classState.sorcerer.surge!.invisibility!.seconds,60);
  assert.equal((await req(`/characters/${id}/actions`,'POST',command)).status,200,'replay remains idempotent');
  await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await act(id,{ability:'wild-surge-effect',id:source},400);
  const exported=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201);const copy=await imported.json();ids.push(copy.id);
  assert.deepEqual(combat(copy).classState.sorcerer.surge!.records[0].castingFailure,record.castingFailure);
 }
 const armor=await create(false,true);await act(armor.id,{ability:'wild-surge-roll',id:armor.source,rolls:[85]});assert.equal(combat(await read(armor.id)).classState.sorcerer.surge!.records[0].castingFailure!.reason,'armor');
 const raging=await create(false,false,true);await act(raging.id,{ability:'wild-surge-roll',id:raging.source,rolls:[9]});assert.equal(combat(await read(raging.id)).classState.sorcerer.surge!.records[0].castingFailure!.reason,'rage');
 const legacy=await create(false,false,false,true);await act(legacy.id,{ability:'wild-surge-effect',id:legacy.source});assert.equal(combat(await read(legacy.id)).classState.sorcerer.surge!.records[0].castingFailure!.reason,'verbal');await act(legacy.id,{ability:'wild-surge-effect',id:legacy.source},400);
 const controlled=await create(true);await act(controlled.id,{ability:'wild-surge-roll',id:controlled.source,rolls:[7,39]});assert.equal(combat(await read(controlled.id)).classState.sorcerer.surge!.records[0].applied,false);
 await act(controlled.id,{ability:'wild-surge-choose',id:controlled.source,index:1});await act(controlled.id,{ability:'wild-surge-effect',id:controlled.source,rolls:[2,3]});assert.equal((await read(controlled.id)).current_hp,26);
 const blockedChoice=await create(true);await act(blockedChoice.id,{ability:'wild-surge-roll',id:blockedChoice.source,rolls:[7,39]});await act(blockedChoice.id,{ability:'wild-surge-choose',id:blockedChoice.source,index:0});assert.equal(combat(await read(blockedChoice.id)).classState.sorcerer.surge!.records[0].castingFailure!.reason,'verbal');
 console.log('PASS surge casting failure API: all 18 spell results, immediate closure, Controlled Chaos choice, armor, no resources/effects, replay, expiry and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
