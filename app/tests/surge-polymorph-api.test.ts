import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {projectDruidCharacter} from '../shared/druid-view.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step',genius=false,reroll=false){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:3+(genius?7:0)+(reroll?9:0),max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:genius?18:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},...(genius?[{class_id:'artificer',level:7}]:[]),...(reroll?[{class_id:'fighter',level:9}]:[])],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1',...(genius?['artificer--flash-of-genius--lvl7']:[]),...(reroll?['indomitable-1-use']:[])].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
const choice={componentsAvailable:true,shapechanger:false,rolls:[1]};
async function nextSurge(id:number,percentile:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});
 const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;await act(id,{ability:'wild-surge-roll',id:source,rolls:[percentile]});return source;
}
try{
 const spells=await pending(77),spellCast=await act(spells.id,{ability:'wild-surge-effect',id:spells.source,polymorph:{...choice,rolls:[13]}},200,false),spellEntry=combat(spellCast.after).classState.sorcerer.surge!.polymorphs![0];
 let spellRollId=spellEntry.save!.id;
 const spellInput=(spellId:string,roll:number)=>({ability:'wild-surge-polymorph-save-spell',castId:spellEntry.cast.id,rollId:spellRollId,spellId,caster:`Scene ${spellId} caster`,source:`scene-${spellId}-1`,activeDuringSave:true,concentrationConfirmed:true,resistanceUnused:spellId==='resistance'?true:undefined,roll});
 await act(spells.id,{...spellInput('bless',2),activeDuringSave:false},400);await act(spells.id,spellInput('guidance',2),400);await act(spells.id,spellInput('bless',5),400);
 for(const [spellId,die,total] of [['bless',2,15],['bane',3,12],['resistance',4,16]] as const){
  if(spellId==='bane')await act(spells.id,{...spellInput(spellId,die),caster:'Scene bless caster'},400);
  if(spellId==='resistance')await act(spells.id,{...spellInput(spellId,die),resistanceUnused:undefined},400);
  const previous=spellRollId,adjusted=await act(spells.id,spellInput(spellId,die),200,false),latest=combat(adjusted.after).history[0];
  assert.equal(latest.total,total);assert.equal(latest.adjustmentOf,previous);assert.equal(combat(adjusted.after).classState.polymorph,undefined);assert.equal(adjusted.after.feature_resources_json,spellCast.after.feature_resources_json);
  spellRollId=latest.id;await act(spells.id,spellInput(spellId,die),400);
 }
 await act(spells.id,{ability:'wild-surge-polymorph-resolve',castId:spellEntry.cast.id,rollId:spellEntry.save!.id},400);
 await act(spells.id,{ability:'wild-surge-polymorph-resolve',castId:spellEntry.cast.id,rollId:spellRollId});
 const settledSpells=combat(await read(spells.id)).classState.sorcerer.surge!.polymorphs![0];assert.equal(settledSpells.outcome,'saved');assert.deepEqual(settledSpells.spellAdjustments!.map(a=>a.adjustment),[2,-3,4]);assert.equal(settledSpells.spellAdjustments![2].sourceEnded,true);
 const nextSpellSource=await nextSurge(spells.id,78),again=await act(spells.id,{ability:'wild-surge-effect',id:nextSpellSource,polymorph:choice},200,false),againEntry=combat(again.after).classState.sorcerer.surge!.polymorphs![0];
 await act(spells.id,{...spellInput('resistance',4),castId:againEntry.cast.id,rollId:againEntry.save!.id},400);
 await act(spells.id,{ability:'wild-surge-polymorph-resolve',castId:againEntry.cast.id,rollId:againEntry.save!.id});
 const waiting=await pending(77),opened=await act(waiting.id,{ability:'wild-surge-effect',id:waiting.source,polymorph:choice},200,false),openCombat=combat(opened.after),openEntry=openCombat.classState.sorcerer.surge!.polymorphs![0];
 assert.equal(openEntry.outcome,'pending-save');assert.equal(openCombat.classState.polymorph,undefined);assert.equal(projectDruidCharacter(opened.after).current_hp,21);
 assert.equal((await req(`/characters/${waiting.id}/actions`,'POST',opened.command)).status,200,'casting replay does not resolve the save');
 await act(waiting.id,{ability:'next-turn'},400);await act(waiting.id,{ability:'receive-damage',amount:3},400);await act(waiting.id,{ability:'roll-saving-throw',save:'wis',rolls:[20]},400);
 assert.equal((await req(`/characters/${waiting.id}/actions`,'POST',{type:'shortRest'})).status,400);
 assert.equal((await req(`/characters/${waiting.id}`,'PUT',{combat_state_json:JSON.stringify({...openCombat,history:[]}),current_hp:1})).status,400,'generic edits cannot discard the pending roll or alter its original body');
 assert.equal((await read(waiting.id)).current_hp,21);
 await act(waiting.id,{ability:'wild-surge-polymorph-resolve',castId:openEntry.cast.id,rollId:crypto.randomUUID()},400);
 const waitingExport=await(await req(`/characters/${waiting.id}/export`)).json(),waitingImport=await(await req('/characters/import','POST',waitingExport)).json();ids.push(waitingImport.id);
 assert.equal(combat(waitingImport).classState.sorcerer.surge!.polymorphs![0].outcome,'pending-save');
 await act(waitingImport.id,{ability:'wild-surge-polymorph-resolve',castId:openEntry.cast.id,rollId:openEntry.save!.id});assert(combat(await read(waitingImport.id)).classState.polymorph);
 const finalized=await act(waiting.id,{ability:'wild-surge-polymorph-resolve',castId:openEntry.cast.id,rollId:openEntry.save!.id});assert.equal((await req(`/characters/${waiting.id}/actions`,'POST',finalized.command)).status,200);
 await act(waiting.id,{ability:'wild-surge-polymorph-resolve',castId:openEntry.cast.id,rollId:openEntry.save!.id},400);
 const genius=await pending(77,'misty-step',true),geniusCast=await act(genius.id,{ability:'wild-surge-effect',id:genius.source,polymorph:{...choice,rolls:[13]}},200,false),geniusEntry=combat(geniusCast.after).classState.sorcerer.surge!.polymorphs![0];
 assert(geniusEntry.save!.total<geniusEntry.dc);
 const adjusted=await act(genius.id,{ability:'flash-of-genius-after',stillResolving:true,source:{kind:'save',rollId:geniusEntry.save!.id}},200,false),adjustment=combat(adjusted.after).history[0];
 assert.equal(adjustment.total,17);assert.equal(combat(adjusted.after).classState.polymorph,undefined);assert.equal(combat(adjusted.after).classState.reactionUsed,true);assert.equal(combat(adjusted.after).classState.artificer.geniusUsed,1);
 await act(genius.id,{ability:'wild-surge-polymorph-resolve',castId:geniusEntry.cast.id,rollId:geniusEntry.save!.id},400);
 await act(genius.id,{ability:'wild-surge-polymorph-resolve',castId:geniusEntry.cast.id,rollId:adjustment.id});assert.equal(combat(await read(genius.id)).classState.sorcerer.surge!.polymorphs![0].outcome,'saved');
 for(const geniusFirst of [false,true]){
  const fighter=await pending(77,'misty-step',true,true);const start=await act(fighter.id,{ability:'wild-surge-effect',id:fighter.source,polymorph:choice},200,false);const entry=combat(start.after).classState.sorcerer.surge!.polymorphs![0];let rollId=entry.save!.id;
  if(geniusFirst){const added=await act(fighter.id,{ability:'flash-of-genius-after',stillResolving:true,source:{kind:'save',rollId}},200,false);rollId=combat(added.after).history[0].id;}
  const rerolled=await act(fighter.id,{ability:'indomitable',save:'wis',failedSave:true,sourceRollId:rollId,roll:13},200,false);rollId=combat(rerolled.after).history[0].id;
  if(!geniusFirst){const added=await act(fighter.id,{ability:'flash-of-genius-after',stillResolving:true,source:{kind:'save',rollId}},200,false);rollId=combat(added.after).history[0].id;}
  assert.equal(combat(await read(fighter.id)).history[0].total,17);assert.equal(JSON.parse((await read(fighter.id)).feature_resources_json)['rule:fighter:indomitable'].used,1);
  await act(fighter.id,{ability:'wild-surge-polymorph-resolve',castId:entry.cast.id,rollId},200,false);assert.equal(combat(await read(fighter.id)).classState.sorcerer.surge!.polymorphs![0].outcome,17>=entry.dc?'saved':'transformed');
 }
 for(const percentile of [77,78]){
  const {id,source}=await pending(percentile),selection={ability:'wild-surge-effect',id:source,polymorph:choice};
  await act(id,{...selection,polymorph:undefined},400);await act(id,{...selection,polymorph:{...choice,componentsAvailable:false}},400);
  const before=await read(id),result=await act(id,selection),state=combat(result.after),record=state.classState.sorcerer.surge!.polymorphs![0];
  assert.equal(record.componentsAvailable,true);assert.equal(record.cast.castLevel,4);assert.equal(record.cast.pool,null);assert.equal(record.cast.effective.concentration,false);assert.equal(record.dc,14);assert.equal(record.save!.total,1);assert.equal(record.outcome,'transformed');assert.equal(state.classState.polymorph!.currentHp,3);assert.equal(state.classState.polymorph!.remainingSeconds,3600);
  assert.equal(result.after.current_hp,21);assert.equal(projectDruidCharacter(result.after).current_hp,3);assert.equal(result.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(result.after.feature_resources_json,before.feature_resources_json);assert.deepEqual(state.classState.attacks,combat(before).classState.attacks);
  assert.equal((await req(`/characters/${id}/actions`,'POST',result.command)).status,200);await act(id,selection,400);
  const exported=await(await req(`/characters/${id}/export`)).json(),imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);assert.deepEqual(combat(imported).classState.polymorph,state.classState.polymorph);
  await act(id,{ability:'start-attack-action',actionAvailable:true},400);
  await act(id,{ability:'weapon-roll',weaponId:'unarmed-strike',kind:'attack',options:{},context:{}},400);
  await act(id,{ability:'custom-preset-attack',presetId:'physical-attack',target:'Dummy'},400);
  await act(id,{ability:'cast-spell',spellId:'fire-bolt'},400);
  await act(id,{ability:'roll-ability-check',attribute:'dex',skill:'sleight-of-hand',rolls:[10]},400);
  const beforeEquipment=await read(id),item=beforeEquipment.inventory[0];assert(item);const equipmentResponse=await req(`/characters/${id}/actions`,'POST',{type:'updateInventory',itemId:item.id,isEquipped:false});assert.equal(equipmentResponse.status,400);assert.equal((await read(id)).revision,beforeEquipment.revision);assert.equal((await read(id)).inventory[0].is_equipped,item.is_equipped);
  await act(id,{ability:'roll-ability-check',attribute:'wis',skill:'perception',rolls:[10]});
  await act(id,{ability:'roll-saving-throw',save:'cha',rolls:[10]});assert.equal(combat(await read(id)).history[0].total,7);
  if(percentile===77){await act(id,{ability:'wild-surge-polymorph-dispelled',castId:record.cast.id,dispelResolved:true});await act(id,{ability:'wild-surge-polymorph-dispelled',castId:record.cast.id,dispelResolved:true},400);}
  else{await act(id,{ability:'wild-surge-time',seconds:3599,elapsedInGame:true});assert.equal(combat(await read(id)).classState.polymorph!.remainingSeconds,1);await act(id,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});}
  assert.equal(combat(await read(id)).classState.polymorph,undefined);assert.equal((await read(id)).current_hp,21);
  assert.equal((await req(`/characters/${id}/actions`,'POST',{type:'updateInventory',itemId:item.id,isEquipped:false})).status,200,'equipment becomes accessible after reversion');
 }
 const saved=await pending(78);await act(saved.id,{ability:'wild-surge-effect',id:saved.source,polymorph:{...choice,rolls:[20]}});assert.equal(combat(await read(saved.id)).classState.sorcerer.surge!.polymorphs![0].outcome,'saved');assert.equal(combat(await read(saved.id)).classState.polymorph,undefined);
 const focused=await pending(77,'invisibility'),focusBefore=combat(await read(focused.id));await act(focused.id,{ability:'wild-surge-effect',id:focused.source,polymorph:choice});const focusAfter=combat(await read(focused.id));assert.equal(focusAfter.concentration,'invisibility');assert.equal(focusAfter.concentrationCastId,focusBefore.concentrationCastId);
 const hurt=await pending(77);await act(hurt.id,{ability:'wild-surge-effect',id:hurt.source,polymorph:choice});await act(hurt.id,{ability:'receive-damage',amount:5});assert.equal((await read(hurt.id)).current_hp,19);assert.equal(combat(await read(hurt.id)).classState.polymorph,undefined);
 const immune=await pending(77);await act(immune.id,{ability:'wild-surge-effect',id:immune.source,polymorph:{componentsAvailable:true,shapechanger:true}});assert.equal(combat(await read(immune.id)).classState.sorcerer.surge!.polymorphs![0].save,null);
 const tides=await pending(77);await act(tides.id,{ability:'tides-of-chaos',kind:'save'});await act(tides.id,{ability:'wild-surge-effect',id:tides.source,polymorph:{...choice,rolls:[1]}},400);await act(tides.id,{ability:'wild-surge-effect',id:tides.source,polymorph:{...choice,rolls:[1,2]}});const tideState=combat(await read(tides.id));assert.equal(tideState.classState.sorcerer.surge!.polymorphs![0].save!.mode,'advantage');assert.equal(tideState.classState.sorcerer.tides!.used,true);
 for(const advantage of [false,true]){
  const first=await pending(advantage?22:21);await act(first.id,{ability:'wild-surge-effect',id:first.source});const source=await nextSurge(first.id,77);
  assert(combat(await read(first.id)).classState.sorcerer.surge!.nextSave!.seconds>0,'Misty Step does not consume the next saving-throw spell effect');
  if(advantage)await act(first.id,{ability:'tides-of-chaos',kind:'save'});
  await act(first.id,{ability:'wild-surge-effect',id:source,polymorph:{...choice,rolls:advantage?[3,18]:[3]}},400);
  await act(first.id,{ability:'wild-surge-effect',id:source,polymorph:{...choice,rolls:advantage?[18]:[3,18]}});
  const after=combat(await read(first.id)),entry=after.classState.sorcerer.surge!.polymorphs![0];assert.equal(entry.cast.surgeSaveId,first.source);assert.equal(entry.save!.mode,advantage?'normal':'disadvantage');assert.equal(entry.save!.total,advantage?18:3);assert.equal(entry.outcome,advantage?'saved':'transformed');assert.equal(after.classState.sorcerer.surge!.nextSave!.seconds,0);if(advantage)assert.equal(after.classState.sorcerer.tides!.used,true);
 }
 const expired=await pending(21);await act(expired.id,{ability:'wild-surge-effect',id:expired.source});await act(expired.id,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});const expiredSource=await nextSurge(expired.id,77);await act(expired.id,{ability:'wild-surge-effect',id:expiredSource,polymorph:{...choice,rolls:[18]}});const expiredCast=combat(await read(expired.id)).classState.sorcerer.surge!.polymorphs![0];assert.equal(expiredCast.cast.surgeSaveId,undefined);assert.equal(expiredCast.save!.mode,'normal');
 const recurring=await pending(1);await act(recurring.id,{ability:'wild-surge-effect',id:recurring.source});const sheepSource=await nextSurge(recurring.id,77);await act(recurring.id,{ability:'wild-surge-effect',id:sheepSource,polymorph:choice});await act(recurring.id,{ability:'next-turn'});await act(recurring.id,{ability:'start-own-turn'});const recurringRecord=combat(await read(recurring.id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(recurringRecord);await act(recurring.id,{ability:'wild-surge-roll',id:recurringRecord.id,rolls:[7]});await act(recurring.id,{ability:'wild-surge-effect',id:recurringRecord.id},400);
 console.log('PASS Surge Polymorph API: both results, fixed casting, own save, Tides, immunity, form life, replay/import, dispel and expiry');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
