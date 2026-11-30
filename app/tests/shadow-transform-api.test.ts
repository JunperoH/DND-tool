import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Shadow transform acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'shadow-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level}],_features:['font-of-magic','shadow-magic--shadow-walk--lvl14','shadow-magic--umbral-form--lvl18'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const form=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.umbral!;
const sp=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
const walk={ability:'shadow-walk',from:'Pillar shadow',to:'Dark alcove',feet:120,originLight:'dim',destinationLight:'darkness',destinationVisibleUnoccupied:true};
const manifest={ability:'umbral-form',manifest:true};
const move={ability:'umbral-move',feet:5,route:'Through stone wall',movementAvailable:true,endsInsideObject:true};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create(14);for(const bad of [{feet:121},{originLight:'bright'},{destinationLight:'bright'},{destinationVisibleUnoccupied:false}])await act(id,{...walk,...bad},400);
 const tele=await act(id,walk);assert.equal(combat(tele.after).classState.sorcerer.shadowWalk!.feet,120);assert.ok(combat(tele.after).classState.attacks.bonusUsed);await act(id,walk,400);assert.equal((await req(`/characters/${id}/actions`,'POST',tele.command)).status,200);
 await act(id,{ability:'next-turn'});await act(id,walk,400);await act(id,{ability:'start-own-turn'});await act(id,{...walk,feet:0});
 for(const bad of [await create(13),await create(18,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:18}]}),await create(18,{_features:[{feature_id:'shadow-magic--shadow-walk--lvl14',name:'Fake',is_custom:1}]})])await act(bad,walk,400);
 await act(await create(17),manifest,400);
 const u=await create(),first=await act(u,manifest);assert.equal(form(first.after).remaining,60);assert.equal(sp(first.after),6);await act(u,manifest,400);assert.equal((await req(`/characters/${u}/actions`,'POST',first.command)).status,200);assert.equal(sp(await read(u)),6);
 for(const type of ['acid','cold','fire','lightning','thunder','poison','necrotic','psychic','bludgeoning','piercing','slashing','force','radiant']){
  const before=await read(u),damage=await act(u,{ability:'receive-damage',amount:3,damageType:type});assert.equal(before.current_hp-damage.after.current_hp,['force','radiant'].includes(type)?3:1,type);
 }
 await act(u,{...move,movementAvailable:false},400);await act(u,move);assert.equal(form(await read(u)).move!.cost,10);
 const hp=(await read(u)).current_hp;await act(u,{ability:'next-turn'});assert.equal((await read(u)).current_hp,hp-5);await act(u,{ability:'next-turn'});assert.equal((await read(u)).current_hp,hp-5);
 await act(u,{ability:'start-own-turn'});await act(u,manifest);assert.equal(sp(await read(u)),12);assert.equal(form(await read(u)).remaining,60);assert.ok(form(await read(u)).insideObject);
 await act(u,{ability:'apply-self-effect',name:'Prone',kind:'other',conditions:['prone']});await act(u,move);assert.equal(form(await read(u)).move!.cost,15);
 await act(u,{ability:'apply-self-effect',name:'Grappled',kind:'other',conditions:['grappled']});await act(u,move,400);
 const copy=await (await req(`/characters/${u}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(form(copy),form(await read(u)));
 const doc=await (await req(`/characters/${u}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(form(imported),form(await read(u)));
 const edited=combat(await read(u));edited.classState.sorcerer.umbral!.remaining=1;await req(`/characters/${u}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.equal(form(await read(u)).remaining,60);
 await act(u,{ability:'umbral-time',seconds:59,elapsedInGame:true});assert.equal(form(await read(u)).remaining,1);await act(u,{ability:'umbral-time',seconds:1,elapsedInGame:true});assert.equal(form(await read(u)).ended,'expired');assert.ok(form(await read(u)).insideObject);await act(u,move,400);
 await act(u,{ability:'umbral-position',insideObject:false,positionConfirmed:true});assert.equal(form(await read(u)).insideObject,false);
 const d=await create();await act(d,manifest);await turn(d);await act(d,{ability:'umbral-form',manifest:false});assert.equal(form(await read(d)).ended,'dismissed');assert.equal(sp(await read(d)),6);
 const stun=await create();await act(stun,manifest);await act(stun,{ability:'apply-self-effect',name:'Stunned',kind:'other',conditions:['stunned']});assert.equal(form(await read(stun)).ended,'incapacitated');
 const rest=await create();await act(rest,manifest);assert.equal((await req(`/characters/${rest}/actions`,'POST',{type:'shortRest'})).status,200);assert.equal(form(await read(rest)).ended,'expired');
 const down=await create();await act(down,manifest);await act(down,{ability:'receive-damage',amount:100,damageType:'force'});assert.equal(form(await read(down)).ended,'incapacitated');
 // Known resistance does not stack; immunity wins.
 const stacked=await create();await act(stacked,manifest);let health=(await read(stacked)).current_hp;await act(stacked,{ability:'receive-damage',amount:11,damageType:'fire',resistant:true});assert.equal((await read(stacked)).current_hp,health-5);
 health=(await read(stacked)).current_hp;await act(stacked,{ability:'receive-damage',amount:11,damageType:'fire',immune:true});assert.equal((await read(stacked)).current_hp,health);
 const noPoints=await create();for(let i=0;i<3;i++){await act(noPoints,manifest);await turn(noPoints);}await act(noPoints,manifest,400);
 const lost=await create();await act(lost,manifest);assert.equal((await req(`/characters/${lost}`,'PUT',{_features:[{feature_id:'font-of-magic',name:'Font'}]})).status,200);assert.equal(form(await read(lost)).ended,'source-lost');
 const focus=await create(18,{temp_hp:3,_spells:[{spell_id:'darkness',spellcasting_source:'sorcerer'}]});await act(focus,{ability:'cast-spell',spellId:'darkness',pool:'regular',slotLevel:2});await act(focus,manifest);assert.equal(combat(await read(focus)).concentration,'darkness');await act(focus,move);const end=await act(focus,{ability:'next-turn'});assert.equal(end.after.temp_hp,0);assert.equal(end.after.current_hp,98);assert.equal(combat(end.after).concentration,'darkness');assert.equal(combat(end.after).classState.concentrationChecks.length,1);
 const outside=await create();await act(outside,manifest);await act(outside,move);await act(outside,{ability:'umbral-position',insideObject:false,positionConfirmed:true});await act(outside,{ability:'next-turn'});assert.equal((await read(outside)).current_hp,100);
 console.log('PASS Shadow Walk and Umbral Form: gates, teleport bounds, action/SP/replay, all damage types, movement, end-turn damage, recast, expiry, dismissal, incapacity, rest, copy/import/edit protection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
