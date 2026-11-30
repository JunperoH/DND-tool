import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {selfConfusionActive} from '../shared/self-confusion.js';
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
 for(const percentile of [13,14]){
  const id=await area(percentile),castId=surge(await read(id)).areas![0].cast.id;
  const save={ability:'spell-target-save',castId,index:0,number:1,saveAbility:'wis',result:'failed'};await act(id,save);const saveId=combat(await read(id)).classState.spellSaves[0].targets[0].saves[0].id;await act(id,{ability:'spell-save-applied',castId,index:0,saveId});await change(id);assert(selfConfusionActive(combat(await read(id))));
  const behavior={ability:'spell-confusion-turn',castId,index:0,saveId,targetTurn:1,startOfTargetTurn:true,candidates:[],allCreaturesInReach:true,roll:2};const acted=await act(id,behavior);assert.equal(combat(acted.after).classState.spellSaves[0].targets[0].confusionTurns![0].behavior,'idle');assert.equal((await req(`/characters/${id}/actions`,'POST',acted.command)).status,200);await act(id,behavior,400);
  await act(id,{ability:'wild-surge-polymorph-dispelled',castId:combat(await read(id)).classState.polymorph!.id,dispelResolved:true});assert(selfConfusionActive(combat(await read(id))));await act(id,{ability:'cast-spell',spellId:'fire-bolt'},400);await act(id,{...save,number:2,result:'passed'},400);
  await act(id,{ability:'next-turn'});await act(id,{...save,number:2,result:'passed'});assert(!selfConfusionActive(combat(await read(id))));await act(id,{ability:'start-own-turn'});await act(id,{ability:'cast-spell',spellId:'fire-bolt'});assert.equal((await read(id)).current_hp,21);
 }
 for(const percentile of [63,64]){
  const id=await area(percentile),before=await read(id),castId=surge(before).areas![0].cast.id;await change(id);assert.equal(surge(await read(id)).areas![0].location,'Courtyard');assert.equal(surge(await read(id)).areas![0].seconds,3594);
  const ending={ability:'wild-surge-area-ended',castId,reason:'wind',windMph:10,note:'Wind dispersed the cloud',resolvedAtTable:true};await act(id,{...ending,windMph:9},400);const ended=await act(id,ending);assert.equal(surge(ended.after).areas![0].seconds,0);assert.equal(combat(ended.after).classState.polymorph!.currentHp,3);assert.equal((await req(`/characters/${id}/actions`,'POST',ended.command)).status,200);await act(id,ending,400);
  const doc=await(await req(`/characters/${id}/export`)).json(),res=await req('/characters/import','POST',doc);assert.equal(res.status,201);const copy=await res.json();ids.push(copy.id);assert.deepEqual(surge(copy).areas,surge(ended.after).areas);assert.equal(copy.current_hp,21);assert.equal(copy.feature_resources_json,before.feature_resources_json);assert.equal(copy.spell_slots_used_json,before.spell_slots_used_json);
 }
 console.log('PASS Polymorph existing Confusion/Fog: real recurring casts before sheep, idle/replay, reversion retains Confusion, repeat save only at own turn end, restored casting, fog location/time/wind ending and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
