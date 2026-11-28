import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:3,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
const choice={componentsAvailable:true,shapechanger:false,rolls:[1]};
async function runtime(id:number,body:unknown,status=200){const r=await req(`/characters/${id}/actions`,'POST',body);assert.equal(r.status,status,await r.clone().text());return read(id);}
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
async function cyclingSheep(){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const next=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:next,polymorph:choice});return id;}
try{
 for(const mode of ['sheep','overflow','dispel','dying','dead']){
  const id=await cyclingSheep(),roll=mode==='sheep'||mode==='dispel'?2:5,source=await recurring(id,mode==='sheep'?83:84);
  await act(id,{ability:'wild-surge-effect',id:source,necrotic:{others:[{name:'Scene target',feet:10}],allCreaturesInRange:true,roll}});
  const effect=combat(await read(id)).classState.sorcerer.surge!.necrotic![0],heal={ability:'wild-surge-necrotic-heal',id:effect.id},self={ability:'wild-surge-necrotic-self',id:effect.id,options:{}};
  await act(id,heal,400);const paid=await act(id,self);assert.equal(combat(paid.after).classState.sorcerer.surge!.necrotic![0].selfDamage,roll);
  assert.equal((await req(`/characters/${id}/actions`,'POST',paid.command)).status,200);await act(id,self,400);await act(id,heal,400);
  if(mode==='dispel')await act(id,{ability:'wild-surge-polymorph-dispelled',castId:combat(await read(id)).classState.polymorph!.id,dispelResolved:true});
  if(mode==='dying'||mode==='dead')await runtime(id,{type:'takeDamage',amount:mode==='dying'?19:49});
  const target={ability:'wild-surge-necrotic-target',id:effect.id,index:0,finalDamage:roll,appliedOnTarget:true};await act(id,target);await act(id,target,400);
  const before=await read(id),healed=await act(id,heal),after=combat(healed.after),receipt=after.classState.sorcerer.surge!.necrotic![0].healing!;
  assert.equal(receipt.total,roll*2);assert.equal(receipt.restored,mode==='sheep'?2:mode==='dead'?0:roll*2);assert.equal(receipt.dead,mode==='dead');
  assert.equal(healed.after.current_hp,mode==='sheep'?21:mode==='overflow'?29:mode==='dispel'?25:mode==='dying'?10:0);
  assert.equal(healed.after.life_status,mode==='dead'?'dead':'alive');
  if(mode==='sheep')assert.equal(after.classState.polymorph!.currentHp,3);else assert.equal(after.classState.polymorph,undefined);
  assert.equal(healed.after.feature_resources_json,before.feature_resources_json);assert.equal(healed.after.spell_slots_used_json,before.spell_slots_used_json);
  assert.equal((await req(`/characters/${id}/actions`,'POST',healed.command)).status,200);assert.equal((await read(id)).current_hp,healed.after.current_hp);await act(id,heal,400);
  const document=await(await req(`/characters/${id}/export`)).json(),response=await req('/characters/import','POST',document);assert.equal(response.status,201,await response.clone().text());const copy=await response.json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.sorcerer.surge!.necrotic![0].healing,receipt);
 }
 console.log('PASS Polymorph necrotic surge: five actual recurring chains, same-body healing cap, overflow/dispel/current body, dying recovery versus death, complete target receipts, no duplicate damage/healing/resources and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
