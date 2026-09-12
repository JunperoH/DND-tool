import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number){await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});return surge(await read(id)).window!.castId;}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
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
 const sharedCast=surge(await read(shared)).aerial![0].cast.id,wallMove={ability:'umbral-move',feet:10,route:'Through tower wall',movementAvailable:true,endsInsideObject:false},supported={ability:'wild-surge-levitate-support',castId:sharedCast,feet:5,location:'Tower support',fixedSupport:true,movementAvailable:true,pathClear:true},vertical={ability:'wild-surge-levitate-move',castId:sharedCast,delta:1,location:'Higher',movementAvailable:true,pathClear:true};
 await act(shared,wallMove);await act(shared,supported);assert.equal(combat(await read(shared)).classState.movement!.spent,30);await act(shared,vertical,400);await act(shared,{...wallMove,feet:1},400);
 const forged=combat(await read(shared));forged.classState.movement!.spent=0;const edit=await req(`/characters/${shared}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.equal(edit.status,200);assert.equal(combat(await read(shared)).classState.movement!.spent,30);
 await act(shared,{ability:'cunning-action',maneuver:'dash'});assert.equal(combat(await read(shared)).classState.movement!.dashes.length,1);await act(shared,{...vertical,delta:20});await act(shared,{...wallMove,feet:5});assert.equal(combat(await read(shared)).classState.movement!.spent,60);await act(shared,{...wallMove,feet:1},400);
 const movementDoc=await(await req(`/characters/${shared}/export`)).json(),movementCopy=await(await req('/characters/import','POST',movementDoc)).json();ids.push(movementCopy.id);assert.equal(combat(movementCopy).classState.movement!.spent,60);await act(movementCopy.id,{...wallMove,feet:1},400);
 const rested=await req(`/characters/${shared}/actions`,'POST',{type:'longRest'});assert.equal(rested.status,200);assert.equal(combat(await read(shared)).classState.movement!.spent,0,'rest clears the ledger without re-seeding old Levitate receipts');
 console.log('PASS surge Levitate API: weight, fixed casting, no fees, altitude budget, turn gates, expiry, dispel, gentle landing and persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
