import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {projectDruidCharacter} from '../shared/druid-view.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:3,max_hp:30,current_hp:21,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
const choice={componentsAvailable:true,shapechanger:false,rolls:[1]};
async function nextSurge(id:number,percentile:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});
 const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;await act(id,{ability:'wild-surge-roll',id:source,rolls:[percentile]});return source;
}
try{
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
