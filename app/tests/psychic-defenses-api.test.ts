import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Psychic Defenses acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'aberrant-mind',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}],_features:['font-of-magic','aberrant-mind--psychic-defenses--lvl6'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



try{
 const id=await create(6);let r=await act(id,{ability:'receive-damage',amount:11,damageType:'psychic'});assert.equal(r.after.current_hp,95);
 r=await act(id,{ability:'receive-damage',amount:11,damageType:'psychic',resistant:true});assert.equal(r.after.current_hp,90);r=await act(id,{ability:'receive-damage',amount:11,damageType:'force'});assert.equal(r.after.current_hp,79);
 await act(id,{ability:'roll-saving-throw',save:'wis',mentalEffect:'charmed',rolls:[10]},400);
 const first=await act(id,{ability:'roll-saving-throw',save:'wis',mentalEffect:'charmed',rolls:[3,18]});assert.equal(combat(first.after).history[0].mode,'advantage');assert.equal(combat(first.after).history[0].psychicDefense,'charmed');assert.equal(combat(first.after).history[0].rows[0].dice.length,2);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);
 r=await act(id,{ability:'roll-saving-throw',save:'wis',mentalEffect:'frightened',saveMode:'disadvantage',rolls:[8]});assert.equal(combat(r.after).history[0].mode,'normal');assert.equal(combat(r.after).history[0].psychicDefense,'frightened');
 r=await act(id,{ability:'roll-saving-throw',save:'wis',rolls:[8]});assert.equal(combat(r.after).history[0].mode,'normal');assert.equal(combat(r.after).history[0].psychicDefense,undefined);
 for(const bad of [await create(5),await create(6,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:6}]}),await create(6,{_features:[{feature_id:'aberrant-mind--psychic-defenses--lvl6',name:'Fake',is_custom:1}]})]){
  r=await act(bad,{ability:'receive-damage',amount:11,damageType:'psychic'});assert.equal(r.after.current_hp,89);r=await act(bad,{ability:'roll-saving-throw',save:'wis',mentalEffect:'charmed',rolls:[8]});assert.equal(combat(r.after).history[0].mode,'normal');assert.equal(combat(r.after).history[0].psychicDefense,undefined);
 }
 const unconscious=await create(6);await req(`/characters/${unconscious}/actions`,'POST',{type:'takeDamage',amount:100});r=await act(unconscious,{ability:'receive-damage',amount:1,damageType:'psychic'});assert.equal(r.after.death_save_failures,0);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);r=await act(copy.id,{ability:'receive-damage',amount:10,damageType:'psychic'});assert.equal(copy.current_hp-r.after.current_hp,5);
 console.log('PASS Psychic Defenses: real origin/level, psychic resistance not stacked, other damage unchanged, mental save advantage/cancellation, receipt, invalid dice rollback, replay and copy');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
