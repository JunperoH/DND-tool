import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {surgeSightAvailable} from '../shared/surge-sight.js';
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
async function mirroredSheep(percentile:number){
 const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});
 const sight=await recurring(id,3);await act(id,{ability:'wild-surge-effect',id:sight});
 const mirror=await recurring(id,percentile);await act(id,{ability:'wild-surge-effect',id:mirror});
 const sheep=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:sheep,polymorph:choice});return {id,sight};
}
try{
 for(const percentile of [85,86]){
  const {id,sight}=await mirroredSheep(percentile),initial=await read(id),castId=combat(initial).classState.sorcerer.surge!.mirror!.castId;
  assert(surgeSightAvailable(initial,combat(initial),sight));
  const attack={ability:'wild-surge-mirror-attack',castId,attackKey:'sheep',attackAgainstYou:true,bypass:'none',redirectRoll:6,attackRoll:10,attackBonus:0};
  const hit=await act(id,attack),mirror=combat(hit.after).classState.sorcerer.surge!.mirror!;
  assert.equal(mirror.attacks[0].ac,10);assert.equal(mirror.duplicates,2);assert.equal(combat(hit.after).classState.polymorph!.currentHp,3);assert.equal(hit.after.current_hp,21);
  assert.equal((await req(`/characters/${id}/actions`,'POST',hit.command)).status,200);await act(id,attack,400);assert.equal(combat(await read(id)).classState.sorcerer.surge!.mirror!.duplicates,2);
  await act(id,{ability:'apply-self-effect',name:'Blindness',kind:'other',conditions:['blinded']});const blind=await read(id);assert(!surgeSightAvailable(blind,combat(blind),sight));
  // The attacker's senses determine redirection, not the recipient's blindness.
  await act(id,{...attack,attackKey:'blind-recipient',redirectRoll:8,attackRoll:9});assert.equal(combat(await read(id)).classState.sorcerer.surge!.mirror!.duplicates,2);
  await act(id,{ability:'end-self-effect',effectId:combat(blind).selfEffects.find(e=>e.name==='Blindness')!.id});
  await act(id,{ability:'apply-self-effect',name:'Unconsciousness',kind:'other',conditions:['unconscious']});const asleep=await read(id);assert(!surgeSightAvailable(asleep,combat(asleep),sight));
  await act(id,{ability:'wild-surge-mirror-dismiss',castId,actionAvailable:true},400);
  await act(id,{...attack,attackKey:'unconscious-recipient',redirectRoll:8,attackRoll:9});assert.equal(combat(await read(id)).classState.sorcerer.surge!.mirror!.duplicates,2);
  await act(id,{ability:'end-self-effect',effectId:combat(asleep).selfEffects.find(e=>e.name==='Unconsciousness')!.id});
  await act(id,{...attack,attackKey:'true-sight',bypass:'true-sight',redirectRoll:undefined});const bypass=combat(await read(id)).classState.sorcerer.surge!.mirror!;assert.equal(bypass.duplicates,2);assert.equal(bypass.attacks[0].redirected,false);
  await act(id,{ability:'wild-surge-polymorph-dispelled',castId:combat(await read(id)).classState.polymorph!.id,dispelResolved:true});
  await act(id,{...attack,attackKey:'original-miss',redirectRoll:8,attackRoll:10});const original=combat(await read(id)).classState.sorcerer.surge!.mirror!;assert.equal(original.attacks[0].ac,12);assert.equal(original.duplicates,2);
  await act(id,{...attack,attackKey:'original-hit',redirectRoll:8,attackRoll:12});assert.equal(combat(await read(id)).classState.sorcerer.surge!.mirror!.duplicates,1);
  const before=await read(id);assert(surgeSightAvailable(before,combat(before),sight));await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});const expired=await read(id);assert(!surgeSightAvailable(expired,combat(expired),sight));assert.equal(combat(expired).classState.sorcerer.surge!.mirror!.seconds,0);
  await act(id,{...attack,attackKey:'expired'},400);assert.equal(expired.current_hp,21);assert.equal(expired.feature_resources_json,initial.feature_resources_json);assert.equal(expired.spell_slots_used_json,initial.spell_slots_used_json);
 }
 console.log('PASS Polymorph mirror/sight: actual recurring sight/mirror/sheep, current Dexterity AC, recipient blindness/unconsciousness versus attacker truesight, reversion, duplicate prevention and expiry');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
