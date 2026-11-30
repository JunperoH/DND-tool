import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeConditions} from '../shared/conditions.js';
import assert from 'node:assert/strict';
import {movementSpeeds} from '../shared/movement-speeds.js';
import {controllingAerial} from '../shared/surge-aerial-state.js';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number){await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});return surge(await read(id)).window!.castId;}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 const overlap=await create(3);
 async function lift(subject:number,location:string){await act(subject,check(await cast(subject)));const id=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id,rolls:[45]});await act(subject,{ability:'wild-surge-effect',id,levitate:{weight:100,rise:20,location,spaceConfirmed:true}});return surge(await read(subject)).aerial![0].cast.id;}
 for(const passive of [false,true]){
  const surprised=await create(3),aerialId=await lift(surprised,'Tower ledge');await act(surprised,{ability:'roll-initiative',newCombat:true,surprised:true,rolls:[10]});await act(surprised,{ability:'start-own-turn'});
  const vertical={ability:'wild-surge-levitate-move',castId:aerialId,delta:10,location:'Higher',movementAvailable:true,pathClear:true},support={ability:'wild-surge-levitate-support',castId:aerialId,feet:5,location:'Along rail',fixedSupport:true,movementAvailable:true,pathClear:true};
  await act(surprised,vertical,400);await act(surprised,support,400);assert.equal(combat(await read(surprised)).classState.movement?.spent??0,0);
  if(passive){const hp=(await read(surprised)).current_hp;await act(surprised,{ability:'wild-surge-time',seconds:600,elapsedInGame:true});await act(surprised,{ability:'wild-surge-aerial-settled',castId:aerialId,location:'Ground below',gentlyReachedGround:true});assert.equal((await read(surprised)).current_hp,hp);}
  else{await act(surprised,{ability:'next-turn'});await act(surprised,{ability:'start-own-turn'});await act(surprised,vertical);await act(surprised,support);assert.equal(combat(await read(surprised)).classState.movement!.spent,20);}
 }
 const focused=await create(3,{_spells:['invisibility','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});await act(focused,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});const priorFocus=combat(await read(focused)).concentrationCastId;await act(focused,{ability:'next-turn'});await act(focused,{ability:'start-own-turn'});const focusLift=await lift(focused,'Original ledge');assert.equal(combat(await read(focused)).concentrationCastId,priorFocus);assert.equal(combat(await read(focused)).concentration,'invisibility');assert.equal(combat(await read(focused)).classState.movement?.spent??0,0,'initial rise does not spend turn movement');
 const focusMove={ability:'wild-surge-levitate-move',castId:focusLift,delta:1,location:'One foot higher',movementAvailable:true,pathClear:true},focusSupport={ability:'wild-surge-levitate-support',castId:focusLift,feet:1,location:'Along railing',fixedSupport:true,movementAvailable:true,pathClear:true};
 for(const condition of ['grappled','restrained','paralyzed','petrified','stunned','unconscious']){
  const applied=await act(focused,{ability:'apply-self-effect',name:condition,kind:'other',conditions:[condition]}),effect=combat(applied.after).selfEffects.find(e=>e.name===condition)!;
  await act(focused,focusMove,400);await act(focused,focusSupport,400);assert.equal(surge(await read(focused)).aerial![0].seconds,600,'movement restrictions do not end concentration-free Levitate');await act(focused,{ability:'end-self-effect',effectId:effect.id});
 }
 assert.equal(activeConditions(await read(focused),combat(await read(focused))).has('prone'),true,'unconsciousness leaves the character prone after waking');
 for(const condition of ['incapacitated','blinded']){const applied=await act(focused,{ability:'apply-self-effect',name:condition,kind:'other',conditions:[condition]}),effect=combat(applied.after).selfEffects.find(e=>e.name===condition)!;await act(focused,focusMove);await act(focused,focusSupport);await act(focused,{ability:'end-self-effect',effectId:effect.id});}
 assert.equal(combat(await read(focused)).classState.movement!.spent,8,'incapacitated alone and blinded allow movement; supported crawling still costs three feet per foot');
 const older=await lift(overlap,'First height');await act(overlap,{ability:'wild-surge-time',seconds:10,elapsedInGame:true});await act(overlap,{ability:'next-turn'});await act(overlap,{ability:'start-own-turn'});const newer=await lift(overlap,'Second height');
 assert.equal(controllingAerial(combat(await read(overlap)))!.cast.id,newer);
 const timedDoc=await(await req(`/characters/${overlap}/export`)).json(),timed=await(await req('/characters/import','POST',timedDoc)).json();ids.push(timed.id);
 const oldSeconds=surge(timed).aerial!.find(r=>r.cast.id===older)!.seconds;await act(timed.id,{ability:'wild-surge-time',seconds:oldSeconds,elapsedInGame:true});assert.equal(surge(await read(timed.id)).aerial!.find(r=>r.cast.id===older)!.seconds,0);assert.equal(controllingAerial(combat(await read(timed.id)))!.cast.id,newer);
 await act(timed.id,{ability:'wild-surge-aerial-settled',castId:older,location:'Ground',gentlyReachedGround:true},400);
 const shift=(castId:string,delta=10)=>({ability:'wild-surge-levitate-move',castId,delta,location:'Shared position',movementAvailable:true,pathClear:true});
 await act(overlap,shift(older),400);await act(overlap,shift(newer));assert.ok(surge(await read(overlap)).aerial!.every(r=>r.location==='Shared position'));
 await act(overlap,{ability:'wild-surge-aerial-dispelled',castId:newer,dispelResolved:true});assert.equal(controllingAerial(combat(await read(overlap)))!.cast.id,older);
 const landing={ability:'wild-surge-aerial-settled',castId:newer,location:'Courtyard ground',gentlyReachedGround:true};await act(overlap,landing,400);await act(overlap,shift(older,11),400);await act(overlap,shift(older));assert.equal(combat(await read(overlap)).classState.movement!.spent,20);
 const overlapDoc=await(await req(`/characters/${overlap}/export`)).json(),overlapCopy=await(await req('/characters/import','POST',overlapDoc)).json();ids.push(overlapCopy.id);assert.equal(controllingAerial(combat(overlapCopy))!.cast.id,older);await act(overlapCopy.id,landing,400);
 await act(overlap,{ability:'wild-surge-aerial-dispelled',castId:older,dispelResolved:true});const settled=await act(overlap,landing);assert.ok(surge(settled.after).aerial!.every(r=>r.settled?.id===settled.command.requestId&&r.location==='Courtyard ground'));assert.equal((await req(`/characters/${overlap}/actions`,'POST',settled.command)).status,200);await act(overlap,landing,400);
 for(const [roll,weight] of [[45,500],[46,501]]){
  const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const levitate={weight,rise:20,location:'20 ft above bridge',spaceConfirmed:true},selection={ability:'wild-surge-effect',id:source,levitate};
  await act(subject,{...selection,levitate:undefined},400);await act(subject,{...selection,levitate:{...levitate,rise:21}},400);
  const before=await read(subject),result=await act(subject,selection),entry=surge(result.after).aerial![0];
  assert.equal(entry.affected,weight<=500);assert.equal(entry.seconds,weight<=500?600:0);assert.equal(entry.cast.castLevel,2);assert.equal(entry.cast.effective.concentration,false);assert.equal(entry.cast.pool,null);
  assert.equal(result.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(result.after.feature_resources_json,before.feature_resources_json);assert.deepEqual(combat(result.after).classState.attacks,combat(before).classState.attacks);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',result.command)).status,200);await act(subject,selection,400);
  const move={ability:'wild-surge-levitate-move',castId:entry.cast.id,delta:10,location:'30 ft above bridge',movementAvailable:true,pathClear:true};
  if(weight>500){await act(subject,move,400);continue;}
  await act(subject,{ability:'ordinary-move',feet:5,locomotion:'walk',difficult:false,route:'Across bridge',pathConfirmed:true},400);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).aerial,[entry]);
  await act(subject,{...move,delta:0},400);await act(subject,move);await act(subject,{...move,delta:11},400);await act(subject,move);await act(subject,move,400);
  const support={ability:'wild-surge-levitate-support',castId:entry.cast.id,feet:5,location:'Along bridge pillar',fixedSupport:true,movementAvailable:true,pathClear:true};
  await act(subject,{...support,fixedSupport:false},400);await act(subject,support);await act(subject,{...support,feet:1},400);
  await act(subject,{ability:'next-turn'});await act(subject,move,400);await act(subject,{ability:'start-own-turn'});await act(subject,{...move,delta:-20});
  assert.equal(surge(await read(subject)).aerial![0].seconds,594);
  const settle={ability:'wild-surge-aerial-settled',castId:entry.cast.id,location:'Bridge ground',gentlyReachedGround:true};await act(subject,settle,400);
  await act(subject,{ability:'wild-surge-time',seconds:594,elapsedInGame:true});assert.equal(surge(await read(subject)).aerial![0].ended,'expired');await act(subject,move,400);
  const hp=(await read(subject)).current_hp;await act(subject,settle);assert.equal((await read(subject)).current_hp,hp,'Levitate expiry is not falling damage');await act(subject,settle,400);
  await req(`/characters/${imported.id}/actions`,'POST',{type:'takeDamage',amount:100});
  await act(imported.id,{ability:'wild-surge-aerial-dispelled',castId:entry.cast.id,dispelResolved:true});await act(imported.id,settle);
 }
 const shared=await create(3);await act(shared,check(await cast(shared)));const source=surge(await read(shared)).records[0].id;await act(shared,{ability:'wild-surge-roll',id:source,rolls:[45]});await act(shared,{ability:'wild-surge-effect',id:source,levitate:{weight:150,rise:20,location:'Tower',spaceConfirmed:true}});
 const shadowFeatures=['font-of-magic','shadow-magic--umbral-form--lvl18','cunning-action'];const changed=await req(`/characters/${shared}`,'PUT',{class_id:'sorcerer',subclass_id:'shadow-magic',level:20,_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level:18},{class_id:'rogue',level:2}],_features:shadowFeatures.map(feature_id=>({feature_id,name:feature_id,source_type:'class'}))});assert.equal(changed.status,200);
 await act(shared,{ability:'next-turn'});await act(shared,{ability:'start-own-turn'});await act(shared,{ability:'umbral-form',manifest:true});await act(shared,{ability:'next-turn'});await act(shared,{ability:'start-own-turn'});
 const sharedCast=surge(await read(shared)).aerial![0].cast.id,wallMove={ability:'umbral-move',fixedSupport:true,feet:6,route:'Through tower wall',movementAvailable:true,endsInsideObject:false},supported={ability:'wild-surge-levitate-support',castId:sharedCast,feet:6,location:'Tower support',fixedSupport:true,movementAvailable:true,pathClear:true},vertical={ability:'wild-surge-levitate-move',castId:sharedCast,delta:1,location:'Higher',movementAvailable:true,pathClear:true};
 await act(shared,{ability:'roll-initiative',newCombat:true,surprised:true,rolls:[10]});await act(shared,{ability:'start-own-turn'});await act(shared,wallMove,400);await act(shared,supported,400);await act(shared,{ability:'next-turn'});await act(shared,{ability:'start-own-turn'});
 await act(shared,{...wallMove,fixedSupport:false},400);await act(shared,wallMove);await act(shared,supported);assert.equal(combat(await read(shared)).classState.movement!.spent,30);await act(shared,vertical,400);await act(shared,{...wallMove,feet:1},400);
 const forged=combat(await read(shared));forged.classState.movement!.spent=0;const edit=await req(`/characters/${shared}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.equal(edit.status,200);assert.equal(combat(await read(shared)).classState.movement!.spent,30);
 await act(shared,{ability:'cunning-action',maneuver:'dash'});assert.equal(combat(await read(shared)).classState.movement!.dashes.length,1);await act(shared,{...vertical,delta:18});await act(shared,{...wallMove,feet:4});assert.equal(combat(await read(shared)).classState.movement!.spent,60);await act(shared,{...wallMove,feet:1},400);
 const movementDoc=await(await req(`/characters/${shared}/export`)).json(),movementCopy=await(await req('/characters/import','POST',movementDoc)).json();ids.push(movementCopy.id);assert.equal(combat(movementCopy).classState.movement!.spent,60);await act(movementCopy.id,{...wallMove,feet:1},400);
 const fleshSeed=combat(movementCopy);fleshSeed.classState.turn++;fleshSeed.classState.sorcerer.flesh=[{id:crypto.randomUUID(),at:new Date().toISOString(),remaining:600,benefits:['pliable','flight']}];
 const flesh=await create(18,{combat_state_json:JSON.stringify(fleshSeed),subclass_id:'aberrant-mind',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level:18}],_features:[{feature_id:'aberrant-mind--revelation-in-flesh--lvl14',name:'Revelation in Flesh'}]});
 await act(flesh,{ability:'close-initiative-encounter',encounterId:combat(await read(flesh)).initiative!.active,combatEnded:true});await act(flesh,{ability:'roll-initiative',newCombat:true,surprised:true,rolls:[10]});await act(flesh,{ability:'start-own-turn'});await act(flesh,{ability:'flesh-move',feet:1,spaceInches:1,route:'Along wall',fixedSupport:true,movementAvailable:true},400);await act(flesh,{ability:'next-turn'});await act(flesh,{ability:'start-own-turn'});
 const gap={ability:'flesh-move',feet:15,spaceInches:1,route:'Along fixed wall through a gap',movementAvailable:true};await act(flesh,gap,400);await act(flesh,{...gap,fixedSupport:true});assert.equal(combat(await read(flesh)).classState.movement!.spent,30);await act(flesh,{...gap,feet:1,fixedSupport:true},400);
 assert.equal(movementSpeeds(await read(flesh),combat(await read(flesh))).fly,30,'Levitate does not erase the other flight source');await act(flesh,{ability:'ordinary-move',locomotion:'fly',feet:1,difficult:false,route:'Unsupported flight',pathConfirmed:true},400);
 await act(flesh,{ability:'next-turn'});await act(flesh,{ability:'start-own-turn'});
 const terrain=await act(flesh,{...supported,difficult:true,feet:10});assert.equal(combat(terrain.after).classState.movement!.spent,30);assert.equal(surge(terrain.after).aerial![0].moves.at(-1)!.difficult,true);
 await act(flesh,{ability:'wild-surge-aerial-dispelled',castId:sharedCast,dispelResolved:true});await act(flesh,{ability:'next-turn'});await act(flesh,{ability:'start-own-turn'});await act(flesh,{ability:'ordinary-move',locomotion:'fly',feet:10,difficult:false,route:'Flight after Levitate ends',pathConfirmed:true});
 const rested=await req(`/characters/${shared}/actions`,'POST',{type:'longRest'});assert.equal(rested.status,200);assert.equal(combat(await read(shared)).classState.movement!.spent,0,'rest clears the ledger without re-seeding old Levitate receipts');
 console.log('PASS surge Levitate API: weight, fixed casting, no fees, altitude budget, turn gates, expiry, dispel, gentle landing and persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
