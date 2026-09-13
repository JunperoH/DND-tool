import {activeConditions} from '../shared/conditions.js';
import {DRUID_FEATURES as F} from '../shared/wild-shape-forms.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:3,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
const choice={componentsAvailable:true,shapechanger:false,rolls:[1]};
async function sheep(){const p=await pending(77);await act(p.id,{ability:'wild-surge-effect',id:p.source,polymorph:choice});return p.id;}
try{
 const sheepId=await sheep(),grease=await pending(19);await act(grease.id,{ability:'wild-surge-effect',id:grease.source,area:{location:'Courtyard'}});
 const response=await req('/characters','POST',{name:'Covered air Grease',race_id:'human',class_id:'druid',subclass_id:'moon',level:10,max_hp:30,current_hp:21,ability_scores_json:'{"str":10,"dex":10,"con":14,"int":10,"wis":18,"cha":10}',_classes:[{class_id:'druid',subclass_id:'moon',level:10}],_features:[F.wildShape,F.circleForms,F.combatWildShape,F.elementalShape].map(feature_id=>({feature_id,name:feature_id}))});assert.equal(response.status,201);const original=(await response.json()).id;ids.push(original);
 await act(original,{ability:'wild-shape',formId:'air-elemental',timing:'bonus',seen:true,mergeEquipment:true});
 const document=await(await req(`/characters/${original}/export`)).json(),state=combat(document.character),areaState=combat(await read(grease.id));
 state.classState.polymorph=combat(await read(sheepId)).classState.polymorph;state.classState.sorcerer.surge=areaState.classState.sorcerer.surge;state.classState.spellSaves=areaState.classState.spellSaves;document.character.combat_state_json=JSON.stringify(state);
 const imported=await req('/characters/import','POST',document);assert.equal(imported.status,201,await imported.clone().text());const id=(await imported.json()).id;ids.push(id);
 const castId=state.classState.sorcerer.surge!.areas![0].cast.id,selection={ability:'spell-target-save',castId,index:0,number:1,saveAbility:'dex',result:'failed',resolvedWithRequiredMode:true};
 const saved=await act(id,selection),save=combat(saved.after).classState.spellSaves[0].targets[0].saves[0];assert.equal(save.selfConsequence,'prone','current sheep must not inherit covered air elemental prone immunity');assert(activeConditions(saved.after).has('prone'));
 assert.equal((await req(`/characters/${id}/actions`,'POST',saved.command)).status,200);assert.equal(combat(await read(id)).selfEffects.filter(e=>e.conditions.includes('prone')).length,1);
 await act(id,{ability:'spell-save-applied',castId,index:0,saveId:save.id});
 await act(id,{ability:'wild-surge-polymorph-dispelled',castId:state.classState.polymorph!.id,dispelResolved:true});assert(!activeConditions(await read(id)).has('prone'));
 await act(id,{ability:'spell-grease-position',castId,position:'left',positionConfirmed:true});await act(id,{ability:'spell-grease-position',castId,position:'entered',positionConfirmed:true});
 const again=await act(id,{...selection,number:2});assert.equal(combat(again.after).classState.spellSaves[0].targets[0].saves.at(-1)!.selfConsequence,'prone-immune');assert.equal(again.after.current_hp,21);
 console.log('PASS Polymorph Grease: pending actual surge save over imported sheep/air, current-body prone immunity, replay, restored elemental next entry save');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
