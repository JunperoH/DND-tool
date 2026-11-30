import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:3,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
const choice={componentsAvailable:true,shapechanger:false,rolls:[1]};
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function area(percentile:number){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const a=await recurring(id,percentile);await act(id,{ability:'wild-surge-effect',id:a,area:{location:'Courtyard'}});return id;}
async function change(id:number){const p=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:p,polymorph:choice});assert(combat(await read(id)).classState.polymorph);}
try{
 for(const roll of [1,7,8,9,10]){
  const id=await area(13),castId=surge(await read(id)).areas![0].cast.id;await act(id,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'wis',result:'failed'});const saveId=combat(await read(id)).classState.spellSaves[0].targets[0].saves[0].id;await act(id,{ability:'spell-save-applied',castId,index:0,saveId});await change(id);
  const rolled=await act(id,{ability:'spell-confusion-turn',castId,index:0,saveId,targetTurn:1,startOfTargetTurn:true,candidates:roll===7?['Ally']:[],allCreaturesInReach:true,roll,...(roll===1?{direction:1}:{})}),behavior=combat(rolled.after).classState.spellSaves[0].targets[0].confusionTurns![0],applied={ability:'spell-confusion-applied',castId,index:0,behaviorId:behavior.id,resolvedAtTable:true};
  if(roll===1){
   const move={ability:'spell-confusion-move',castId,index:0,behaviorId:behavior.id,direction:1,mode:'walk',locomotion:'walk',budget:30,feet:30,cost:30,route:'North across courtyard',basis:'Current sheep walking speed',obstacle:'',allMovementAccounted:true};
   await act(id,applied,400);await act(id,{...move,budget:40,feet:40,cost:40},400);await act(id,{...move,locomotion:'fly'},400);await act(id,{...move,direction:2},400);
   const moved=await act(id,move);assert.equal(combat(moved.after).classState.movement!.spent,30);assert.equal((await req(`/characters/${id}/actions`,'POST',moved.command)).status,200);assert.equal(combat(await read(id)).classState.movement!.spent,30);await act(id,move,400);await act(id,applied);
  }else if(roll===7){
   assert.equal(behavior.behavior,'attack');assert.equal(behavior.chosen,0);
   const attack={ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[10],confusion:{castId,behaviorId:behavior.id},context:{attackTarget:{target:'Ally',creature:true}}};
   await act(id,attack,400);await act(id,{...attack,weaponId:'unarmed-strike'},400);await act(id,{...applied,attackMiss:true},400);assert.equal(combat(await read(id)).classState.spellSaves[0].targets[0].confusionTurns![0].strike,undefined);
   await act(id,{ability:'next-turn'});await act(id,applied);assert.equal(combat(await read(id)).classState.spellSaves[0].targets[0].confusionTurns![0].strike,undefined);
  }else{
   assert.equal(behavior.behavior,roll===8?'idle':'normal');await act(id,{ability:'cast-spell',spellId:'fire-bolt'},400);await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[10]},400);await act(id,applied);
  }
  assert.equal(combat(await read(id)).classState.polymorph!.currentHp,3);assert.equal((await read(id)).current_hp,21);
 }
 console.log('PASS Polymorph Confusion branches: actual current sheep 30-ft wandering, reject excessive speed/flying/wrong direction/replay, forced attacks cannot use original weapons or fake misses, empty reach and normal results retain form restrictions');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
