import { assertHttpStatus } from './http-test-response.js';
import {DRUID_FEATURES as F} from '../shared/wild-shape-forms.js';
import {projectDruidCharacter} from '../shared/druid-view.js';
import {effectiveCreatureSize} from '../shared/creature-size.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield','dimension-door','invisibility'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



async function sheep(){
 const id=await create(3,{name:'Companion',_rule_choices:[{choice_id:'variant-human-feat',option_type:'feat',option_id:'war-caster',owner_type:'race',owner_id:'human',level:1}]});await act(id,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});
 const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[77]});await act(id,{ability:'wild-surge-effect',id:source,polymorph:{componentsAvailable:true,shapechanger:false,rolls:[1]}});
 const pending=combat(await read(id)).classState.sorcerer.surge!.polymorphs![0];await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id});return id;
}
async function wolf(){
 const id=await create(5,{name:'Companion',_rule_choices:[{choice_id:'variant-human-feat',option_type:'feat',option_id:'war-caster',owner_type:'race',owner_id:'human',level:1}],spell_slots_total_json:'[4,3,2]',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},{class_id:'druid',subclass_id:'moon',level:2}],_features:[F.wildShape,F.circleForms,F.combatWildShape].map(feature_id=>({feature_id,name:feature_id}))});
 await act(id,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});await act(id,{ability:'wild-shape',formId:'wolf',timing:'bonus',seen:true,mergeEquipment:true});return id;
}
try{
 for(const form of ['sheep','wolf','nested'])for(const failed of [false,true]){
  let target=await (form==='sheep'?sheep():wolf());
  if(form==='nested'){
   const sheepId=await sheep(),exported=await(await req(`/characters/${target}/export`)).json(),body=combat(exported.character);body.classState.polymorph=combat(await read(sheepId)).classState.polymorph;
   exported.character.combat_state_json=JSON.stringify(body);const imported=await(await req('/characters/import','POST',exported)).json();target=imported.id;ids.push(target);
  }
  const before=await read(target),body=combat(before),view=projectDruidCharacter(before),size=form==='wolf'?'Medium':'Small';assert.equal(effectiveCreatureSize(view,body),size);assert.equal(view.derived!.snapshot.carryingCapacity,180);
  const caster=await create(7);const cast=await act(caster,{ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Form landing',feet:50,destinationPlane:'Material',destinationMethod:'visualized',destinationOccupied:failed,carriedWeight:0,companion:{name:'Companion',size,feet:5,willing:true,gearWeight:180,carryingCapacity:180},...(failed?{failureDice:[6,6,6,6]}:{})}});
  const selection={ability:'dimension-door-companion',casterId:caster,casterRevision:cast.after.revision,castId:combat(cast.after).classState.spellCasts[0].id,plane:'Material',confirmed:true};
  const done=await act(target,selection),after=combat(done.after);assert.equal(after.classState.dimensionDoorArrivals![0].resolution.damage,failed?24:0);assert.equal(after.concentration,'invisibility');assert.equal(after.concentrationCastId,body.concentrationCastId);
  if(failed){assert.equal(after.classState.polymorph,undefined);assert.equal(after.classState.druid.shape,null);assert.equal(done.after.current_hp,100-(form==='sheep'?21:form==='wolf'?13:10));assert.equal(after.classState.concentrationChecks.length,1);assert.equal(after.classState.concentrationChecks[0].dc,12);assert.equal(after.classState.concentrationChecks[0].spell,true);
   await act(target,{ability:'roll-concentration-save',checkId:after.classState.concentrationChecks[0].id,mode:'normal',rolls:[1,20]});const checked=combat(await read(target)).classState.concentrationChecks[0];assert.equal(checked.result!.mode,'advantage');assert.equal(checked.status,'passed');}
  else{assert.deepEqual(after.classState.polymorph,body.classState.polymorph);assert.deepEqual(after.classState.druid.shape,body.classState.druid.shape);assert.equal(after.classState.sorcerer.surge!.planarPosition!.location,'Form landing');assert.equal(done.after.current_hp,100);}
  assert.equal((await req(`/characters/${target}/actions`,'POST',done.command)).status,200);assert.equal((await read(target)).current_hp,done.after.current_hp);assert.equal(combat(await read(caster)).classState.spellCasts[0].dimensionDoor!.companionPending,false);
 }
 console.log('PASS Dimension Door form companions: actual sheep/Wild Shape, imported nested bodies, current size/capacity, preserved form life on arrival, 24 damage overflow through each pool, original spell concentration, reverted War Caster advantage and replay');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
