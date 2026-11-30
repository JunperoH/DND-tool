import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'draconic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level}],_features:['draconic-presence','font-of-magic'].map(feature_id=>({feature_id,name:feature_id})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}

const presence=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.presence!;
const used=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
const start={ability:'draconic-presence',mode:'awe',actionAvailable:true};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
async function patch(id:number,body:unknown){const r=await req(`/characters/${id}`,'PUT',body);await assertHttpStatus(r, 200);return read(id);}
try{
 // Seed a persisted grant to verify source handling independently of origin eligibility.
 const granted=readCombatState(null),grantId=crypto.randomUUID();
 granted.classState.ownTurn=false;granted.classState.attacks.normalUsed=true;granted.classState.attacks.surgeAvailable=true;
 granted.classState.sorcerer.surge={records:[],actions:[{sourceId:grantId,turn:granted.classState.turn,expired:false,used:null}]};
 const extraAction=await create(18,{combat_state_json:JSON.stringify(granted)});
 await act(extraAction,{...start,wildActionId:crypto.randomUUID()},400);
 await act(extraAction,start,400);
 const grantedUse=await act(extraAction,{...start,wildActionId:grantId}),gc=combat(grantedUse.after);
 assert.equal(gc.classState.ownTurn,false);
 assert.equal(gc.classState.attacks.normalUsed,true);
 assert.equal(gc.classState.attacks.surgeAvailable,true);
 assert.deepEqual(gc.classState.sorcerer.surge!.actions![0].used,{id:grantedUse.command.requestId,kind:'other'});
 assert.equal(JSON.parse(grantedUse.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,5);
 assert.equal((await req(`/characters/${extraAction}/actions`,'POST',grantedUse.command)).status,200);
 await act(extraAction,{...start,wildActionId:grantId},400);
 const id=await create();const first=await act(id,start);assert.equal(used(first.after),5);assert.equal(presence(first.after).aura!.dc,18);assert.equal(combat(first.after).concentrationCastId,presence(first.after).aura!.id);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(used(await read(id)),5);
 await act(id,{...start,replaceConcentration:true},400);
 await act(id,{ability:'presence-target',name:'Ogre'});let r=await read(id);const targetId=presence(r).targets[0].id,auraId=presence(r).aura!.id;
 const save={ability:'presence-save',number:1,targetId,auraId,hostileTurnStartsWithin60:true,total:17};
 await act(id,{...save,hostileTurnStartsWithin60:false},400);await act(id,{...save,auraId:crypto.randomUUID()},400);
 await act(id,save);assert.equal(presence(await read(id)).targets[0].affectedBy,auraId);
 await act(id,{...save,number:2,total:18});r=await read(id);assert.equal(presence(r).targets[0].immuneSeconds,86400);assert.equal(presence(r).targets[0].affectedBy,null);await act(id,save,400);
 await act(id,{ability:'presence-target',name:'Guard'});r=await read(id);const guard=presence(r).targets[1].id;
 await act(id,{...save,targetId:guard,total:1,conditionImmune:true});assert.equal(presence(await read(id)).targets[1].affectedBy,null);
 await act(id,{...save,number:2,targetId:guard,total:1});assert.equal(presence(await read(id)).targets[1].affectedBy,auraId);
 await act(id,{ability:'presence-time',seconds:59,elapsedInGame:true});assert.equal(presence(await read(id)).aura!.remaining,1);
 await act(id,{ability:'presence-time',seconds:1,elapsedInGame:true});r=await read(id);assert.equal(presence(r).aura!.ended,true);assert.equal(combat(r).concentration,'');assert.equal(presence(r).targets[1].affectedBy,null);assert.equal(presence(r).targets[0].immuneSeconds,86340);
 await turn(id);await act(id,{...start,mode:'fear'});r=await read(id);assert.equal(presence(r).targets[0].immuneSeconds,86334);await act(id,{...save,auraId:presence(r).aura!.id},400);
 const edit=combat(r);edit.classState.sorcerer.presence!.targets[0].immuneSeconds=0;await patch(id,{combat_state_json:JSON.stringify(edit)});assert.equal(presence(await read(id)).targets[0].immuneSeconds,86334);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(presence(copy),presence(await read(id)));
 const document=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',document)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(presence(imported),presence(await read(id)));
 await act(id,{ability:'presence-end'});assert.equal(presence(await read(id)).aura!.ended,true);
 await turn(id);const before=combat(await read(id));before.concentration='Existing spell';await patch(id,{combat_state_json:JSON.stringify(before)});await act(id,start,400);await act(id,{...start,replaceConcentration:true});assert.equal(used(await read(id)),15);
 await act(id,{ability:'apply-self-effect',name:'Incapacitated',kind:'other',conditions:['incapacitated']});assert.equal(presence(await read(id)).aura!.ended,true);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{type:'shortRest'})).status,200);assert.equal(presence(await read(id)).targets[0].immuneSeconds,82728);
 await act(id,{ability:'presence-time',seconds:82728,elapsedInGame:true});assert.equal(presence(await read(id)).targets[0].immuneSeconds,0);
 for(const bad of [await create(17),await create(18,{_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:18}]}),await create(18,{_features:[{feature_id:'draconic-presence',name:'Fake',is_custom:1},{feature_id:'font-of-magic',name:'Font'}]})])await act(bad,start,400);
 const poor=await create();assert.equal((await req(`/characters/${poor}/actions`,'POST',{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:14})).status,200);await act(poor,start,400);
 const hurt=await create();await act(hurt,start);await act(hurt,{ability:'receive-damage',amount:20});
 const hc=combat(await read(hurt));const check=hc.classState.concentrationChecks.at(-1)!;assert.equal(check.castId,presence(await read(hurt)).aura!.id);
 await act(hurt,{ability:'roll-concentration-save',checkId:check.id,rolls:[1]});
 await act(hurt,{ability:'end-concentration-check',checkId:check.id,endConcentration:true});assert.equal(presence(await read(hurt)).aura!.ended,true);
 const surge=await create(20,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:18},{class_id:'fighter',level:2}],_features:['draconic-presence','font-of-magic','action-surge-1-use'].map(feature_id=>({feature_id,name:feature_id}))});
 await act(surge,{...start,source:'surge'},400);await act(surge,start);await act(surge,{ability:'action-surge'});await act(surge,{...start,source:'surge',replaceConcentration:true});assert.equal(used(await read(surge)),10);assert.equal(combat(await read(surge)).classState.attacks.surgeAvailable,false);
 const raging=await create(19,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:18},{class_id:'barbarian',level:1}],_features:['draconic-presence','font-of-magic','rage'].map(feature_id=>({feature_id,name:feature_id}))});
 await act(raging,{ability:'rage'});await act(raging,start,400);
 const roller=await create();await act(roller,start);await act(roller,{ability:'presence-target',name:'Roll target'});
 const rr=presence(await read(roller)),rid=rr.targets[0].id,raid=rr.aura!.id;
 const rollSave={ability:'presence-roll-save',targetId:rid,auraId:raid,number:1,hostileTurnStartsWithin60:true,bonus:-5,advantage:true,rolls:[2,19],note:'Wisdom plus table adjustment'};
 await act(roller,{...rollSave,rolls:[2]},400);await act(roller,{...rollSave,rolls:[0,19]},400);
 const rolled=await act(roller,rollSave);let saved=presence(rolled.after).targets[0].saves[0];
 assert.equal(saved.total,14);assert.equal(saved.success,false);assert.deepEqual(saved.roll,{mode:'advantage',dice:[2,19],bonus:-5,manualDice:true,note:rollSave.note});assert.equal(saved.id,rolled.command.requestId);assert.equal(saved.auraMode,'awe');
 assert.equal((await req(`/characters/${roller}/actions`,'POST',rolled.command)).status,200);await act(roller,rollSave,400);assert.equal(presence(await read(roller)).targets[0].saves.length,1);
 await act(roller,{...rollSave,number:2,advantage:false,disadvantage:true,rolls:[1,20],bonus:0});saved=presence(await read(roller)).targets[0].saves[1];assert.equal(saved.total,1);assert.equal(saved.roll!.mode,'disadvantage');
 await act(roller,{...rollSave,number:3,disadvantage:true,rolls:[20],bonus:-10});saved=presence(await read(roller)).targets[0].saves[2];assert.equal(saved.total,10);assert.equal(saved.success,false,'natural 20 is not automatic save success');assert.equal(saved.roll!.mode,'normal');
 await act(roller,{...rollSave,number:4,advantage:false,rolls:undefined,bonus:-100});saved=presence(await read(roller)).targets[0].saves[3];assert.equal(saved.roll!.manualDice,false);assert.equal(saved.roll!.dice.length,1);assert.ok(saved.roll!.dice[0]>=1&&saved.roll!.dice[0]<=20);assert.equal(saved.total,saved.roll!.dice[0]-100);
 await act(roller,{...rollSave,number:5,advantage:false,rolls:[1],bonus:17});saved=presence(await read(roller)).targets[0].saves[4];assert.equal(saved.total,18);assert.equal(saved.success,true,'natural 1 is not automatic save failure');
 const rollCopy=await (await req(`/characters/${roller}/copy`,'POST')).json();ids.push(rollCopy.id);assert.deepEqual(presence(rollCopy).targets[0].saves,presence(await read(roller)).targets[0].saves);
 const rollDoc=await (await req(`/characters/${roller}/export`)).json(),rollImport=await (await req('/characters/import','POST',rollDoc)).json();assert.ok(rollImport.id);ids.push(rollImport.id);assert.deepEqual(presence(rollImport).targets[0].saves,presence(await read(roller)).targets[0].saves);
 const removed=await create();await act(removed,start);await patch(removed,{_features:[]});assert.equal(presence(await read(removed)).aura!.ended,true);
 console.log('PASS Draconic Presence: action/points, replay/rollback, source gates, saves/conditions/immunity, concentration replacement/incapacitation/expiry, persistent targets, time/rest, edit protection, copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
