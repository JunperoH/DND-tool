import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeSurgeFog,checkSurgeVisualTarget} from '../shared/surge-visibility.js';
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
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
async function area(percentile:number){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const a=await recurring(id,percentile);await act(id,{ability:'wild-surge-effect',id:a,area:{location:'Courtyard'}});return id;}
try{
 const id=await area(63);const sightSource=await recurring(id,3);await act(id,{ability:'wild-surge-effect',id:sightSource});
 let current=await read(id);
 const evidence=()=>({observerId:id,revision:current.revision,target:'Ally',targetInvisible:true,otherObstruction:false,surgeSightSourceId:sightSource,fog:activeSurgeFog(combat(current)).map(f=>({...f,relation:'clear'}))});
 const check=(input:unknown)=>checkSurgeVisualTarget(current,combat(current),input,'Ally');
 const reject=(input:unknown,issue:string)=>assert.deepEqual(check(input),{visible:false,issue});
 const before=JSON.stringify(current);assert.equal(check(evidence()).visible,true);assert.equal(JSON.stringify(current),before);
 reject(undefined,'invalid-evidence');reject({...evidence(),targetInvisible:undefined},'invalid-evidence');reject({...evidence(),unverified:true},'invalid-evidence');
 assert.deepEqual(checkSurgeVisualTarget({...current,revision:undefined},combat(current),evidence(),'Ally'),{visible:false,issue:'stale-evidence'});
 const overlapping=combat(current),fogCopy=structuredClone(overlapping.classState.sorcerer.surge!.areas![0]);fogCopy.cast.id=crypto.randomUUID();overlapping.classState.sorcerer.surge!.areas!.push(fogCopy);
 assert.deepEqual(checkSurgeVisualTarget(current,overlapping,evidence(),'Ally'),{visible:false,issue:'fog-evidence'});
 const both={...evidence(),fog:activeSurgeFog(overlapping).map(f=>({...f,relation:'clear'}))};assert.equal(checkSurgeVisualTarget(current,overlapping,both,'Ally').visible,true);
 assert.deepEqual(checkSurgeVisualTarget(current,overlapping,{...both,fog:both.fog.map((f,i)=>({...f,relation:i?'crosses':'clear'}))},'Ally'),{visible:false,issue:'obscured'});
 reject({...evidence(),observerId:id+1},'wrong-observer');reject({...evidence(),revision:current.revision-1},'stale-evidence');reject({...evidence(),target:'Someone else'},'wrong-target');
 reject({...evidence(),fog:[]},'fog-evidence');reject({...evidence(),fog:[...evidence().fog,...evidence().fog]},'fog-evidence');reject({...evidence(),fog:[{...evidence().fog[0],castId:crypto.randomUUID()}]},'fog-evidence');reject({...evidence(),fog:[{...evidence().fog[0],location:'Different courtyard'}]},'fog-evidence');
 for(const relation of ['observer-inside','target-inside','crosses','unknown'])reject({...evidence(),fog:[{...evidence().fog[0],relation}]},'obscured');
 reject({...evidence(),otherObstruction:true},'obscured');reject({...evidence(),surgeSightSourceId:undefined},'invisible');reject({...evidence(),surgeSightSourceId:crypto.randomUUID()},'sight-source');
 const stale=evidence(),sheep=await recurring(id,77);await act(id,{ability:'wild-surge-effect',id:sheep,polymorph:choice});current=await read(id);reject(stale,'stale-evidence');assert.equal(check(evidence()).visible,true,'external surge sight persists in sheep');
 await act(id,{ability:'apply-self-effect',name:'Blind',kind:'other',conditions:['blinded']});current=await read(id);reject(evidence(),'cannot-see');await act(id,{ability:'end-self-effect',effectId:combat(current).selfEffects.find(e=>e.name==='Blind')!.id});current=await read(id);
 const oldFog=evidence();await act(id,{ability:'wild-surge-area-ended',castId:evidence().fog[0].castId,reason:'wind',windMph:10,note:'Wind dispersed cloud',resolvedAtTable:true});current=await read(id);reject({...oldFog,revision:current.revision},'fog-evidence');assert.equal(check(evidence()).visible,true);
 await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});current=await read(id);reject(evidence(),'sight-source');assert.equal(check({...evidence(),targetInvisible:false,surgeSightSourceId:undefined}).visible,true);
 console.log('PASS visual evidence core with isolated actual surge fixtures: identity/revision/target binding, complete fog sources, unknown/blocked rays, invisibility source, sheep, blindness, fog ending and sight expiry; no target command integration claimed');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
