import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Tides acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const death=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.deathSave!;
async function dying(){const id=await create(5);await act(id,{ability:'receive-damage',amount:100});return id;}
try{
 const id=await dying();await act(id,{ability:'roll-favored-death-save',useTides:true,roll:1},400);assert.equal(combat(await read(id)).classState.sorcerer.tides?.used??false,false);
 const first=await act(id,{ability:'roll-favored-death-save',useTides:true,rolls:[1,20]});let r=first.after;assert.equal(r.current_hp,1);assert.equal(r.life_status,'alive');assert.equal(death(r).roll,20);assert.deepEqual(death(r).dice,[1,20]);assert.equal(death(r).mode,'advantage');assert.equal(death(r).tidesOfChaos,true);assert.equal(combat(r).classState.sorcerer.tides!.used,true);assert.equal(combat(r).history[0].mode,'advantage');assert.match(combat(r).history[0].formula,/2d20kh1/);assert.equal(JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used,0);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).revision,r.revision);
 await act(id,{ability:'receive-damage',amount:1});await act(id,{ability:'roll-favored-death-save',useTides:true,rolls:[1,20]},400);
 const cancel=await dying();r=(await act(cancel,{ability:'roll-favored-death-save',useTides:true,otherMode:'disadvantage',rolls:[1]})).after;assert.equal(r.death_save_failures,2);assert.equal(death(r).mode,'normal');assert.equal(combat(r).classState.sorcerer.tides!.used,true);
 const decline=await create(5);await act(decline,{ability:'tides-of-chaos',kind:'save'});await act(decline,{ability:'receive-damage',amount:100});r=(await act(decline,{ability:'roll-favored-death-save',useTides:false,roll:12})).after;assert.equal(r.death_save_successes,1);assert.equal(combat(r).classState.sorcerer.tides!.used,false);assert.equal(combat(r).classState.sorcerer.tides!.armed,'save');r=(await act(decline,{ability:'roll-favored-death-save',rolls:[1,12]})).after;assert.equal(r.death_save_successes,2);assert.equal(r.death_save_failures,0);assert.equal(combat(r).classState.sorcerer.tides!.used,true);
 const low=await dying();r=(await act(low,{ability:'roll-favored-death-save',useTides:false,otherMode:'disadvantage',rolls:[1,20]})).after;assert.equal(r.death_save_failures,2);assert.equal(death(r).roll,1);assert.match(combat(r).history[0].formula,/2d20kl1/);
 const copy=await (await req(`/characters/${decline}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(death(copy),death(await read(decline)));
 const fake=await create(5,{subclass_id:'draconic-bloodline',_classes:[{class_id:'sorcerer',subclass_id:'draconic-bloodline',level:5}]});await act(fake,{ability:'receive-damage',amount:100});await act(fake,{ability:'roll-favored-death-save',useTides:true,rolls:[1,20]},400);
 console.log('PASS Tides death: dying selection, advantage natural 1/20, cancellation, decline/prearmed default, one-time/replay, invalid rollback, no SP, frozen dice/history/copy and source gate');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
