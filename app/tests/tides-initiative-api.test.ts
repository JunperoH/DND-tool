import { assertHttpStatus } from './http-test-response.js';
import {initiativePlan} from '../shared/initiative.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Tides acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const tides=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.tides!;
const input={ability:'roll-initiative' as const,newCombat:true as const,surprised:false};
const arm={ability:'tides-of-chaos',kind:'check'};
async function close(id:number){await act(id,{ability:'close-initiative-encounter',encounterId:combat(await read(id)).initiative!.active,combatEnded:true});}
try{
 const id=await create(5);await act(id,arm);let r=await read(id);const saved=combat(r);for(let i=0;i<3;i++)assert.equal(initiativePlan(r,saved,input).mode,'advantage');assert.equal(saved.classState.sorcerer.tides!.used,false);assert.deepEqual(combat(await read(id)),saved);
 await act(id,{...input,rolls:[3]},400);await act(id,{...input,rolls:[3,17],extraBonus:1},400);assert.equal(tides(await read(id)).used,false);
 const first=await act(id,{...input,rolls:[3,17]});r=first.after;const enc=combat(r).initiative!.encounters[0];assert.equal(enc.result.mode,'advantage');assert.equal(enc.result.total,19);assert.deepEqual(enc.result.dice,[3,17]);assert.equal(enc.tidesOfChaos,true);assert.equal(tides(r).last!.id,enc.checkId);assert.equal(tides(r).used,true);assert.equal(tides(r).armed,null);assert.equal(JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used,0);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).revision,r.revision);await act(id,arm,400);await close(id);
 r=(await act(id,{...input,rolls:[3]})).after;assert.equal(combat(r).initiative!.encounters[0].result.mode,'normal');assert.equal(combat(r).initiative!.encounters[0].tidesOfChaos,undefined);await close(id);
 await req(`/characters/${id}/actions`,'POST',{type:'longRest'});await act(id,{ability:'tides-of-chaos',kind:'save'});r=(await act(id,{...input,rolls:[3]})).after;assert.equal(tides(r).armed,'save');assert.equal(tides(r).used,false);await close(id);
 await act(id,arm);await act(id,{ability:'apply-self-effect',name:'Poison',kind:'poison',conditions:['poisoned']});r=await read(id);assert.equal(initiativePlan(r,combat(r),input).mode,'normal');await act(id,{...input,rolls:[1,20]},400);r=(await act(id,{...input,rolls:[7],surprised:true})).after;assert.equal(combat(r).initiative!.encounters[0].result.mode,'normal');assert.equal(combat(r).initiative!.encounters[0].result.total,9);assert.equal(combat(r).initiative!.encounters[0].surprise,'active');assert.equal(tides(r).used,true);
 const poisonCopy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(poisonCopy.id);assert.deepEqual(combat(poisonCopy).initiative,combat(r).initiative);assert.deepEqual(tides(poisonCopy),tides(r));
 const fear=await create(5);await act(fear,arm);await act(fear,{ability:'apply-self-effect',name:'Fear',kind:'other',conditions:['frightened']});r=await read(fear);assert.equal(initiativePlan(r,combat(r),{...input,fearSourceVisible:true}).mode,'normal');assert.equal(initiativePlan(r,combat(r),{...input,fearSourceVisible:false}).mode,'advantage');r=(await act(fear,{...input,otherMode:'both',rolls:[4]})).after;assert.equal(tides(r).used,true);assert.equal(combat(r).initiative!.encounters[0].result.total,6);
 const down=await create(5);await act(down,arm);await act(down,{ability:'receive-damage',amount:100});await act(down,{...input,rolls:[1,20]},400);assert.equal(tides(await read(down)).used,false);
 const cancelled=await create(5);await act(cancelled,arm);await act(cancelled,{ability:'tides-of-chaos',kind:null});r=(await act(cancelled,{...input,rolls:[2]})).after;assert.equal(tides(r).used,false);assert.equal(combat(r).initiative!.encounters[0].result.mode,'normal');
 console.log('PASS Tides initiative: preview purity, one-time consumption and linked receipt, selected kind/cancel, poison/fear/external cancellation, raw dice validation rollback, no SP cost, surprise, copy and replay');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
