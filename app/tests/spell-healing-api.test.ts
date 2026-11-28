import { trackedCreationBody } from './tracked-api-fixture.js';
import {ALLIED_HEALING} from '../shared/allied-healing.js';
import {castMetamagicProfiles} from '../shared/spell-metamagic.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {SORCERY_POINTS} from '../shared/sorcerer-combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
const session=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.healing[0];
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=6,twin=false,fighter=false){const r=await req('/characters','POST',{name:'Healing API',race_id:'human',class_id:'sorcerer',subclass_id:'divine-soul',level:level+(fighter?2:0),max_hp:40,current_hp:30,ability_scores_json:'{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level},...(fighter?[{class_id:'fighter',level:2}]:[])],_spells:['cure-wounds','healing-word',...(level>=9?['mass-cure-wounds','mass-healing-word']:[])].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),_rule_choices:twin?[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:castMetamagicProfiles.twinned.feature,owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}]:[],_features:[...(fighter?['action-surge-1-use']:[]),...(twin?['metamagic-1',castMetamagicProfiles.twinned.feature]:[]),'divine-soul--empowered-healing--lvl6','divine-soul--divine-magic--lvl1','spellcasting-sorcerer','font-of-magic'].map(feature_id=>({feature_id,name:feature_id}))});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}
const cast={ability:'cast-spell',spellId:'cure-wounds',castingClass:'sorcerer',pool:'regular',slotLevel:2};
try{
 const id=await create(6,false,true),casted=(await act(id,cast)).after,common={castId:session(casted).cast.id,index:0};assert.equal(session(casted).count,2);assert.equal(session(casted).bonus,4);
 await act(id,{ability:'roll-spell-healing',...common,target:'Ally',eligibleTarget:true,rolls:[9,1]},400);
 const rolled=(await act(id,{ability:'roll-spell-healing',...common,target:'Ally',eligibleTarget:true,rolls:[7,2]})).after;assert.equal(session(rolled).targets[0].roll!.total,13);
 const empower={ability:'empower-spell-healing',...common,rollId:session(rolled).targets[0].roll!.id,stillResolving:true,dice:[0],rolls:[1]};
 await act(id,{...empower,dice:[0,0],rolls:[1,1]},400);
 const changed=await act(id,empower);assert.equal(session(changed.after).targets[0].roll!.total,7);assert.deepEqual(session(changed.after).targets[0].roll!.original,[7,2]);assert.deepEqual(session(changed.after).targets[0].roll!.values,[1,2]);assert.equal(JSON.parse(changed.after.feature_resources_json)[SORCERY_POINTS].used,1);assert.equal(changed.after.current_hp,30);
 assert.equal((await req(`/characters/${id}/actions`,'POST',changed.command)).status,200);await act(id,empower,400);
 const adjusted=session(changed.after).targets[0].roll!;
 await act(id,{ability:'apply-spell-healing',...common,rollId:empower.rollId,appliedOnTarget:true},400);
 await act(id,{ability:'apply-spell-healing',...common,rollId:adjusted.id,appliedOnTarget:true});
 await act(id,{...empower,rollId:adjusted.id},400);
 // A second spell this turn shares the feature limit, but its healing can still be recorded.
 await act(id,{ability:'action-surge'});
 const second=(await act(id,{...cast,actionSource:'surge'})).after,other={castId:session(second).cast.id,index:0};const secondRoll=(await act(id,{ability:'roll-spell-healing',...other,target:'Other',eligibleTarget:true,rolls:[1,1]})).after;
 await act(id,{...empower,...other,rollId:session(secondRoll).targets[0].roll!.id},400);
 await act(id,{ability:'next-turn'});await act(id,{...empower,...other,rollId:session(secondRoll).targets[0].roll!.id},400);
 await act(id,{ability:'start-own-turn'});const third=(await act(id,{...cast,spellId:'healing-word',slotLevel:1})).after,newCommon={castId:session(third).cast.id,index:0};const thirdRoll=(await act(id,{ability:'roll-spell-healing',...newCommon,target:'Third',eligibleTarget:true,rolls:[1]})).after;await act(id,{...empower,...newCommon,rollId:session(thirdRoll).targets[0].roll!.id,rolls:[4]});
 const lower=await create(5),lowCast=(await act(lower,cast)).after,lowCommon={castId:session(lowCast).cast.id,index:0};const lowRoll=(await act(lower,{ability:'roll-spell-healing',...lowCommon,target:'Ally',eligibleTarget:true,rolls:[1,1]})).after;await act(lower,{...empower,...lowCommon,rollId:session(lowRoll).targets[0].roll!.id},400);
 const twins=await create(6,true),twinned=(await act(twins,{...cast,metamagic:'twinned',twin:{targets:['Alpha','Beta'],eligibleCreatures:true}})).after;
 const twinCommon={castId:session(twinned).cast.id,index:0};assert.equal(session(twinned).targets.length,2);
 await act(twins,{ability:'roll-spell-healing',...twinCommon,target:'Wrong',eligibleTarget:true,rolls:[1,1]},400);
 const alpha=(await act(twins,{ability:'roll-spell-healing',...twinCommon,target:'Alpha',eligibleTarget:true,rolls:[1,2]})).after;
 const alphaId=session(alpha).targets[0].roll!.id;await act(twins,{...empower,...twinCommon,rollId:alphaId,rolls:[8]});
 const beta=(await act(twins,{ability:'roll-spell-healing',...twinCommon,index:1,target:'Beta',eligibleTarget:true,rolls:[3,4]})).after;
 assert.equal(session(beta).targets[0].roll!.total,14);assert.equal(session(beta).targets[1].roll!.total,11);assert.equal(JSON.parse(beta.feature_resources_json)[SORCERY_POINTS].used,3);
 await act(twins,{...empower,...twinCommon,index:1,rollId:session(beta).targets[1].roll!.id},400);
 const editedState=combat(beta);editedState.classState.sorcerer.healing=[];editedState.classState.sorcerer.healingUsedTurn=null;
 const edit=await req(`/characters/${twins}`,'PUT',{combat_state_json:JSON.stringify(editedState)});assert.equal(edit.status,200);assert.deepEqual(session(await read(twins)),session(beta));
 const copied=await req(`/characters/${twins}/copy`,'POST');assert.equal(copied.status,201);const copy=await copied.json();ids.push(copy.id);assert.deepEqual(session(copy),session(beta));
 const doc=await (await req(`/characters/${twins}/export`)).json(),imported=await req('/characters/import','POST',doc);assert.equal(imported.status,201);const importedRecord=await imported.json();ids.push(importedRecord.id);assert.deepEqual(session(importedRecord),session(beta));
 const rest=await req(`/characters/${twins}/actions`,'POST',{type:'longRest'});assert.equal(rest.status,200,await rest.clone().text());
 await act(twins,{...empower,...twinCommon,index:1,rollId:session(beta).targets[1].roll!.id},400);
 const allyId=await create(20),external={ability:'empower-allied-healing',sourceRollId:crypto.randomUUID(),caster:'Cleric ally',spellId:'cure-wounds',level:2,targets:['Target'],bonus:4,original:[7,2],selected:[0],rolls:[1],withinFiveFeet:true,spellDiceNow:true,eligibleTargets:true};
 await act(allyId,{...external,withinFiveFeet:false},400);await act(allyId,{...external,spellDiceNow:false},400);await act(allyId,{...external,original:[9,2]},400);await act(allyId,{...external,selected:[0,0],rolls:[1,1]},400);
 const allyChanged=await act(allyId,external),allyState=combat(allyChanged.after).classState.sorcerer;assert.equal(allyState.alliedHealing[0].total,7);assert.deepEqual(allyState.alliedHealing[0].original,[7,2]);assert.deepEqual(allyState.alliedHealing[0].values,[1,2]);assert.equal(JSON.parse(allyChanged.after.feature_resources_json)[SORCERY_POINTS].used,1);assert.equal(allyChanged.after.current_hp,30);
 assert.equal((await req(`/characters/${allyId}/actions`,'POST',allyChanged.command)).status,200);
 await act(allyId,{...external,sourceRollId:crypto.randomUUID()},400);
 const own=(await act(allyId,cast)).after,ownCommon={castId:session(own).cast.id,index:0};const ownRoll=(await act(allyId,{ability:'roll-spell-healing',...ownCommon,target:'Self',eligibleTarget:true,rolls:[1,1]})).after;
 await act(allyId,{...empower,...ownCommon,rollId:session(ownRoll).targets[0].roll!.id},400);
 await act(allyId,{ability:'apply-allied-healing',id:allyState.alliedHealing[0].id,appliedOnTargets:true});await act(allyId,{ability:'next-turn'});await act(allyId,external,400);
 const mass={...external,sourceRollId:crypto.randomUUID(),spellId:'mass-cure-wounds',level:5,targets:['A','B'],original:[1,2,3],selected:[0,2],rolls:[8,1]};const massResult=(await act(allyId,mass)).after;assert.equal(combat(massResult).classState.sorcerer.alliedHealing[0].total,15);
 await act(allyId,{ability:'next-turn'});await act(allyId,{...external,sourceRollId:crypto.randomUUID(),spellId:'regenerate',level:7,original:[1,1,1,1],bonus:4},400);
 for(const [spellId,rule] of Object.entries(ALLIED_HEALING)){
  await act(allyId,{ability:'next-turn'});
  const bonus=spellId==='regenerate'?15:['aura-of-vitality','healing-spirit'].includes(spellId)?0:4;
  const selection={...external,sourceRollId:crypto.randomUUID(),spellId,level:rule.level,bonus,original:Array(rule.count).fill(1),selected:[0],rolls:[rule.sides]};
  await act(allyId,{...selection,original:Array(rule.count+1).fill(1)},400);
  const formulaResult=(await act(allyId,selection)).after;assert.equal(combat(formulaResult).classState.sorcerer.alliedHealing[0].total,rule.sides+rule.count-1+bonus,spellId);
 }
 const externalCopy=await (await req(`/characters/${allyId}/copy`,'POST')).json();ids.push(externalCopy.id);assert.deepEqual(combat(externalCopy).classState.sorcerer.alliedHealing,combat(await read(allyId)).classState.sorcerer.alliedHealing);
 for(const sharedDice of [true,false]){
 const groupId=await create(20),groupCast=(await act(groupId,{...cast,spellId:'mass-cure-wounds',slotLevel:6})).after,groupCommon={castId:session(groupCast).cast.id,index:0};assert.equal(session(groupCast).count,4);assert.equal(session(groupCast).targets.length,0);
 const names=Array.from({length:6},(_,i)=>`${i}${'Target'.repeat(15)}`),choose={ability:'choose-healing-targets',castId:groupCommon.castId,targets:names,sharedDice,eligibleTargets:true};
 await act(groupId,{...choose,targets:['Alpha','alpha']},400);await act(groupId,{...choose,targets:[...names,'seventh']},400);await act(groupId,choose);await act(groupId,choose,400);
 const first=(await act(groupId,{ability:'roll-spell-healing',...groupCommon,target:names[0],eligibleTarget:true,rolls:[1,2,3,4]})).after,firstId=session(first).targets[0].roll!.id;
 if(sharedDice){assert.equal(session(first).targets[5].roll!.total,14);await act(groupId,{ability:'roll-spell-healing',...groupCommon,index:5,target:names[5],eligibleTarget:true,rolls:[1,1,1,1]},400);}
 const amplified=(await act(groupId,{...empower,...groupCommon,rollId:firstId,dice:[0,3],rolls:[8,1]})).after;assert.equal(session(amplified).targets[0].roll!.total,18);
 if(sharedDice){
  assert.deepEqual(session(amplified).targets[5].roll,session(amplified).targets[0].roll);
  await act(groupId,{ability:'apply-spell-healing',...groupCommon,index:5,rollId:firstId,appliedOnTarget:true},400);
  await act(groupId,{ability:'apply-spell-healing',...groupCommon,index:5,rollId:session(amplified).targets[5].roll!.id,appliedOnTarget:true});assert.equal(session(await read(groupId)).targets[0].roll!.applied,false);
 }else{
  const last=(await act(groupId,{ability:'roll-spell-healing',...groupCommon,index:5,target:names[5],eligibleTarget:true,rolls:[2,2,2,2]})).after;assert.equal(session(last).targets[5].roll!.total,12);assert.equal(session(last).targets[0].roll!.total,18);
  await act(groupId,{...empower,...groupCommon,index:5,rollId:session(last).targets[5].roll!.id},400);
 }
 }
 const lockId=await create(20),lockCast=(await act(lockId,{...cast,spellId:'mass-healing-word',slotLevel:4})).after,lockCommon={castId:session(lockCast).cast.id,index:0};assert.equal(session(lockCast).sides,4);assert.equal(session(lockCast).count,2);
 await act(lockId,{ability:'choose-healing-targets',castId:lockCommon.castId,targets:['A','B'],sharedDice:true,eligibleTargets:true});
 const lockedRoll=(await act(lockId,{ability:'roll-spell-healing',...lockCommon,target:'A',eligibleTarget:true,rolls:[1,2]})).after;const lockedId=session(lockedRoll).targets[0].roll!.id;
 await act(lockId,{ability:'apply-spell-healing',...lockCommon,index:1,rollId:lockedId,appliedOnTarget:true});await act(lockId,{...empower,...lockCommon,rollId:lockedId,rolls:[4]},400);
 assert.equal(JSON.parse((await read(lockId)).feature_resources_json)[SORCERY_POINTS].used,0);
 console.log('PASS healing: paid cast, frozen upcast/ability, lower reroll, original dice, one point/turn, stale IDs/turns, applied lock, replay and actual subclass level');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
