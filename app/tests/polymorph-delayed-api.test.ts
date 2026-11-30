import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeConditions} from '../shared/conditions.js';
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
async function cyclingSheep(){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const next=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:next,polymorph:choice});return id;}
async function replay(id:number,command:unknown){const before=await read(id);assert.equal((await req(`/characters/${id}/actions`,'POST',command)).status,200);const after=await read(id);for(const key of ['revision','current_hp','temp_hp','life_status','combat_state_json','feature_resources_json','spell_slots_used_json','hit_dice_pools_json'])assert.deepEqual(after[key],before[key],key);}
async function dispel(id:number){await act(id,{ability:'wild-surge-polymorph-dispelled',castId:combat(await read(id)).classState.polymorph!.id,dispelResolved:true});}
try{
 for(const percentile of [95,96]){
  const id=await cyclingSheep(),source=await recurring(id,percentile);
  const selection={ability:'wild-surge-effect',id:source,piercing:{others:[{name:'Scene target',feet:30}],allCreaturesInRange:true}};
  const made=await act(id,selection);await replay(id,made.command);await act(id,selection,400);
  await act(id,{ability:'receive-damage',amount:1,damageType:'piercing'});assert.equal(combat(await read(id)).classState.polymorph!.currentHp,1);
  await act(id,{ability:'receive-damage',amount:1,damageType:'piercing'});assert.equal((await read(id)).current_hp,20);assert.equal(combat(await read(id)).classState.polymorph,undefined);
  await act(id,{ability:'receive-damage',amount:1,damageType:'piercing'});assert.equal((await read(id)).current_hp,18);
  const effect=combat(await read(id)).classState.sorcerer.surge!.piercing![0];
  const receipt={ability:'wild-surge-piercing-applied',id:effect.id,index:0,appliedOnTarget:true};const applied=await act(id,receipt);await replay(id,applied.command);await act(id,receipt,400);
  await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await act(id,{ability:'receive-damage',amount:1,damageType:'piercing'});assert.equal((await read(id)).current_hp,17);
 }
 for(const percentile of [73,74]){
  const id=await cyclingSheep(),source=await recurring(id,percentile);
  await act(id,{ability:'wild-surge-effect',id:source,poison:{candidates:[{name:'Self',feet:0,self:true}],allCreaturesInRange:true,targetRoll:1,hoursRoll:1}});
  assert(activeConditions(await read(id)).has('poisoned'));
  await act(id,{ability:'roll-ability-check',attribute:'str',rolls:[18,4]});assert.equal(combat(await read(id)).history[0].mode,'disadvantage');
  await dispel(id);assert(activeConditions(await read(id)).has('poisoned'));
  await act(id,{ability:'roll-ability-check',attribute:'str',rolls:[18,4]});assert.equal(combat(await read(id)).history[0].mode,'disadvantage');
  await act(id,{ability:'wild-surge-time',seconds:3600,elapsedInGame:true});assert(!activeConditions(await read(id)).has('poisoned'));
 }
 for(const reverted of [false,true]){
  const id=await cyclingSheep(),poisonSource=await recurring(id,74);
  await act(id,{ability:'wild-surge-effect',id:poisonSource,poison:{candidates:[{name:'Self',feet:0,self:true},{name:'Scene target',feet:60}],allCreaturesInRange:true,targetRoll:2,hoursRoll:2}});
  const lightningSource=await recurring(id,reverted?66:65),selection={ability:'wild-surge-effect',id:lightningSource,lightning:{targets:[{name:'A',feet:10},{name:'B',feet:20},{name:'C',feet:30}],creaturesInRange:true,rolls:[1,2,3,4]}};
  const made=await act(id,selection);await replay(id,made.command);await act(id,selection,400);
  if(reverted)await dispel(id);
  const before=await read(id),state=combat(before).classState.sorcerer.surge!;
  const poison={ability:'wild-surge-poison-applied',id:state.poison![0].id,immune:reverted,appliedOnTarget:true};const poisoned=await act(id,poison);await replay(id,poisoned.command);await act(id,poison,400);
  for(const [index,options,expected] of [[0,{resistant:true},5],[1,{mode:'final',finalAmount:7,adjustmentNote:'Scene ward absorbed 3'},7],[2,{immune:true},0]] as const){
   const receipt={ability:'wild-surge-lightning-applied',id:state.lightning![0].id,index,...options,appliedOnTarget:true};const applied=await act(id,receipt);await replay(id,applied.command);await act(id,receipt,400);assert.equal(combat(applied.after).classState.sorcerer.surge!.lightning![0].targets[index].finalDamage,expected);
  }
  const after=await read(id);assert.equal(after.current_hp,before.current_hp);assert.equal(after.feature_resources_json,before.feature_resources_json);assert.equal(after.spell_slots_used_json,before.spell_slots_used_json);assert.deepEqual(combat(after).classState.polymorph,combat(before).classState.polymorph);
  const document=await(await req(`/characters/${id}/export`)).json(),response=await req('/characters/import','POST',document);assert.equal(response.status,201);const copy=await response.json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.sorcerer.surge!.lightning,combat(after).classState.sorcerer.surge!.lightning);assert.deepEqual(combat(copy).classState.sorcerer.surge!.poison,combat(after).classState.sorcerer.surge!.poison);
 }
 console.log('PASS Polymorph delayed surges: actual recurring piercing/poison/lightning, current-body overflow and expiry, poison check disadvantage before/after reversion, scene receipts in sheep/original form, replay and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
