import { assertHttpStatus } from './http-test-response.js';
import {readCombatState} from '../shared/combat.js';
import assert from 'node:assert/strict';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'shadow-magic',level,max_hp:20,current_hp:5,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level}],_features:['shadow-magic--strength-of-the-grave--lvl1','font-of-magic','metamagic','metamagic-extended-spell'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);const after=await read(id);if(status!==200)for(const key of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[key],before[key]);return {after,command};}


const hit=(rolls:number[],extra={})=>({ability:'receive-damage',amount:5,damageType:'fire',strengthGrave:{rolls},...extra});
const grave=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.grave;
async function heal(id:number){assert.equal((await req(`/characters/${id}/actions`,'POST',{type:'heal',amount:20})).status,200);}
try{
 const id=await create(1);const first=await act(id,hit([10]));assert.equal(first.after.current_hp,1);assert.equal(grave(first.after)!.used,true);assert.equal(grave(first.after)!.last!.dc,10);assert.equal(combat(first.after).classState.reactionUsed,false);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,hit([20]),400);
 await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(grave(await read(id))!.used,true);await req(`/characters/${id}/actions`,'POST',{type:'longRest'});assert.equal(grave(await read(id))!.used,false);
 const failed=await create(1);let r=(await act(failed,hit([1]))).after;assert.equal(r.current_hp,0);assert.equal(grave(r)!.used,false);await heal(failed);r=(await act(failed,hit([19],{amount:21}))).after;assert.equal(r.current_hp,0);assert.equal(grave(r)!.last!.passed,false);assert.equal(grave(r)!.used,false);
 await heal(failed);r=(await act(failed,hit([19],{amount:21,strengthGrave:{rolls:[19],adjustment:{bonus:1,reason:'Bless physical d4 = 1'}}}))).after;assert.equal(r.current_hp,1);assert.equal(grave(r)!.last!.total,26);
 const naturalTwenty=await create(1);r=(await act(naturalTwenty,hit([20],{amount:22}))).after;assert.equal(r.current_hp,1);assert.ok(grave(r)!.last!.total<grave(r)!.last!.dc);assert.equal(grave(r)!.last!.passed,true);
 for(const extra of [{damageType:'radiant'},{critical:true},{damageType:undefined}]){const bad=await create(1);await act(bad,hit([20],extra),400);}
 for(const extra of [{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:1}]},{_features:[{feature_id:'shadow-magic--strength-of-the-grave--lvl1',name:'fake',is_custom:1}]}])await act(await create(1,extra),hit([20]),400);
 const small=await create(1);r=(await act(small,hit([20],{amount:4}))).after;assert.equal(r.current_hp,1);assert.equal(grave(r),undefined);
 const temp=await create(1,{temp_hp:5});r=(await act(temp,hit([20],{amount:10}))).after;assert.equal(grave(r)!.last!.dc,15);assert.equal(r.temp_hp,0);assert.equal(r.current_hp,1);
 const resisted=await create(1);r=(await act(resisted,hit([20],{amount:11,resistant:true}))).after;assert.equal(grave(r)!.last!.dc,10);
 const advantage=await create(1);r=(await act(advantage,hit([1,20],{strengthGrave:{saveMode:'advantage',rolls:[1,20]}}))).after;assert.equal(r.current_hp,1);assert.deepEqual(grave(r)!.last!.dice,[1,20]);
 const disadvantage=await create(1);r=(await act(disadvantage,hit([1,20],{strengthGrave:{saveMode:'disadvantage',rolls:[1,20]}}))).after;assert.equal(r.current_hp,0);
 const copied=await (await req(`/characters/${temp}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(grave(copied),grave(await read(temp)));
 const doc=await (await req(`/characters/${temp}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(grave(imported),grave(copied));
 const forged=combat(await read(temp));forged.classState.sorcerer.grave!.used=false;assert.equal((await req(`/characters/${temp}`,'PUT',{combat_state_json:JSON.stringify(forged)})).status,200);assert.equal(grave(await read(temp))!.used,true);
 const focus=await create(3,{spell_slots_total_json:'[4,2]',_spells:[{spell_id:'darkness',spellcasting_source:'sorcerer'}]});await act(focus,{ability:'cast-spell',spellId:'darkness',pool:'regular',slotLevel:2});r=(await act(focus,hit([20]))).after;assert.equal(r.current_hp,1);assert.equal(combat(r).concentration,'darkness');assert.equal(combat(r).classState.concentrationChecks.length,1);
 const massive=await create(1,{max_hp:10,current_hp:1});r=(await act(massive,hit([20],{amount:11}))).after;assert.equal(r.current_hp,1,'feature has no killed-outright exclusion');
 const already=await create(1,{current_hp:0});r=(await act(already,hit([20]))).after;assert.equal(grave(r),undefined);assert.equal(r.current_hp,0);
 console.log('PASS Strength of the Grave: damage-bound CHA save, exclusions, failed retry, success-only LR use, actual damage DC, temporary HP, advantage/disadvantage, natural20, external adjustment, concentration, copy/import/edit and replay');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
