import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeHaste,hasteLethargy} from '../shared/haste-state.js';
import {bardCombatStats} from '../shared/bard-weapons.js';
import {activeConditions} from '../shared/conditions.js';
import {movementSpeeds} from '../shared/movement-speeds.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','current_hp','life_status','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const move=(feet:number,locomotion='walk',difficult=false)=>({ability:'ordinary-move',feet,locomotion,difficult,route:'Across the courtyard',pathConfirmed:true});
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const receive={ability:'haste-receive',caster:'Scene caster',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true};
const utility=(action:string)=>({ability:'haste-utility',action,note:'Legal scene action resolved',legalActionResolved:true,notMagicItemActivation:true});
try{
 const id=await create(5,{_features:[]}),before=await read(id),baseAc=bardCombatStats(before,combat(before)).armorClass!;
 await act(id,{ability:'start-attack-action',source:'haste',actionAvailable:true},400);await act(id,{...receive,willingSelfAndSpellResolved:false},400);
 const buff=await act(id,receive);assert.equal(movementSpeeds(buff.after,combat(buff.after)).walk,60);assert.equal(bardCombatStats(buff.after,combat(buff.after)).armorClass,baseAc+2);
 await act(id,{ability:'roll-saving-throw',save:'dex',rolls:[10]},400);await act(id,{ability:'roll-saving-throw',save:'dex',rolls:[10,15]});
 await act(id,{ability:'roll-saving-throw',save:'dex',saveMode:'disadvantage',rolls:[10]});
 await act(id,{ability:'longstrider-receive',caster:'Druid',remainingSeconds:3600,selfTargetAndSpellResolved:true});assert.equal(movementSpeeds(await read(id),combat(await read(id))).walk,80);
 await act(id,receive);assert.equal(movementSpeeds(await read(id),combat(await read(id))).walk,80,'Haste does not stack');
 for(const action of ['dash','disengage','hide','object']){
  const subject=await create(3,{_features:[]});await act(subject,utility(action),400);await act(subject,receive);
  await act(subject,{...utility(action),notMagicItemActivation:false},400);await act(subject,utility('cast-spell'),400);
  const used=await act(subject,utility(action));assert.equal(combat(used.after).classState.attacks.hasteUsed,true);assert.equal(combat(used.after).classState.attacks.normalUsed,false);assert.equal(combat(used.after).classState.haste![0].lastAction!.action,action);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',used.command)).status,200);await act(subject,utility(action),400);
  if(action==='dash'){assert.equal(combat(used.after).classState.movement!.dashes.length,1);await act(subject,move(120));await act(subject,move(1),400);}
 }
 const mage=await create(5,{_features:[],_spells:['haste','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer',is_prepared:1}))});
 await act(mage,{ability:'cast-spell',spellId:'haste',pool:'regular',slotLevel:3});const castId=combat(await read(mage)).classState.spellCasts[0].id;await act(mage,{...receive,castId});await turn(mage);
 await act(mage,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});const current=await read(mage);let state=combat(current);assert.equal(hasteLethargy(state),true);assert.equal(activeHaste(state),false);assert.equal(state.concentration,'invisibility');assert.equal(activeConditions(current,state).has('incapacitated'),false);
 await act(mage,move(1),400);await act(mage,{ability:'cast-spell',spellId:'fire-bolt'},400);await act(mage,{ability:'roll-saving-throw',save:'dex',rolls:[10]});
 await act(mage,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1});assert.equal(combat(await read(mage)).concentration,'invisibility');
 await act(mage,{ability:'next-turn'});assert.equal(hasteLethargy(combat(await read(mage))),true);await act(mage,{ability:'start-own-turn'});await act(mage,{ability:'ordinary-dash'},400);
 await act(mage,{ability:'next-turn'});assert.equal(hasteLethargy(combat(await read(mage))),false);await act(mage,{ability:'start-own-turn'});await act(mage,{ability:'cast-spell',spellId:'fire-bolt'});
 const attacker=await create(5,{_features:[],_inventory:[{equipment_id:'rapier',quantity:1,is_equipped:1}],weapon_prof_json:'["martial"]'});await act(attacker,receive);await act(attacker,{ability:'start-attack-action',source:'haste',actionAvailable:true});state=combat(await read(attacker));assert.equal(state.classState.attacks.action!.strikes.length,1);
 const strike={ability:'sequence-strike',source:'action',sequenceId:state.classState.attacks.action!.id,index:0,weaponId:'rapier',kind:'attack',hit:true,options:{}};
 await act(attacker,{...strike,rolls:[10]});state=combat(await read(attacker));assert.ok(state.classState.attacks.action!.strikes[0].attackId);await act(attacker,{ability:'haste-end',id:state.classState.haste![0].id,reason:'dispelled',resolvedAtTable:true});
 await act(attacker,{...strike,kind:'damage'});assert.ok(combat(await read(attacker)).classState.attacks.action!.strikes[0].damageId);await act(attacker,{ability:'start-attack-action',source:'normal',actionAvailable:true},400);
 const copy=await create(5,{combat_state_json:(await read(attacker)).combat_state_json});assert.equal(hasteLethargy(combat(await read(copy))),true);await act(copy,{ability:'haste-time',seconds:12,elapsedInGame:true});assert.equal(hasteLethargy(combat(await read(copy))),false);
 const lifted=await create(5);await act(lifted,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});const trigger=combat(await read(lifted)).classState.sorcerer.surge!.window!.castId;await act(lifted,{ability:'wild-magic-surge',castId:trigger,reason:'check',dmRequires:true,roll:1});const surgeId=combat(await read(lifted)).classState.sorcerer.surge!.records[0].id;
 await act(lifted,{ability:'wild-surge-roll',id:surgeId,rolls:[45]});await act(lifted,{ability:'wild-surge-effect',id:surgeId,levitate:{weight:100,rise:20,location:'Tower wall',spaceConfirmed:true}});await act(lifted,receive);
 const aerialId=combat(await read(lifted)).classState.sorcerer.surge!.aerial![0].cast.id,vertical={ability:'wild-surge-levitate-move',castId:aerialId,delta:20,location:'Higher on wall',movementAvailable:true,pathClear:true};
 await act(lifted,{...vertical,delta:21},400);await act(lifted,vertical);await act(lifted,utility('dash'));await act(lifted,{...vertical,delta:1},400);
 const support={ability:'wild-surge-levitate-support',castId:aerialId,feet:50,location:'Along fixed wall',fixedSupport:true,movementAvailable:true,pathClear:true};await act(lifted,{...support,fixedSupport:false},400);await act(lifted,support);assert.equal(combat(await read(lifted)).classState.movement!.spent,120);await act(lifted,{...support,feet:1},400);
 await act(lifted,{ability:'haste-end',id:combat(await read(lifted)).classState.haste![0].id,reason:'dispelled',resolvedAtTable:true});assert.equal(combat(await read(lifted)).classState.movement!.spent,120);await act(lifted,{...support,feet:1},400);
 const druid=await create(6,{class_id:'druid',subclass_id:'moon',_classes:[{class_id:'druid',subclass_id:'moon',level:6}],_features:[{feature_id:'wild-shape-cr-1-4-or-below-no-flying-or-swim-speed',name:'Wild Shape'}]});
 await act(druid,{ability:'wild-shape',formId:'wolf',timing:'action',seen:true,mergeEquipment:true});await turn(druid);await act(druid,receive);const buffId=combat(await read(druid)).classState.haste![0].id;
 await act(druid,{ability:'haste-end',id:buffId,reason:'dispelled',resolvedAtTable:true});await act(druid,{ability:'end-wild-shape'},400);
 const shape=combat(await read(druid)).classState.druid.shape!,bite=shape.form.actions.find(a=>a.nameEn==='Bite')!;
 await act(druid,{ability:'wild-shape-roll',shapeId:shape.id,actionId:bite.id,kind:'attack',target:'Guard',rolls:[10]},400);
 await turn(druid);await act(druid,{ability:'end-wild-shape'},400);await act(druid,{ability:'next-turn'});await act(druid,{ability:'start-own-turn'});await act(druid,{ability:'end-wild-shape'});assert.equal(combat(await read(druid)).classState.druid.shape,null);
 const angel=await create(14,{subclass_id:'divine-soul',_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:14}],_features:['divine-soul--otherworldly-wings--lvl14','divine-soul--option--good'].map(feature_id=>({feature_id,name:feature_id}))});
 await act(angel,{ability:'otherworldly-wings',manifest:true,bonusAvailable:true});await act(angel,{ability:'longstrider-receive',caster:'Druid',remainingSeconds:3600,selfTargetAndSpellResolved:true});await act(angel,receive);assert.equal(movementSpeeds(await read(angel),combat(await read(angel))).fly,80);
 await act(angel,move(80,'fly'));await act(angel,move(1,'fly'),400);await act(angel,{ability:'haste-end',id:combat(await read(angel)).classState.haste![0].id,reason:'dispelled',resolvedAtTable:true});assert.equal(movementSpeeds(await read(angel),combat(await read(angel))).fly,0);await act(angel,move(1,'fly'),400);
 await act(angel,{ability:'haste-time',seconds:12,elapsedInGame:true});assert.equal(movementSpeeds(await read(angel),combat(await read(angel))).fly,40);await act(angel,move(1,'fly'),400);await turn(angel);await act(angel,move(40,'fly'));
 console.log('PASS Haste API: speed/AC/save benefits, Longstrider, source requirement, all utility action costs, concentration, lethargy, reaction/save legality, paid damage and persistence');
}finally{for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
