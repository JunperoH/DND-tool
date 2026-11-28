import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeSurgeFog} from '../shared/surge-visibility.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:6,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:6}],_features:['font-of-magic','metamagic-1','metamagic-twinned-spell','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_rule_choices:[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:'metamagic-twinned-spell',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}],_spells:['hold-person','misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);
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
 const evidence=async(target:string)=>{const c=await read(id);return {observerId:id,revision:c.revision,target,targetInvisible:true,otherObstruction:false,surgeSightSourceId:sourceId,fog:activeSurgeFog(combat(c)).map(f=>({...f,relation:'clear'}))};};
 const cast={ability:'cast-spell',spellId:'hold-person',pool:'regular',slotLevel:2};
 const targets=(visual?:unknown)=>({...cast,targets:{targets:[{name:'Guard',metamagic:false,surgeSight:{sourceId,lineOfSight:true,visual}}],eligibleTargets:true}});
 await act(id,targets(),400);let visual=await evidence('Guard');
 for(const patch of [{target:'Wrong'},{revision:visual.revision-1},{otherObstruction:true},{fog:[]},{surgeSightSourceId:crypto.randomUUID()},{targetInvisible:false}])await act(id,targets({...visual,...patch}),400);
 for(const relation of ['unknown','observer-inside','target-inside','crosses'])await act(id,targets({...visual,fog:visual.fog.map(f=>({...f,relation}))}),400);
 const first=await act(id,targets(visual)),firstSession=combat(first.after).classState.spellSaves.find(s=>s.cast.spellId==='hold-person')!;assert.deepEqual(firstSession.targets[0].surgeVisual,visual);
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 visual=await evidence('First');const secondVisual=await evidence('Second');
 const twin=(firstProof:unknown,secondProof:unknown)=>({...cast,metamagic:'twinned',twin:{targets:['First','Second'],eligibleCreatures:true,surgeSight:[{sourceId,lineOfSight:true,visual:firstProof},{sourceId,lineOfSight:true,visual:secondProof}]}});
 await act(id,twin(visual,undefined),400);await act(id,twin(visual,visual),400);await act(id,twin(visual,{...secondVisual,fog:secondVisual.fog.map(f=>({...f,relation:'crosses'}))}),400);
 const before=await read(id),result=await act(id,twin(visual,secondVisual)),saved=combat(result.after).classState.spellCasts[0];assert.deepEqual(saved.twinVisual,[visual,secondVisual]);assert.equal(JSON.parse(result.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,JSON.parse(before.feature_resources_json)['rule:sorcerer:font-of-magic'].used+2);
 const session=combat(result.after).classState.spellSaves.find(s=>s.cast.id===saved.id)!;assert.deepEqual(session.targets.map(t=>t.surgeVisual),[visual,secondVisual]);
 assert.equal((await req(`/characters/${id}/actions`,'POST',result.command)).status,200);assert.equal((await read(id)).spell_slots_used_json,result.after.spell_slots_used_json);
 await act(id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await act(id,{ability:'spell-target-save',castId:firstSession.cast.id,index:0,number:1,saveAbility:'wis',result:'passed'});
 await act(id,{ability:'spell-target-save',castId:saved.id,index:1,number:1,saveAbility:'wis',result:'failed'});assert.deepEqual(combat(await read(id)).classState.spellSaves.find(s=>s.cast.id===saved.id)!.targets.map(t=>t.surgeVisual),[visual,secondVisual]);
 const doc=await(await req(`/characters/${id}/export`)).json(),response=await req('/characters/import','POST',doc);assert.equal(response.status,201,await response.clone().text());const imported=await response.json();ids.push(imported.id);assert.deepEqual(combat(imported).classState.spellCasts[0].twinVisual,[visual,secondVisual]);
 console.log('PASS actual spell and twin 03 fog targets: independent evidence, rollback before slots/SP, receipts, replay, later saves after sight expiry and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
