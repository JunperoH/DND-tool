import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
import { DOMAIN_FEATURES } from '../shared/cleric-domain-effects.js';
import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F } from '../shared/wild-shape-forms.js';
import { BLADE_FLOURISH } from '../shared/bard-weapons.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated services');
const ids:number[]=[];
async function req(path:string,method='GET',body?:unknown){return fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(path, method, body))});}
async function read(id:number){return (await req(`/characters/${id}`)).json();}
const state=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:ClassCombatSelection,status=200){const before=await read(id),command={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:before.revision,selection};
  const response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);
  if(status!==200){const after=await read(id);for(const k of ['revision','combat_state_json','spell_slots_used_json','feature_resources_json','current_hp'])assert.deepEqual(after[k],before[k]);}
  return {record:await response.json(),command};}
async function create(classId:string,level:number,features:string[],extra={},formId='brown-bear'){
  const response=await req('/characters','POST',{name:'Natural class acceptance',race_id:'human',class_id:'druid',level:level+2,max_hp:30,current_hp:21,
    ability_scores_json:'{"str":14,"dex":14,"con":14,"int":12,"wis":18,"cha":16}',_classes:[{class_id:'druid',level:2},{class_id:classId,level}],
    _features:[F.wildShape,F.circleForms,F.combatWildShape,...features].map(feature_id=>({feature_id,name:feature_id})),...extra});
  await assertHttpStatus(response, 201);const r=await response.json();ids.push(r.id);
  await act(r.id,{ability:'wild-shape',formId,timing:'bonus',seen:true,mergeEquipment:true});return r.id as number;
}
async function attack(id:number,rolls=[20]){const c=await read(id),f=state(c).classState.druid.shape!,a=f.form.actions.find(a=>a.nameEn==='Bite')!;
  return act(id,{ability:'wild-shape-roll',shapeId:f.id,actionId:a.id,target:'Guard',kind:'attack',rolls});}
async function hitDamage(id:number,rolls:number[],extra={},status=200){const c=await read(id),f=state(c).classState.druid.shape!,s=state(c).classState.druid.singleAttacks.at(-1)!;
  return act(id,{ability:'wild-shape-roll',shapeId:f.id,actionId:s.actionId,singleId:s.id,target:'Guard',kind:'damage',hit:true,rolls,...extra},status);}
try {
  const p=await create('paladin',11,['divine-smite','improved-divine-smite']);await attack(p);const pending=await read(p);
  const copyRes=await req(`/characters/${p}/copy`,'POST');assert.equal(copyRes.status,201);const copy=await copyRes.json();ids.push(copy.id);
  const document=await (await req(`/characters/${p}/export`)).json(),importRes=await req('/characters/import','POST',document);assert.equal(importRes.status,201);const imported=await importRes.json();ids.push(imported.id);
  for(const id of [p,copy.id,imported.id]){
    await hitDamage(id,[1],{classOptions:{smite:{pool:'regular',level:2}}},400);
    const result=await hitDamage(id,[1,2,3,4,5,6,7,8,1,2],{classOptions:{smite:{pool:'regular',level:2}}});
    assert.equal(state(result.record).history[0].total,43);assert.equal(JSON.parse(result.record.spell_slots_used_json)[1],1);
    const replay=await req(`/characters/${id}/actions`,'POST',result.command);assert.equal(replay.status,200);assert.equal((await replay.json()).revision,result.record.revision);
    await hitDamage(id,Array(10).fill(1),{classOptions:{smite:{pool:'regular',level:2}}},400);
  }
  assert.equal(pending.current_hp,21,'original HP stays independent from target damage');assert.equal((await read(p)).current_hp,21);assert.equal(state(await read(p)).classState.druid.shape!.currentHp,34);
  const pact=await create('paladin',2,['divine-smite'],{level:9,_classes:[{class_id:'druid',level:2},{class_id:'paladin',level:2},{class_id:'warlock',level:5}]});await attack(pact,[14]);
  await hitDamage(pact,[1,2,3,4,5],{classOptions:{smite:{pool:'pact',level:2}}},400);
  const paid=await hitDamage(pact,[1,2,3,4,5],{classOptions:{smite:{pool:'pact',level:3}}});assert.equal(paid.record.pact_slots_used,1);assert.equal(state(paid.record).history[0].total,19);
  const monk=await create('monk',5,['ki','stunning-strike']);await attack(monk,[14]);const stun=await hitDamage(monk,[3],{classOptions:{stunning:true}});
  assert.equal(JSON.parse(stun.record.feature_resources_json)['rule:monk:ki'].used,1);assert.equal(state(stun.record).classState.monk.stuns[0].save,'pending');
  await act(monk,{ability:'monk-stun-save',effectId:state(stun.record).classState.monk.stuns[0].id,save:'failed'});
  assert.equal(state(await read(monk)).classState.monk.stuns[0].save,'failed');
  const bard=await create('bard',6,['bardic-inspiration-d8',BLADE_FLOURISH]);await attack(bard);const flourish=await hitDamage(bard,[1,2,3,4],{classOptions:{flourish:{kind:'defensive'}}});
  assert.equal(state(flourish.record).classState.bard.flourishAc,3);assert.equal(JSON.parse(flourish.record.feature_resources_json)['rule:bard:bardic-inspiration'].used,1);
  const priest=await create('cleric',8,['divine-strike']);await attack(priest,[14]);const strike=await hitDamage(priest,[3,4],{classOptions:{divineStrike:{featureId:'divine-strike',damageType:'radiant'}}});
  assert.ok(state(strike.record).classState.usedThisTurn.includes('divine-strike'));
  const tempest=await create('cleric',8,['channel-divinity-1-rest',DOMAIN_FEATURES['destructive-wrath'],'tempest--divine-strike--lvl8']);await attack(tempest);
  const maximize={classOptions:{divineStrike:{featureId:'tempest--divine-strike--lvl8',damageType:'thunder'}},cleric:{maximize:true}};
  await hitDamage(tempest,[1,2,8,8],maximize,400);
  const maxResult=await hitDamage(tempest,[1,2],maximize);assert.equal(state(maxResult.record).history[0].total,23);
  assert.deepEqual(state(maxResult.record).history[0].rows.map(r=>r.dice),[[1,2],[8,8]]);assert.equal(state(maxResult.record).history[0].rows[1].maximized,true);
  assert.equal(JSON.parse(maxResult.record.feature_resources_json)['rule:channel-divinity'].used,1);
  const maxReplay=await req(`/characters/${tempest}/actions`,'POST',maxResult.command);assert.equal(maxReplay.status,200);assert.equal((await maxReplay.json()).revision,maxResult.record.revision);
  const grave=await create('cleric',2,['channel-divinity-1-rest',DOMAIN_FEATURES['path-to-grave']]);
  await act(grave,{ability:'path-to-grave',target:'Guard',visibleWithin30:true});const graveId=state(await read(grave)).classState.cleric.domains.graves[0].id;await act(grave,{ability:'next-turn'});await act(grave,{ability:'start-own-turn'});await attack(grave);
  const hitRecord=state(await read(grave)).history[0];assert.equal(hitRecord.target,'Guard');
  await hitDamage(grave,[1,2],{cleric:{graveId,firstHit:true,attackId:crypto.randomUUID()}},400);
  await act(grave,{ability:'grave-hit',graveId,self:true,attacker:'Self',attackId:hitRecord.id,firstAlliedHit:true});
  const graveCopyRes=await req(`/characters/${grave}/copy`,'POST');assert.equal(graveCopyRes.status,201);const graveCopy=await graveCopyRes.json();ids.push(graveCopy.id);
  const graveDoc=await (await req(`/characters/${grave}/export`)).json(),graveImportRes=await req('/characters/import','POST',graveDoc);assert.equal(graveImportRes.status,201);const graveImport=await graveImportRes.json();ids.push(graveImport.id);
  for(const id of [grave,graveCopy.id,graveImport.id]){
    await hitDamage(id,[1,2],{cleric:{graveId,modifiers:[{type:'cold',immune:true}]}},400);
    const resolved=await hitDamage(id,[1,2],{cleric:{graveId,modifiers:[{type:'piercing',resistant:true}]}});
    assert.equal(state(resolved.record).history[0].total,6);assert.equal(state(resolved.record).history[0].targetDamage?.base,7);
    assert.equal(state(resolved.record).classState.cleric.domains.graves[0].status,'resolved');assert.equal(JSON.parse(resolved.record.feature_resources_json)['rule:channel-divinity'].used,1);
    const repeat=await req(`/characters/${id}/actions`,'POST',resolved.command);assert.equal(repeat.status,200);assert.equal((await repeat.json()).revision,resolved.record.revision);
    await hitDamage(id,[1,2],{cleric:{graveId}},400);assert.equal((await read(id)).current_hp,21);
  }
  const mismatch=await create('cleric',2,['channel-divinity-1-rest',DOMAIN_FEATURES['path-to-grave']]);await act(mismatch,{ability:'path-to-grave',target:'Other',visibleWithin30:true});await act(mismatch,{ability:'next-turn'});await act(mismatch,{ability:'start-own-turn'});await attack(mismatch,[14]);
  const wrongId=state(await read(mismatch)).classState.cleric.domains.graves[0].id;
  await hitDamage(mismatch,[3],{cleric:{graveId:wrongId,firstHit:true}},400);
  await act(mismatch,{ability:'grave-hit',graveId:wrongId,self:true,attacker:'Self',attackId:state(await read(mismatch)).history[0].id,firstAlliedHit:true},400);
  for(const route of ['natural','unarmed']){
    const immune=await create('cleric',2,['channel-divinity-1-rest',DOMAIN_FEATURES['path-to-grave']],{},'giant-hyena');
    await act(immune,{ability:'path-to-grave',target:'Guard',visibleWithin30:true});const immuneCurse=state(await read(immune)).classState.cleric.domains.graves[0].id;
    await act(immune,{ability:'next-turn'});await act(immune,{ability:'start-own-turn'});
    if(route==='natural'){await attack(immune,[14]);await hitDamage(immune,[1,2],{cleric:{graveId:immuneCurse,firstHit:true,modifiers:[{type:'piercing',immune:true}]}});}
    else await act(immune,{ability:'weapon-roll',weaponId:UNARMED_STRIKE,kind:'damage',options:{},manual:[7],hit:true,context:{formTarget:{target:'Guard'}},cleric:{graveId:immuneCurse,firstHit:true,modifiers:[{type:'bludgeoning',immune:true}]}});
    const immuneResult=state(await read(immune));assert.equal(immuneResult.history[0].total,0);assert.equal(immuneResult.classState.druid.rampageHits.length,0);
  }
  console.log('Natural domain API passed: selective maximum, exact-once costs, target binding, curse resistance, pending critical copy/import and rollback');
  console.log('Natural class API passed: critical/cost/target rollback, pact levels, exact-once/reload/copy/import, pending Stun save, Divine Strike and Flourish');
} finally {for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
