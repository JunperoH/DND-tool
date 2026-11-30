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
async function runtime(id:number,body:unknown,status=200){const r=await req(`/characters/${id}/actions`,'POST',body);await assertHttpStatus(r, status);return read(id);}
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
async function cyclingSheep(){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const next=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:next,polymorph:choice});return id;}
try{
 const healed=await cyclingSheep(),regen=await recurring(healed,15);await act(healed,{ability:'wild-surge-effect',id:regen});await act(healed,{ability:'receive-damage',amount:2});assert.equal(combat(await read(healed)).classState.polymorph!.currentHp,1);
 const plant=await recurring(healed,41);assert.equal(combat(await read(healed)).classState.polymorph!.currentHp,3);assert.equal((await read(healed)).current_hp,21);
 await act(healed,{ability:'wild-surge-effect',id:plant});assert(combat(await read(healed)).classState.sorcerer.surge!.plant!.active);
 await act(healed,{ability:'start-attack-action',actionAvailable:true},400);
 await act(healed,{ability:'receive-damage',amount:1,damageType:'fire'});assert.equal(combat(await read(healed)).classState.polymorph!.currentHp,1);assert(combat(await read(healed)).classState.sorcerer.surge!.plant!.active);
 await act(healed,{ability:'receive-damage',amount:1,damageType:'fire'});const dropped=combat(await read(healed));assert.equal(dropped.classState.polymorph,undefined);assert.equal((await read(healed)).current_hp,20);assert.equal(dropped.classState.sorcerer.surge!.plant!.active,false,'dropping sheep HP to zero also ends the potted plant');assert.equal(dropped.classState.sorcerer.surge!.plant!.ended,'zero-hp');
 await recurring(healed,1);assert.equal((await read(healed)).current_hp,25,'the same regeneration heals the original body after reversion');
 const secondRegen=await cyclingSheep(),secondSource=await recurring(secondRegen,16);await act(secondRegen,{ability:'wild-surge-effect',id:secondSource});await act(secondRegen,{ability:'receive-damage',amount:2});await recurring(secondRegen,1);assert.equal(combat(await read(secondRegen)).classState.polymorph!.currentHp,3);assert.equal((await read(secondRegen)).current_hp,21);
 const timed=await cyclingSheep(),timedPlant=await recurring(timed,42);await act(timed,{ability:'wild-surge-effect',id:timedPlant});await recurring(timed,1);const after=combat(await read(timed));assert.equal(after.classState.sorcerer.surge!.plant!.ended,'turn-start');assert(after.classState.polymorph);assert.equal(after.classState.polymorph!.currentHp,3);
 const raw=await cyclingSheep(),rawPlant=await recurring(raw,41);await act(raw,{ability:'wild-surge-effect',id:rawPlant});await runtime(raw,{type:'takeDamage',amount:3});assert.equal(combat(await read(raw)).classState.sorcerer.surge!.plant!.ended,'zero-hp');assert.equal((await read(raw)).current_hp,21);
 console.log('PASS recurring Polymorph: nonspell regeneration uses sheep HP, potted plant incapacity/vulnerability, zero-HP exit across typed/raw damage, turn-start exit preserves sheep');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
