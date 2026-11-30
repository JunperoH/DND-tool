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
async function runtime(id:number,body:unknown,status=200){const r=await req(`/characters/${id}/actions`,'POST',body);await assertHttpStatus(r, status);return read(id);}
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
async function cyclingSheep(){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const next=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:next,polymorph:choice});return id;}
const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
try{
 for(const percentile of [69,70]){
  const id=await cyclingSheep(),source=await recurring(id,percentile);
  const selection={ability:'wild-surge-effect',id:source,veil:{includeSelf:true,others:[{name:'Ally',feet:30}],allCreaturesInRange:true}};
  const made=await act(id,selection),effect=surge(made.after).veils![0];assert(activeConditions(made.after).has('invisible'));
  await act(id,{ability:'cast-spell',spellId:'fire-bolt'},400);await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[10]},400);assert(activeConditions(await read(id)).has('invisible'));
  await act(id,{ability:'roll-ability-check',attribute:'wis',skill:'perception',rolls:[10]});assert(activeConditions(await read(id)).has('invisible'));
  const sync={ability:'wild-surge-veil-sync',id:effect.id,index:1,currentStateOnTarget:true};await act(id,sync);await act(id,sync,400);
  if(percentile===69)await runtime(id,{type:'takeDamage',amount:3});else await act(id,{ability:'wild-surge-polymorph-dispelled',castId:combat(await read(id)).classState.polymorph!.id,dispelResolved:true});
  assert.equal(combat(await read(id)).classState.polymorph,undefined);assert(activeConditions(await read(id)).has('invisible'));
  if(percentile===69){const attacked=await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[5,16]});assert.equal(combat(attacked.after).history[0].mode,'advantage');}
  else await act(id,{ability:'cast-spell',spellId:'fire-bolt'});
  const after=await read(id);assert(!activeConditions(after).has('invisible'));assert.equal(surge(after).veils![0].targets[0].ended,percentile===69?'attack':'spell');assert.equal(surge(after).veils![0].targets[1].ended,undefined);
  await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await act(id,sync);assert.equal(surge(await read(id)).veils![0].targets[1].ended,'expired');assert.equal(surge(await read(id)).veils![0].targets[1].removed,true);
 }
 for(const percentile of [75,76]){
  const id=await cyclingSheep(),source=await recurring(id,percentile);await act(id,{ability:'wild-surge-effect',id:source,glow:{includeSelf:true,scopeConfirmed:true}});
  const effect=surge(await read(id)).glows![0];assert(!activeConditions(await read(id)).has('blinded'));await act(id,{ability:'next-turn'});assert(activeConditions(await read(id)).has('blinded'));
  const target={ability:'wild-surge-glow-turn',id:effect.id,name:'Ally',feet:5,immune:false,targetTurnEnded:true};await act(id,target);await act(id,target,400);
  const sync={ability:'wild-surge-glow-sync',id:effect.id,name:'Ally',currentStateOnTarget:true};const applied=await act(id,sync);assert.equal((await req(`/characters/${id}/actions`,'POST',applied.command)).status,200);await act(id,sync,400);
  if(percentile===75)await runtime(id,{type:'takeDamage',amount:3});else await act(id,{ability:'wild-surge-polymorph-dispelled',castId:combat(await read(id)).classState.polymorph!.id,dispelResolved:true});
  assert.equal(combat(await read(id)).classState.polymorph,undefined);assert(activeConditions(await read(id)).has('blinded'));
  await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});assert(activeConditions(await read(id)).has('blinded'));assert.equal(surge(await read(id)).glows![0].targets[0].blind,true);
  await act(id,{ability:'start-own-turn'});const hit=await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[5,16]});assert.equal(combat(hit.after).history[0].mode,'disadvantage');await act(id,{ability:'next-turn'});assert(!activeConditions(await read(id)).has('blinded'));
  await act(id,target);assert.equal(surge(await read(id)).glows![0].targets[0].blind,false);await act(id,sync);
  const after=await read(id);assert.equal(after.current_hp,21);const document=await(await req(`/characters/${id}/export`)).json(),response=await req('/characters/import','POST',document);assert.equal(response.status,201);const copy=await response.json();ids.push(copy.id);assert.deepEqual(surge(copy).glows,surge(after).glows);
 }
 console.log('PASS Polymorph veil/glow: actual recurring effects, rejected sheep actions preserve invisibility, damage/dispel reversion preserves effects, real original attacks/spells and turn boundaries, separate scene targets and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
