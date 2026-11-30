import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Restore Balance acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['font-of-magic','clockwork-soul--restore-balance--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const state=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.balance!;
const use={ability:'restore-balance',target:'Guard',context:'First longsword attack',kind:'attack',feet:60,visible:true,beforeRoll:true,originalMode:'advantage'};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create(1);for(const bad of [{feet:61},{visible:false},{beforeRoll:false},{originalMode:'normal'},{originalMode:'both'},{target:''}])await act(id,{...use,...bad},400);
 const first=await act(id,use);let r=first.after;assert.equal(state(r).used,1);assert.equal(state(r).records[0].roll,null);assert.equal(combat(r).classState.reactionUsed,true);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(state(await read(id)).used,1);await act(id,use,400);
 const rid=state(r).records[0].id;await act(id,{ability:'balance-applied',id:rid,appliedToRoll:true},400);await act(id,{ability:'balance-roll',id:rid,roll:21},400);
 r=(await act(id,{ability:'balance-roll',id:rid,roll:1})).after;assert.equal(state(r).records[0].roll,1);assert.equal(combat(r).history[0].mode,'normal');assert.deepEqual(combat(r).history[0].rows[0].dice,[1]);await act(id,{ability:'balance-roll',id:rid,roll:20},400);
 await act(id,{ability:'balance-applied',id:rid,appliedToRoll:true});await act(id,{ability:'balance-applied',id:rid,appliedToRoll:true},400);
 await turn(id);r=(await act(id,{...use,originalMode:'disadvantage',kind:'save'})).after;assert.equal(state(r).used,2);await turn(id);await act(id,use,400);
 await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(state(await read(id)).used,2);
 const pending=state(r).records[0].id;await req(`/characters/${id}/actions`,'POST',{type:'longRest'});r=await read(id);assert.equal(state(r).used,0);assert.equal(state(r).records.find(x=>x.id===pending)!.roll,null);r=(await act(id,{ability:'balance-roll',id:pending})).after;assert.ok(state(r).records[0].roll!>=1&&state(r).records[0].roll!<=20);
 const forged=combat(r);forged.classState.sorcerer.balance!.records[0].roll=null;await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.notEqual(state(await read(id)).records[0].roll,null);
 const copied=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(state(copied),state(await read(id)));const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(state(imported),state(copied));
 const fake=await create(1,{_features:[{feature_id:'clockwork-soul--restore-balance--lvl1',name:'fake',is_custom:1}]});await act(fake,use,400);
 const down=await create(1);r=(await act(down,use)).after;const downRoll=state(r).records[0].id;await act(down,{ability:'receive-damage',amount:100});await act(down,use,400);r=(await act(down,{ability:'balance-roll',id:downRoll,roll:20})).after;assert.equal(state(r).records[0].roll,20);assert.equal(r.current_hp,0);
 const high=await create(17);for(let i=0;i<6;i++){await act(high,use);await turn(high);}await act(high,use,400);assert.equal(state(await read(high)).used,6);
 const own=await create(5,{_features:['font-of-magic','clockwork-soul--restore-balance--lvl1','tcoe2020--sorcerer-magical-guidance'].map(feature_id=>({feature_id,name:feature_id}))});
 const check={ability:'roll-ability-check',attribute:'cha',mode:'disadvantage',dc:20,rolls:[5],restoreBalance:{visible:true}};
 await act(own,{...check,mode:'normal'},400);await act(own,{...check,rolls:[5,20]},400);
 const ownFirst=await act(own,check);r=ownFirst.after;const entry=combat(r).classState.abilityChecks.at(-1)!;
 assert.equal(entry.mode,'normal');assert.equal(entry.original.total,9);assert.deepEqual(entry.original.dice,[5]);assert.equal(entry.restoreBalanceId,state(r).records[0].id);assert.equal(state(r).records[0].linkedCheckId,entry.id);assert.equal(state(r).records[0].applied,true);assert.equal(state(r).used,1);
 await act(own,{ability:'balance-roll',id:entry.restoreBalanceId,roll:20},400);assert.equal((await req(`/characters/${own}/actions`,'POST',ownFirst.command)).status,200);assert.equal(state(await read(own)).used,1);
 r=(await act(own,{ability:'magical-guidance',checkId:entry.id,resultId:entry.original.id,dieIndex:0,stillResolving:true,roll:1})).after;assert.equal(combat(r).classState.abilityChecks.at(-1)!.guidance!.total,5);assert.equal(state(r).used,1);
 await act(own,check,400);await turn(own);r=(await act(own,{...check,mode:'advantage',rolls:[10],extraBonus:3,extraReason:'Guidance d4 = 3'})).after;assert.equal(combat(r).classState.abilityChecks.at(-1)!.original.total,17);assert.equal(state(r).used,2);
 const poisoned=await create(5);await act(poisoned,{ability:'apply-self-effect',name:'Poison',kind:'poison',conditions:['poisoned']});
 await act(poisoned,{...check,mode:'advantage'},400);r=(await act(poisoned,{...check,mode:'normal',rolls:[8]})).after;assert.equal(combat(r).classState.abilityChecks.at(-1)!.original.total,12);assert.equal(state(r).records[0].originalMode,'disadvantage');
 const saver=await create(5);const save={ability:'roll-saving-throw',save:'cha',saveMode:'disadvantage',restoreBalance:{visible:true},rolls:[8],dc:15};
 await act(saver,{...save,saveMode:'normal'},400);await act(saver,{...save,rolls:[8,20]},400);const saved=await act(saver,save);r=saved.after;
 const saveRoll=combat(r).history.find(v=>v.id===saved.command.requestId)!;assert.equal(saveRoll.total,15);assert.equal(saveRoll.mode,'normal');assert.deepEqual(saveRoll.rows[0].dice,[8]);assert.equal(saveRoll.restoreBalanceId,state(r).records[0].id);assert.equal(state(r).records[0].linkedSaveId,saveRoll.id);assert.equal(state(r).used,1);
 assert.equal((await req(`/characters/${saver}/actions`,'POST',saved.command)).status,200);assert.equal(state(await read(saver)).used,1);await act(saver,save,400);await act(saver,{ability:'balance-roll',id:saveRoll.id,roll:20},400);
 const restrained=await create(5);await act(restrained,{ability:'apply-self-effect',name:'Ropes',kind:'other',conditions:['restrained']});await act(restrained,{...save,save:'dex',saveMode:'advantage'},400);r=(await act(restrained,{...save,save:'dex',saveMode:'normal',rolls:[9]})).after;assert.equal(combat(r).history[0].total,11);assert.equal(state(r).records[0].originalMode,'disadvantage');
 const stunned=await create(5);await act(stunned,{ability:'apply-self-effect',name:'Stun',kind:'other',conditions:['stunned']});await act(stunned,{...save,save:'dex'},400);assert.equal(state(await read(stunned)),undefined);await act(stunned,save,400);
 const reroller=await create(10,{_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level:1},{class_id:'fighter',level:9}],_features:['clockwork-soul--restore-balance--lvl1','indomitable-1-use'].map(feature_id=>({feature_id,name:feature_id}))});
 await act(reroller,{ability:'apply-self-effect',name:'Ropes',kind:'other',conditions:['restrained']});
 const initial=await act(reroller,{ability:'roll-saving-throw',save:'dex',rolls:[1],dc:15,restoreBalance:{visible:true}});
 const retry={ability:'indomitable',save:'dex',failedSave:true,sourceRollId:initial.command.requestId,roll:20};
 await act(reroller,{...retry,sourceRollId:crypto.randomUUID()},400);await act(reroller,{...retry,save:'cha'},400);await act(reroller,{...retry,dieIndex:1},400);await act(reroller,{...retry,retainedRoll:20},400);
 const retried=await act(reroller,retry);r=retried.after;const newSave=combat(r).history[0];
 assert.equal(newSave.mode,'normal');assert.deepEqual(newSave.rows[0].dice,[20]);assert.equal(newSave.total,22);assert.equal(newSave.restoreBalanceId,initial.command.requestId);assert.equal(newSave.adjustmentOf,initial.command.requestId);assert.equal(state(r).used,1);assert.equal(combat(r).history.find(v=>v.id===initial.command.requestId)!.geniusSaveWindow!.open,false);
 assert.equal((await req(`/characters/${reroller}/actions`,'POST',retried.command)).status,200);await act(reroller,retry,400);
 const monk=await create(15,{_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level:1},{class_id:'monk',level:14}],_features:['clockwork-soul--restore-balance--lvl1','ki','diamond-soul'].map(feature_id=>({feature_id,name:feature_id}))});
 const monSave=await act(monk,{ability:'roll-saving-throw',save:'cha',saveMode:'disadvantage',rolls:[1],dc:30,restoreBalance:{visible:true}});
 r=(await act(monk,{ability:'diamond-soul',save:'cha',failedSave:true,sourceRollId:monSave.command.requestId,roll:2})).after;assert.equal(combat(r).history[0].mode,'normal');assert.deepEqual(combat(r).history[0].rows[0].dice,[2]);assert.equal(state(r).used,1);
 await act(monk,{ability:'diamond-soul',save:'cha',failedSave:true,sourceRollId:monSave.command.requestId,roll:20},400);
 // The same linked reroll also retains both dice of an unmodified advantage save.
 const two=await act(monk,{ability:'roll-saving-throw',save:'cha',saveMode:'advantage',rolls:[1,2],dc:30});
 r=(await act(monk,{ability:'diamond-soul',save:'cha',failedSave:true,sourceRollId:two.command.requestId,dieIndex:1,roll:3})).after;assert.deepEqual(combat(r).history[0].rows[0].dice,[1,3]);assert.equal(combat(r).history[0].mode,'advantage');
 await act(monk,{ability:'next-turn'});await act(monk,{ability:'diamond-soul',save:'cha',failedSave:true,sourceRollId:combat(r).history[0].id,roll:20},400);
 const focusing=await create(14,{max_hp:200,current_hp:200,_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level:5},{class_id:'fighter',level:9}],_features:['font-of-magic','clockwork-soul--restore-balance--lvl1','indomitable-1-use','war-caster'].map(feature_id=>({feature_id,name:feature_id})),_spells:[{spell_id:'darkness',spellcasting_source:'sorcerer'}]});
 await act(focusing,{ability:'cast-spell',spellId:'darkness',pool:'regular',slotLevel:2});r=(await act(focusing,{ability:'receive-damage',amount:30})).after;const focusId=combat(r).classState.concentrationChecks.at(-1)!.id;
 const focusRoll={ability:'roll-concentration-save',checkId:focusId,restoreBalance:{visible:true},rolls:[1]};await act(focusing,{...focusRoll,mode:'disadvantage'},400);await act(focusing,{...focusRoll,genius:true},400);await act(focusing,{...focusRoll,rolls:[1,2]},400);
 r=(await act(focusing,focusRoll)).after;const failed=combat(r).classState.concentrationChecks.at(-1)!;assert.equal(failed.status,'decision');assert.equal(failed.result!.mode,'normal');assert.equal(failed.result!.restoreBalanceId,state(r).records[0].id);assert.equal(state(r).used,1);
 r=(await act(focusing,{ability:'reroll-concentration-save',checkId:focusId,resultId:failed.result!.id,method:'indomitable',dieIndex:0,roll:1,acceptNewResult:true})).after;const rerolled=combat(r).classState.concentrationChecks.at(-1)!;assert.equal(rerolled.result!.mode,'normal');assert.deepEqual(rerolled.result!.dice,[1]);assert.equal(state(r).used,1);assert.equal(combat(r).history[0].restoreBalanceId,failed.result!.restoreBalanceId);
 await act(focusing,{ability:'reroll-concentration-save',checkId:focusId,resultId:rerolled.result!.id,method:'indomitable',roll:20,acceptNewResult:true},400);
 await act(focusing,{ability:'end-concentration-check',checkId:focusId,endConcentration:true});assert.equal(combat(await read(focusing)).concentration,'');
 const seeker='tcoe2020--sorcerer-metamagic-seeking-spell';
 const caster=await create(5,{_features:['font-of-magic','metamagic-1','clockwork-soul--restore-balance--lvl1',seeker].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:seeker,owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}],_spells:[{spell_id:'scorching-ray',spellcasting_source:'sorcerer'}]});
 r=(await act(caster,{ability:'cast-spell',spellId:'scorching-ray',pool:'regular',slotLevel:2})).after;const castId=combat(r).classState.spellRolls.at(-1)!.cast.id;
 const attack={ability:'spell-roll-attack',castId,index:0,target:'Guard',mode:'disadvantage',rolls:[1],restoreBalance:{visible:true}};await act(caster,{...attack,mode:'normal'},400);await act(caster,{...attack,rolls:[1,20]},400);
 const hit=await act(caster,attack);r=hit.after;let session=combat(r).classState.spellRolls.at(-1)!;assert.equal(session.instances[0].attack!.mode,'normal');assert.equal(session.instances[0].outcome,'miss');assert.equal(session.instances[0].attack!.restoreBalanceId,state(r).records[0].id);assert.equal(state(r).records[0].linkedSpellAttack!.castId,castId);assert.equal(state(r).used,1);assert.equal((await req(`/characters/${caster}/actions`,'POST',hit.command)).status,200);
 await act(caster,{...attack,index:1},400);r=(await act(caster,{ability:'spell-seek',castId,index:0,attackId:session.instances[0].attack!.id,dieIndex:0,roll:20})).after;session=combat(r).classState.spellRolls.at(-1)!;assert.equal(session.instances[0].attack!.mode,'normal');assert.deepEqual(session.instances[0].attack!.dice,[20]);assert.equal(session.instances[0].outcome,'critical');assert.equal(state(r).used,1);assert.equal(combat(r).history[0].restoreBalanceId,hit.command.requestId);
 r=(await act(caster,{ability:'spell-roll-damage',castId,index:0,rolls:[[1,2,3,4]]})).after;assert.equal(combat(r).classState.spellRolls.at(-1)!.instances[0].damage!.total,10);
 r=(await act(caster,{ability:'spell-roll-attack',castId,index:1,target:'Guard',mode:'advantage',rolls:[3,15]})).after;assert.equal(combat(r).classState.spellRolls.at(-1)!.instances[1].attack!.mode,'advantage');assert.equal(state(r).used,1);
 const lacking=await create(5,{_features:[]});await act(lacking,check,400);
 console.log('PASS Restore Balance: pre-roll mode cancellation, single d20, reaction/PB limits, rest, replay, rollback, copy/import, protected records, down-state followups');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
