import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {speechMiles} from '../shared/telepathic-speech.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Telepathic Speech acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'aberrant-mind',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}],_features:['font-of-magic','aberrant-mind--telepathic-speech--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const speech=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.speech!;
const connect={ability:'telepathic-speech',target:'Scout',feet:30,visibleCreature:true};
const check={ability:'telepathic-speech-check',distanceMiles:5,distanceConfirmed:true,mutualLanguage:true,language:'Common'};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const tabletop=await create(3), basic={ability:'telepathic-speech',atTable:true};
 const local=await act(tabletop,basic);
 assert.equal(speech(local.after).target,null);assert.equal(speech(local.after).distanceMiles,null);
 assert.equal(speech(local.after).remaining,180);assert.ok(combat(local.after).classState.attacks.bonusUsed);
 await act(tabletop,basic,400);
 const tabletopCopy=await (await req(`/characters/${tabletop}/copy`,'POST')).json();ids.push(tabletopCopy.id);assert.deepEqual(speech(tabletopCopy),speech(local.after));
 const id=await create(3);await act(id,{...connect,feet:31},400);await act(id,{...connect,visibleCreature:false},400);const first=await act(id,connect);assert.equal(speech(first.after).remaining,180);assert.ok(combat(first.after).classState.attacks.bonusUsed);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,connect,400);
 await act(id,{...check,language:''},400);await act(id,check);assert.equal(speech(await read(id)).distanceMiles,5);assert.equal(speech(await read(id)).ended,null);await act(id,{...check,distanceMiles:1});assert.equal(speech(await read(id)).remaining,180);
 await act(id,{ability:'telepathic-speech-time',seconds:179,elapsedInGame:true});assert.equal(speech(await read(id)).remaining,1);await act(id,{ability:'telepathic-speech-time',seconds:1,elapsedInGame:true});assert.equal(speech(await read(id)).ended,'expired');await act(id,check,400);
 const replace=await create(3);await act(replace,connect);await turn(replace);await act(replace,{...connect,target:'Guard'});assert.equal(speech(await read(replace)).target,'Guard');assert.equal(speech(await read(replace)).remaining,180);
 const copy=await (await req(`/characters/${replace}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(speech(copy),speech(await read(replace)));const doc=await (await req(`/characters/${replace}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(speech(imp),speech(await read(replace)));
 const edited=combat(await read(replace));edited.classState.sorcerer.speech!.remaining=1;await req(`/characters/${replace}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.equal(speech(await read(replace)).remaining,180);
 await act(replace,{ability:'apply-self-effect',name:'Stunned',kind:'other',conditions:['stunned']});assert.equal(speech(await read(replace)).ended,'incapacitated');
 const rest=await create(1);await act(rest,connect);await req(`/characters/${rest}/actions`,'POST',{type:'shortRest'});assert.equal(speech(await read(rest)).ended,'expired');
 for(const bad of [await create(1,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:1}]}),await create(1,{_features:[{feature_id:'aberrant-mind--telepathic-speech--lvl1',name:'Fake',is_custom:1}]})])await act(bad,connect,400);
 const down=await create(1);await act(down,connect);await req(`/characters/${down}/actions`,'POST',{type:'takeDamage',amount:100});assert.equal(speech(await read(down)).ended,'incapacitated');
 const lowCha=await create(1,{ability_scores_json:'{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":8}'});assert.equal(speechMiles(await read(lowCha)),1);
 const lost=await create(3);await act(lost,connect);await req(`/characters/${lost}`,'PUT',{_features:[]});assert.equal(speech(await read(lost)).ended,'source-lost');
 console.log('PASS Telepathic Speech: source/range/bonus gates, duration, language/distance record, replacement, expiry/rest/incapacity, replay, edit protection and copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
