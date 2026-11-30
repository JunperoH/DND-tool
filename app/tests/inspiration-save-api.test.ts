import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {currentPolymorphSave} from '../shared/surge-polymorph-save.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use an isolated API');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>JSON.parse(JSON.stringify(await(await req(`/characters/${id}`)).json(),(k,v)=>k==='generatedAt'?undefined:v));
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function create(bardLevel=0,subclass='lore'){
 const sides=bardLevel>=15?12:bardLevel>=10?10:bardLevel>=5?8:6;
 const features=bardLevel?[`bardic-inspiration-d${sides}`,...(subclass==='eloquence'?['eloquence--unfailing-inspiration--lvl6','eloquence--infectious-inspiration--lvl14']:[]),...(subclass==='creation'?['creation--mote-of-potential--lvl3']:[])]:['wild-magic--wild-magic-surge--lvl1'];
 const classId=bardLevel?'bard':'sorcerer',origin=bardLevel?subclass:'wild-magic';
 const r=await req('/characters','POST',{name:bardLevel?'Inspiring bard':'Recipient',race_id:'human',class_id:classId,subclass_id:origin,level:bardLevel||3,max_hp:40,current_hp:30,temp_hp:10,ability_scores_json:'{"str":10,"dex":10,"con":14,"int":10,"wis":10,"cha":16}',_classes:[{class_id:classId,subclass_id:origin,level:bardLevel||3}],_features:features.map(feature_id=>({feature_id,name:feature_id})),_spells:bardLevel?[]:[{spell_id:'misty-step',spellcasting_source:'sorcerer'}]});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;
}
async function action(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,requestId:crypto.randomUUID(),expectedRevision:before.revision},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)assert.deepEqual(after,before);return {after,command};}
async function pending(id:number,roll=12){await action(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;await action(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;await action(id,{ability:'wild-surge-roll',id:source,rolls:[77]});await action(id,{ability:'wild-surge-effect',id:source,polymorph:{componentsAvailable:true,shapechanger:false,rolls:[roll]}});}
async function grant(source:number,target:number){await action(source,{ability:'bardic-inspiration',target:(await read(target)).name,eligibleTarget:true});return combat(await read(source)).classState.bard.grants[0];}
async function inspirationInput(target:number,grantId:string,roll=4){const r=await read(target),state=combat(r),save=currentPolymorphSave(state)!;return {ability:'use-inspiration',grantId,purpose:'save',base:save.total,roll,timingConfirmed:true,targetSave:{characterId:target,revision:r.revision,castId:state.classState.sorcerer.surge!.polymorphs![0].cast.id,rollId:save.id}};}
async function finish(target:number){const state=combat(await read(target));return action(target,{ability:'wild-surge-polymorph-resolve',castId:state.classState.sorcerer.surge!.polymorphs![0].cast.id,rollId:currentPolymorphSave(state)!.id});}
try{
 for(const level of [1,5,10,15]){
  const source=await create(level),target=await create();const g=await grant(source,target);await pending(target);const input=await inspirationInput(target,g.id),before=await read(target);
  await action(source,{...input,roll:g.sides+1},400);assert.deepEqual(await read(target),before);
  await action(source,{...input,purpose:'attack'},400);await action(source,{...input,targetSave:{...input.targetSave,revision:0}},400);
  const used=await action(source,input);assert.equal(combat(used.after).classState.bard.grants.length,0);assert.equal(JSON.parse(used.after.feature_resources_json)['rule:bard:bardic-inspiration'].used,1);
  const modified=await read(target),roll=currentPolymorphSave(combat(modified))!;assert.equal(roll.total,16);assert.equal(roll.inspirationSave!.sides,g.sides);assert.equal(modified.temp_hp,10);assert.equal(combat(modified).classState.polymorph,undefined);
  assert.equal((await req(`/characters/${source}/actions`,'POST',used.command)).status,200);assert.deepEqual(await read(target),modified);
  await finish(target);assert.equal(combat(await read(target)).classState.sorcerer.surge!.polymorphs![0].inspiration!.outcome,'consumed');
 }
 for(const succeed of [false,true]){
  const source=await create(14,'eloquence'),target=await create(),g=await grant(source,target);await pending(target,succeed?11:1);const used=await action(source,await inspirationInput(target,g.id,1));
  assert(combat(used.after).classState.bard.grants[0].pending!.targetSave);await action(source,{ability:'inspiration-outcome',grantId:g.id,rollId:used.command.requestId,succeeded:true},400);
  const edit=combat(await read(source));edit.classState.bard.grants=[];
  assert.equal((await req(`/characters/${source}`,'PUT',{combat_state_json:JSON.stringify(edit)})).status,200);
  assert(combat(await read(source)).classState.bard.grants[0].pending!.targetSave,'ordinary edits cannot erase the linked grant or its outcome obligation');
  if(!succeed){
   const beforeCopy=await read(source),document=await(await req(`/characters/${target}/export`)).json(),copy=await(await req('/characters/import','POST',document)).json();ids.push(copy.id);
   await finish(copy.id);assert.deepEqual(await read(source),beforeCopy,'confirming an imported recipient must not settle the original recipient’s linked grant');
  }
  if(succeed){const state=combat(await read(target));await action(target,{ability:'wild-surge-polymorph-save-spell',castId:state.classState.sorcerer.surge!.polymorphs![0].cast.id,rollId:currentPolymorphSave(state)!.id,spellId:'bless',caster:'Cleric',source:'Bless 1',activeDuringSave:true,concentrationConfirmed:true,roll:4});}
  await finish(target);const sourceAfter=combat(await read(source));assert.equal(sourceAfter.classState.bard.grants.length,succeed?0:1);
  if(succeed)assert.equal(sourceAfter.classState.bard.infectious!.target,'Recipient');else{assert.equal(sourceAfter.classState.bard.grants[0].pending,null);assert.equal(sourceAfter.classState.bard.grants[0].roundsLeft,g.roundsLeft);}
 }
 for(const choice of ['keep','replace'] as const){
  const source=await create(3,'creation'),target=await create(),g=await grant(source,target);await pending(target,1);const input=await inspirationInput(target,g.id,4),before=await read(target);
  await action(source,input,400);assert.deepEqual(await read(target),before);
  await action(source,{...input,moteHp:choice});assert.equal((await read(target)).temp_hp,choice==='keep'?10:7);assert.equal(currentPolymorphSave(combat(await read(target)))!.inspirationSave!.moteHp,7);
  await finish(target);assert(combat(await read(target)).classState.polymorph);assert.equal((await read(target)).temp_hp,choice==='keep'?10:7);
 }
 console.log('PASS linked inspiration: four die sizes, one grant cost, replay/stale rollback, final-outcome Unfailing/Infectious, Mote HP choice and sheep persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
