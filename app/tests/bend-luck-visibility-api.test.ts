import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeSurgeFog} from '../shared/surge-visibility.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:6,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:6}],_features:['font-of-magic','wild-magic--bend-luck--lvl6','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
async function area(percentile:number){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const a=await recurring(id,percentile);await act(id,{ability:'wild-surge-effect',id:a,area:{location:'Courtyard'}});return id;}
try{
 const id=await area(63),sourceId=await recurring(id,3);await act(id,{ability:'wild-surge-effect',id:sourceId});
 const current=await read(id),fog=activeSurgeFog(combat(current));
 const visual={observerId:id,revision:current.revision,target:'Guard',targetInvisible:true,otherObstruction:false,surgeSightSourceId:sourceId,fog:fog.map(f=>({...f,relation:'clear'}))};
 const use={ability:'bend-luck',target:'Guard',kind:'attack',original:10,direction:'bonus',otherVisibleCreature:true,beforeEffects:true,roll:2,surgeSight:{sourceId,lineOfSight:true}};
 await act(id,use,400);
 for(const relation of ['unknown','crosses','observer-inside','target-inside'])await act(id,{...use,visual:{...visual,fog:visual.fog.map(f=>({...f,relation}))}},400);
 for(const patch of [{revision:current.revision-1},{observerId:id+1},{target:'Other'},{fog:[]},{otherObstruction:true},{surgeSightSourceId:crypto.randomUUID()}])await act(id,{...use,visual:{...visual,...patch}},400);
 await act(id,{...use,surgeSight:undefined,visual},400);
 const success=await act(id,{...use,visual});
 const luck=combat(success.after).classState.sorcerer.bendLuck![0];assert.deepEqual(luck.visual,visual);assert.equal(luck.total,12);assert.equal(combat(success.after).classState.reactionUsed,true);
 const spent=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
 assert.equal(spent(success.after),spent(current)+2);
 assert.equal((await req(`/characters/${id}/actions`,'POST',success.command)).status,200);assert.equal(spent(await read(id)),spent(success.after));
 await act(id,{ability:'wild-surge-area-ended',castId:fog[0].castId,reason:'wind',windMph:10,note:'Wind dispersed cloud',resolvedAtTable:true});
 await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});
 await act(id,{ability:'bend-luck-applied',id:luck.id,appliedToRoll:true});assert.deepEqual(combat(await read(id)).classState.sorcerer.bendLuck![0].visual,visual);
 const doc=await(await req(`/characters/${id}/export`)).json(),imp=await req('/characters/import','POST',doc);await assertHttpStatus(imp, 201);const imported=await imp.json();ids.push(imported.id);assert.deepEqual(combat(imported).classState.sorcerer.bendLuck![0].visual,visual);
 const linkedSource=await area(64),targetPending=await pending(77);await act(targetPending.id,{ability:'wild-surge-effect',id:targetPending.source,polymorph:{componentsAvailable:true,shapechanger:false,rolls:[10]}},200,false);
 const targetRecord=await read(targetPending.id),sourceRecord=await read(linkedSource),poly=combat(targetRecord).classState.sorcerer.surge!.polymorphs![0],roll=combat(targetRecord).history.find(r=>r.id===poly.save!.id)!;assert(roll);
 const linkedVisual={observerId:linkedSource,revision:sourceRecord.revision,target:targetRecord.name,targetInvisible:false,otherObstruction:false,fog:activeSurgeFog(combat(sourceRecord)).map(f=>({...f,relation:'clear'}))};
 const linked={...use,surgeSight:undefined,target:targetRecord.name,kind:'saving-throw',original:roll.total,targetSave:{characterId:targetRecord.id,revision:targetRecord.revision,castId:poly.cast.id,rollId:roll.id},visual:linkedVisual};
 await act(linkedSource,{...linked,visual:{...linkedVisual,fog:linkedVisual.fog.map(f=>({...f,relation:'crosses'}))}},400);assert.equal((await read(targetRecord.id)).revision,targetRecord.revision);
 const linkedResult=await act(linkedSource,linked);assert.equal(spent(linkedResult.after),2);assert.equal(combat(linkedResult.after).classState.sorcerer.bendLuck![0].applied,true);assert.deepEqual(combat(linkedResult.after).classState.sorcerer.bendLuck![0].visual,linkedVisual);assert.equal(combat(await read(targetRecord.id)).history[0].total,roll.total+2);
 console.log('PASS Bend Luck actual fog visibility: rejects missing/blocked/stale/mismatched evidence without spending, verified use, replay, historical receipt after fog/sight ends and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
