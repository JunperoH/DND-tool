import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Restore Balance acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['font-of-magic','clockwork-soul--trance-of-order--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const trance=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.trance!;
const start={ability:'trance-of-order'};
try{
 const id=await create(14,{_features:['font-of-magic','clockwork-soul--trance-of-order--lvl14','tcoe2020--sorcerer-magical-guidance'].map(feature_id=>({feature_id,name:feature_id}))});await act(id,start);
 const roll={ability:'roll-initiative',newCombat:true,surprised:false,otherMode:'disadvantage',rolls:[1,9]};
 const first=await act(id,roll);let r=first.after,enc=combat(r).initiative!.encounters[0];assert.deepEqual(enc.result.dice,[1,9]);assert.equal(enc.result.total,12);assert.equal(enc.result.d20Minimum,10);assert.equal(combat(r).classState.abilityChecks.find(c=>c.id===enc.checkId)!.floor,10);assert.equal(combat(r).history[0].total,12);assert.match(combat(r).history[0].formula,/max\(10/);assert.equal(trance(r).remaining,60);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).revision,r.revision);await act(id,roll,400);
 await act(id,{ability:'ability-check-outcome',checkId:enc.checkId,resultId:enc.checkId,outcome:'failed',adjudicated:true});await act(id,{ability:'magical-guidance',checkId:enc.checkId,resultId:enc.checkId,dieIndex:0,roll:20,stillResolving:true},400);
 await act(id,{ability:'trance-time',seconds:60,elapsedInGame:true});r=(await act(id,{ability:'close-ability-check',checkId:enc.checkId,resolvedOrCancelled:true})).after;assert.equal(combat(r).initiative!.encounters[0].result.d20Minimum,10);assert.equal(combat(r).initiative!.encounters[0].result.total,12);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(combat(copy).initiative!.encounters[0].result,enc.result);
 await act(id,{ability:'close-initiative-encounter',encounterId:enc.id,combatEnded:true});r=(await act(id,{...roll,otherMode:'normal',rolls:[1]})).after;enc=combat(r).initiative!.encounters[0];assert.equal(enc.result.total,3);assert.equal(enc.result.d20Minimum,undefined);
 const high=await create(14);await act(high,start);r=(await act(high,{...roll,otherMode:'advantage',rolls:[2,19],extraBonus:-1,extraReason:'Penalty'})).after;assert.equal(combat(r).initiative!.encounters[0].result.total,20);
 const opt=await create(14);await act(opt,{...start,applyMinimum:false});r=(await act(opt,roll)).after;assert.equal(combat(r).initiative!.encounters[0].result.total,3);
 const surprised=await create(14);await act(surprised,start);r=(await act(surprised,{...roll,surprised:true})).after;assert.equal(combat(r).initiative!.encounters[0].result.total,12);assert.equal(combat(r).initiative!.encounters[0].surprise,'active');assert.equal(combat(r).classState.reactionUsed,true);
 const low=await create(13);r=(await act(low,roll)).after;assert.equal(combat(r).initiative!.encounters[0].result.total,3);
 console.log('PASS Trance initiative: real floor after mode selection, original dice and modifiers, high die retained, opt-out, expiry, surprise unchanged, reroll ineligibility, replay, pruning and copy persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
