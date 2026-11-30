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



const tides=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.tides!;
try{
 const id=await create(1);await act(id,{ability:'tides-of-chaos',kind:'check'});assert.equal(tides(await read(id)).used,false);await act(id,{ability:'roll-ability-check',attribute:'str',rolls:[12]},400);
 const first=await act(id,{ability:'roll-ability-check',attribute:'str',rolls:[3,17]});assert.equal(combat(first.after).classState.abilityChecks.at(-1)!.mode,'advantage');assert.equal(tides(first.after).last!.id,first.command.requestId);assert.ok(tides(first.after).used);await act(id,{ability:'tides-of-chaos',kind:'check'},400);
 await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.ok(tides(await read(id)).used);await req(`/characters/${id}/actions`,'POST',{type:'longRest'});assert.equal(tides(await read(id)).used,false);
 await act(id,{ability:'tides-of-chaos',kind:'save'});await act(id,{ability:'roll-saving-throw',save:'dex',saveMode:'disadvantage',rolls:[7]});assert.equal(combat(await read(id)).history[0].mode,'normal');assert.ok(tides(await read(id)).used);
 const attack=await create(3);await act(attack,{ability:'tides-of-chaos',kind:'attack'});await act(attack,{ability:'cast-spell',spellId:'fire-bolt'});assert.equal(tides(await read(attack)).used,false);const cast=combat(await read(attack)).classState.spellRolls.at(-1)!.cast.id;
 await act(attack,{ability:'spell-roll-attack',castId:cast,index:0,target:'Guard',rolls:[1,20]});assert.ok(tides(await read(attack)).used);assert.equal(combat(await read(attack)).classState.spellRolls.at(-1)!.instances[0].outcome,'critical');
 const cancelled=await create(1);await act(cancelled,{ability:'tides-of-chaos',kind:'check'});await act(cancelled,{ability:'tides-of-chaos',kind:null});await act(cancelled,{ability:'roll-ability-check',attribute:'str',rolls:[10]});assert.equal(tides(await read(cancelled)).used,false);
 for(const bad of [await create(1,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:1}]}),await create(1,{_features:[{feature_id:'wild-magic--tides-of-chaos--lvl1',name:'Fake',is_custom:1}]})])await act(bad,{ability:'tides-of-chaos',kind:'check'},400);
 const copy=await (await req(`/characters/${attack}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(tides(copy),tides(await read(attack)));const edited=combat(await read(attack));edited.classState.sorcerer.tides!.used=false;await req(`/characters/${attack}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.ok(tides(await read(attack)).used);
 console.log('PASS Tides: arming/cancel, check advantage, save disadvantage cancellation, spell attack critical, consume on roll, source, short/long rest, copy and edit protection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
