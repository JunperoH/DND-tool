import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const state=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json).classState.sorcerer.deathSave!;
async function runtime(id:number,body:unknown,status=200){const r=await req(`/characters/${id}/actions`,'POST',body);await assertHttpStatus(r, status);return read(id);}
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()};const after=await runtime(id,command,status);if(status!==200){for(const k of ['revision','combat_state_json','current_hp','death_save_successes','death_save_failures','feature_resources_json'])assert.equal(after[k],before[k],k);}return {after,command};}
async function create(){const r=await req('/characters','POST',{name:'Favored death acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'divine-soul',level:1,max_hp:10,current_hp:0,_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:1}],_features:[{feature_id:'divine-soul--favored-by-the-gods--lvl1',name:'Favored'}]});assert.equal(r.status,201);const id=(await r.json()).id;ids.push(id);return id;}
try{
 const id=await create();await runtime(id,{type:'recordDeathSave',outcome:'failure'});await runtime(id,{type:'recordDeathSave',outcome:'failure'});
 const pending=await act(id,{ability:'roll-favored-death-save',roll:5});assert.equal(pending.after.death_save_failures,2);assert.equal(pending.after.life_status,'dying');assert.equal(state(pending.after).status,'pending');
 await act(id,{ability:'roll-favored-death-save',roll:20},400);await runtime(id,{type:'shortRest'},400);await runtime(id,{type:'recordDeathSave',outcome:'success'},400);
 const rescued=await act(id,{ability:'resolve-favored-death-save',saveId:state(pending.after).id,useFavored:true,stillResolving:true,rolls:[3,3]});assert.equal(rescued.after.death_save_failures,2);assert.equal(rescued.after.death_save_successes,1);assert.equal(rescued.after.life_status,'dying');assert.equal(state(rescued.after).total,11);
 const replay=await runtime(id,rescued.command);assert.equal(replay.revision,rescued.after.revision);
 await act(id,{ability:'resolve-favored-death-save',saveId:state(pending.after).id,useFavored:true,stillResolving:true,rolls:[4,4]},400);
 const failed=await act(id,{ability:'roll-favored-death-save',roll:2});await act(id,{ability:'resolve-favored-death-save',saveId:state(failed.after).id,useFavored:true,stillResolving:true,rolls:[4,4]},400);
 const died=await act(id,{ability:'resolve-favored-death-save',saveId:state(failed.after).id,useFavored:false,stillResolving:true});assert.equal(died.after.life_status,'dead');assert.equal(died.after.death_save_failures,3);
 const natural=await create();const one=await act(natural,{ability:'roll-favored-death-save',roll:1});const twoFails=await act(natural,{ability:'resolve-favored-death-save',saveId:state(one.after).id,useFavored:true,stillResolving:true,rolls:[4,4]});assert.equal(twoFails.after.death_save_failures,2);
 const twenty=await act(natural,{ability:'roll-favored-death-save',roll:20});assert.equal(twenty.after.current_hp,1);assert.equal(twenty.after.death_save_failures,0);assert.equal(twenty.after.life_status,'alive');
 const healedId=await create();const old=await act(healedId,{ability:'roll-favored-death-save',roll:4});const healed=await runtime(healedId,{type:'heal',amount:1});assert.equal(state(healed).status,'cancelled');await act(healedId,{ability:'resolve-favored-death-save',saveId:state(old.after).id,useFavored:true,stillResolving:true,rolls:[4,4]},400);
 const stableId=await create();await runtime(stableId,{type:'recordDeathSave',outcome:'success'});await runtime(stableId,{type:'recordDeathSave',outcome:'success'});const stable=await act(stableId,{ability:'roll-favored-death-save',roll:10});assert.equal(stable.after.life_status,'stable');assert.equal(stable.after.death_save_successes,0);
 console.log('PASS Favored death saves: provisional third failure rescued, exact counters, exhaust/decline/death, raw1/raw20, stability, pending guards, replay and heal cancellation');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
