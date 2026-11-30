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
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Telepathic Speech acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'aberrant-mind',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}],_features:['font-of-magic','aberrant-mind--warping-implosion--lvl18'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const use={ability:'warping-implosion',from:'Bridge',to:'Balcony',feet:120,visibleUnoccupied:true,allCreaturesWithin30:true,targets:['Guard','Mage','Ooze'],rolls:[3,5,7]};
const state=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.implosion!;
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 // Seed a persisted grant to verify source handling independently of origin eligibility.
 const granted=readCombatState(null),grantId=crypto.randomUUID();
 granted.classState.ownTurn=false;granted.classState.attacks.normalUsed=true;granted.classState.attacks.surgeAvailable=true;
 granted.classState.sorcerer.surge={records:[],actions:[{sourceId:grantId,turn:granted.classState.turn,expired:false,used:null}]};
 const extraAction=await create(18,{combat_state_json:JSON.stringify(granted)});
 await act(extraAction,{...use,wildActionId:crypto.randomUUID()},400);
 await act(extraAction,use,400);
 const grantedUse=await act(extraAction,{...use,wildActionId:grantId}),gc=combat(grantedUse.after);
 assert.equal(gc.classState.ownTurn,false);
 assert.equal(gc.classState.attacks.normalUsed,true);
 assert.equal(gc.classState.attacks.surgeAvailable,true);
 assert.deepEqual(gc.classState.sorcerer.surge!.actions![0].used,{id:grantedUse.command.requestId,kind:'other'});
 assert.equal(JSON.parse(grantedUse.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,0);
 assert.equal((await req(`/characters/${extraAction}/actions`,'POST',grantedUse.command)).status,200);
 await act(extraAction,{...use,wildActionId:grantId},400);
 const id=await create(18);await act(id,{...use,feet:121},400);await act(id,{...use,targets:['Guard','guard']},400);await act(id,{...use,spendPoints:true},400);const first=await act(id,use),record=state(first.after).records[0];assert.equal(record.base,15);assert.equal(record.dc,18);assert.equal(record.points,0);assert.ok(combat(first.after).classState.attacks.normalUsed);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,use,400);
 const save={ability:'implosion-save',id:record.id,index:0,rolls:[1],pullTo:'Near bridge',closestUnoccupied:true};await act(id,{...save,pullTo:''},400);await act(id,save);await act(id,save,400);await act(id,{...save,index:1,rolls:[20],resistant:true});await act(id,{...save,index:2,rolls:undefined,automaticFailure:'stunned',immune:true});const r=await read(id);assert.equal(state(r).records[0].targets[0].save?.damage,15);assert.equal(state(r).records[0].targets[1].save?.damage,3);assert.equal(state(r).records[0].targets[1].save?.pullTo,'');assert.equal(state(r).records[0].targets[2].save?.damage,0);assert.equal(state(r).records[0].targets[2].save?.pullTo,'Near bridge');await act(id,{ability:'implosion-applied',id:record.id,index:0,appliedToTarget:true});
 await turn(id);await act(id,use,400);const paid=await act(id,{...use,spendPoints:true});assert.equal(state(paid.after).records[0].points,5);assert.equal(JSON.parse(paid.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,5);
 await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(state(await read(id)).used,true);await req(`/characters/${id}/actions`,'POST',{type:'longRest'});assert.equal(state(await read(id)).used,false);await act(id,use);
 const current=await read(id),copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(state(copy),state(current));const doc=await (await req(`/characters/${id}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(state(imp),state(current));
 const edited=combat(current);edited.classState.sorcerer.implosion!.used=false;await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.equal(state(await read(id)).used,true);
 await req(`/characters/${id}/actions`,'POST',{type:'takeDamage',amount:100});await act(id,{...save,id:state(current).records[0].id,index:0});
 const poor=await create(18);await act(poor,{...use,targets:[]});await turn(poor);await req(`/characters/${poor}/actions`,'POST',{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:18});await act(poor,{...use,spendPoints:true},400);assert.equal(state(await read(poor)).records.length,1);
 const low=await create(17);await act(low,use,400);const fake=await create(18,{_features:[{feature_id:'aberrant-mind--warping-implosion--lvl18',name:'Fake',is_custom:1}]});await act(fake,use,400);
 console.log('PASS Warping Implosion: teleport/range/action, free/paid use, saves/half/resistance/immunity/pull, record locking, downed followups, rest and copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
