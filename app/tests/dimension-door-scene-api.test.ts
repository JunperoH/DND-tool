import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield','dimension-door','invisibility'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



try{
 const cases=[
  {mode:'success',failed:false,damage:undefined,actual:0,hp:undefined,temp:undefined,concentration:'none'},
  {mode:'resistance',failed:true,damage:{hpBefore:40,tempHpBefore:5,resistant:true,defenseSource:'Force ward',concentration:{saveTotal:10}},actual:12,hp:33,temp:0,concentration:'maintained'},
  {mode:'vulnerable',failed:true,damage:{hpBefore:100,tempHpBefore:0,vulnerable:true,defenseSource:'Force weakness',concentration:{saveTotal:23}},actual:48,hp:52,temp:0,concentration:'ended'},
  {mode:'both',failed:true,damage:{hpBefore:100,tempHpBefore:0,reduction:1,resistant:true,vulnerable:true,defenseSource:'Ward and weakness'},actual:22,hp:78,temp:0,concentration:'none'},
  {mode:'immune',failed:true,damage:{hpBefore:40,tempHpBefore:5,immune:true,defenseSource:'Force immunity',concentration:{}},actual:0,hp:40,temp:5,concentration:'maintained'},
  {mode:'drop',failed:true,damage:{hpBefore:10,tempHpBefore:0,concentration:{}},actual:24,hp:0,temp:0,concentration:'ended'},
  {mode:'temporary',failed:true,damage:{hpBefore:40,tempHpBefore:30,concentration:{saveTotal:11}},actual:24,hp:40,temp:6,concentration:'ended'},
 ];
 for(const test of cases){
  const id=await create(7,test.mode==='drop'?{current_hp:10}:{});
  const cast=await act(id,{ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Landing room',feet:50,destinationPlane:'Material',destinationMethod:'visualized',destinationOccupied:test.failed,carriedWeight:0,companion:{name:'Scene ally',size:'Small',feet:5,willing:true,gearWeight:0,carryingCapacity:50},...(test.failed?{failureDice:[6,6,6,6]}:{})}});
  const selection={ability:'dimension-door-scene',castId:combat(cast.after).classState.spellCasts[0].id,plane:'Material',appliedInScene:true,damage:test.damage};
  for(const bad of [{...selection,plane:'Astral'},{...selection,appliedInScene:false},{...selection,castId:crypto.randomUUID()},test.failed?{...selection,damage:undefined}:{...selection,damage:{hpBefore:40,tempHpBefore:0}}])await act(id,bad,400);
  if(test.failed){
   await act(id,{...selection,damage:{hpBefore:40,tempHpBefore:0,resistant:true}},400);
   await act(id,{...selection,damage:{hpBefore:40,tempHpBefore:0,concentration:{}}},400);
   await act(id,{...selection,damage:{hpBefore:40,tempHpBefore:0,immune:true,defenseSource:'Immunity',concentration:{saveTotal:20}}},400);
  }
  const before=await read(id),saved=await act(id,selection),outcome=combat(saved.after).classState.spellCasts[0].dimensionDoor!,receipt=outcome.companionSceneResolution!;
  assert.equal(receipt.damage,test.actual);assert.equal(receipt.hpAfter,test.hp);assert.equal(receipt.tempHpAfter,test.temp);assert.equal(receipt.concentration,test.concentration);assert.equal(outcome.companionPending,false);
  assert.equal(saved.after.current_hp,before.current_hp);assert.equal(saved.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(saved.after.feature_resources_json,before.feature_resources_json);
  assert.equal((await req(`/characters/${id}/actions`,'POST',saved.command)).status,200);await act(id,selection,400);
  const forged=combat(saved.after);forged.classState.spellCasts[0].dimensionDoor!.companionPending=true;forged.classState.spellCasts[0].dimensionDoor!.companionSceneResolution=undefined;
  assert.equal((await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)})).status,200);assert.deepEqual(combat(await read(id)).classState.spellCasts[0].dimensionDoor,outcome);
  const exported=await(await req(`/characters/${id}/export`)).json(),copy=await(await req('/characters/import','POST',exported)).json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.spellCasts[0].dimensionDoor!.companionSceneResolution,receipt);
 }
 console.log('PASS Dimension Door scene companions: original cast evidence, mitigation order, temporary HP, zero HP, concentration, rollback/replay, edit protection and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
