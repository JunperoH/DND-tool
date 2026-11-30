import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {readCombatState} from '../shared/combat.js';
import {currentPolymorphSave} from '../shared/surge-polymorph-save.js';
import {rerollOwnSave} from '../shared/saving-throws.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use an isolated API');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(path,method,body))});
const read=async(id:number)=>JSON.parse(JSON.stringify(await(await req(`/characters/${id}`)).json(),(key,value)=>key==='generatedAt'?undefined:value));
const state=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function create(name:string){
 const response=await req('/characters','POST',{name,race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:6,max_hp:40,current_hp:30,ability_scores_json:'{"str":10,"dex":10,"con":14,"int":10,"wis":10,"cha":16}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:6}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--bend-luck--lvl6'].map(feature_id=>({feature_id,name:feature_id})),_spells:[{spell_id:'misty-step',spellcasting_source:'sorcerer'}]});
 await assertHttpStatus(response, 201);const id=(await response.json()).id;ids.push(id);return id;
}
async function action(id:number,selection:unknown,status=200){
 const before=await read(id),command={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:before.revision,selection};
 const response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);
 const after=await read(id);if(status!==200)assert.deepEqual(after,before,'rejected action is atomic');return {after,command};
}
async function pending(id:number,roll:number){
 await action(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});const castId=state(await read(id)).classState.sorcerer.surge!.window!.castId;
 await action(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=state(await read(id)).classState.sorcerer.surge!.records[0].id;
 await action(id,{ability:'wild-surge-roll',id:source,rolls:[77]});await action(id,{ability:'wild-surge-effect',id:source,polymorph:{componentsAvailable:true,shapechanger:false,rolls:[roll]}});
}
function selection(target:Awaited<ReturnType<typeof read>>,direction:'bonus'|'penalty'='bonus'){
 const combat=state(target),entry=combat.classState.sorcerer.surge!.polymorphs![0],roll=currentPolymorphSave(combat)!;
 return {ability:'bend-luck',target:target.name,kind:'saving-throw',original:roll.total,direction,roll:4,otherVisibleCreature:true,beforeEffects:true,targetSave:{characterId:target.id,revision:target.revision,castId:entry.cast.id,rollId:roll.id}};
}
try{
 for(const direction of ['bonus','penalty'] as const){
  const source=await create('Luck provider'),target=await create('Polymorph recipient');await pending(target,direction==='bonus'?12:16);
  const beforeSource=await read(source),beforeTarget=await read(target),input=selection(beforeTarget,direction);
  for(const invalid of [{...input,original:99},{...input,kind:'attack'},{...input,target:'Wrong creature'},{...input,targetSave:{...input.targetSave,revision:input.targetSave.revision-1}},{...input,target:beforeSource.name,targetSave:{...input.targetSave,characterId:source}}]){
   await action(source,invalid,400);assert.deepEqual(await read(target),beforeTarget);
  }
  const result=await action(source,input),afterTarget=await read(target),roll=currentPolymorphSave(state(afterTarget))!;
  assert.equal(afterTarget.revision,beforeTarget.revision+1);assert.equal(roll.total,direction==='bonus'?16:12);
  assert.equal(state(afterTarget).classState.polymorph,undefined,'adjustment waits for target confirmation');
  assert.equal(afterTarget.current_hp,beforeTarget.current_hp);assert.equal(afterTarget.feature_resources_json,beforeTarget.feature_resources_json);
  assert.equal(state(result.after).classState.reactionUsed,true);assert.equal(JSON.parse(result.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,2);
  const receipt=state(result.after).classState.sorcerer.bendLuck![0];assert.equal(receipt.applied,true);assert.equal(receipt.targetSave!.rollId,input.targetSave.rollId);
  assert.equal(roll.externalSaveAdjustments![0].recordId,receipt.id);assert.equal(roll.externalSaveAdjustments![0].sourceCharacterId,source);assert.equal(roll.adjustmentOf,input.targetSave.rollId);
  const shortened=state(afterTarget);shortened.history=[roll];assert.equal(currentPolymorphSave(shortened)!.id,roll.id,'active roll survives eviction of old history entries');
  if(direction==='penalty'){
   const rerolled=rerollOwnSave(afterTarget,state(afterTarget),'wis',{sourceRollId:roll.id,roll:20},crypto.randomUUID(),()=>1,'Reroll','Reroll');
   assert.equal(rerolled.total,16,'reroll retains the already applied external penalty');assert.deepEqual(rerolled.externalSaveAdjustments,roll.externalSaveAdjustments);
  }
  assert.equal((await req(`/characters/${source}/actions`,'POST',result.command)).status,200);assert.deepEqual(await read(target),afterTarget,'source replay cannot apply the adjustment twice');
  await action(source,selection(afterTarget,direction),400);assert.deepEqual(await read(target),afterTarget,'spent source reaction leaves target untouched');
  await action(source,{ability:'bend-luck-applied',id:receipt.id,appliedToRoll:true},400);
  const other=await create('Second provider');await action(other,input,400);assert.deepEqual(await read(target),afterTarget,'stale results cannot receive an adjustment');
  await action(target,{ability:'wild-surge-polymorph-resolve',castId:input.targetSave.castId,rollId:input.targetSave.rollId},400);
  const exported=await(await req(`/characters/${target}/export`)).json(),imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);assert.deepEqual(currentPolymorphSave(state(imported))!.externalSaveAdjustments,roll.externalSaveAdjustments);
  await action(target,{ability:'wild-surge-polymorph-resolve',castId:input.targetSave.castId,rollId:roll.id});assert.equal(state(await read(target)).classState.sorcerer.surge!.polymorphs![0].outcome,direction==='bonus'?'saved':'transformed');
  assert.deepEqual(state(await read(target)).classState.sorcerer.surge!.polymorphs![0].externalAdjustments,roll.externalSaveAdjustments,'settled casting keeps external evidence independently of capped roll history');
  await action(other,selection(afterTarget,direction),400);
 }
 const blind=await create('Blind provider'),target=await create('Untouched recipient');await pending(target,12);
 await action(blind,{ability:'apply-self-effect',name:'Blind',nameEn:'Blind',kind:'other',conditions:['blinded']});
 const unchanged=await read(target);await action(blind,selection(unchanged),400);assert.deepEqual(await read(target),unchanged);
 console.log('PASS linked Bend Luck: actual pending save, both directions, atomic two-character costs/history, stale/self/wrong target rejection, replay/import and resolved-window rejection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
