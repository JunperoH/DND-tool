import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {startMirrorImage} from '../shared/surge-mirror-state.js';
import {grantSurgeAction} from '../shared/surge-actions.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'rapier',quantity:1,is_equipped:1}],_spells:['shield','thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number,spellId='thunderwave'){await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:1});return surge(await read(id)).window!.castId;}
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 for(const percentile of [81,82]){
  const subject=await create();if(percentile===82)await act(subject,{ability:'next-turn'});const castId=await cast(subject,percentile===82?'shield':'thunderwave');await act(subject,check(castId));const id=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(subject,{ability:'wild-surge-choose',id,index:0});await act(subject,{ability:'wild-surge-effect',id});
  const grant=surge(await read(subject)).actions![0];assert.equal(grant.sourceId,id);assert.equal(grant.used,null);
  if(percentile===81){
   const spell={ability:'cast-spell',spellId:'fire-bolt',wildActionId:id};
   await act(subject,{...spell,wildActionId:crypto.randomUUID()},400);await act(subject,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2,wildActionId:id},400);
   const used=await act(subject,spell);assert.equal(combat(used.after).classState.spellCasts[0].wildActionId,id);assert.equal(surge(used.after).actions![0].used!.kind,'spell');assert.equal((await req(`/characters/${subject}/actions`,'POST',used.command)).status,200);await act(subject,spell,400);
  }else{
   await act(subject,{ability:'start-attack-action',source:'other',reason:'Wild Magic Surge',actionAvailable:true,wildActionId:id});assert.equal(surge(await read(subject)).actions![0].used!.kind,'attack');const sequence=combat(await read(subject)).classState.attacks.action!;const strike={ability:'sequence-strike',sequenceId:sequence.id,source:'action',index:0,weaponId:'rapier',kind:'attack',options:{},manual:[19]};
   const hit=await act(subject,strike);await act(subject,strike,400);const damage=await act(subject,{...strike,kind:'damage',hit:true,manual:[7]});const completed=combat(damage.after).classState.attacks.action!.strikes[0];assert.equal(completed.outcome,'hit');assert.equal(completed.attackId,hit.command.requestId);assert.equal(completed.damageId,damage.command.requestId);assert.equal(combat(damage.after).classState.ownTurn,false);assert.equal(combat(damage.after).classState.reactionUsed,true);assert.equal(surge(damage.after).actions![0].used!.id,sequence.id);
   await act(subject,{...strike,kind:'damage',hit:true,manual:[7]},400);await turn(subject);await act(subject,strike,400);
  }
  const doc=await(await req(`/characters/${subject}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp).actions,surge(await read(subject)).actions);
 }
 const expired=await create(),castId=await cast(expired);await act(expired,check(castId));const id=surge(await read(expired)).records[0].id;await act(expired,{ability:'wild-surge-roll',id,rolls:[81,81]});await act(expired,{ability:'wild-surge-choose',id,index:0});await act(expired,{ability:'wild-surge-effect',id});await turn(expired);await act(expired,{ability:'cast-spell',spellId:'fire-bolt',wildActionId:id},400);
 // Persisted grants exercise each dismissal consumer independently of origin acquisition.
 for(const source of ['normal','surge','wild'] as const){
  let subject=await create(3,{_spells:[{spell_id:'mirror-image',spellcasting_source:'sorcerer'}]});
  await act(subject,{ability:'cast-spell',spellId:'mirror-image',pool:'regular',slotLevel:2});
  let saved=combat(await read(subject));const mirrorCast=saved.classState.spellCasts[0];
  const selection={ability:'wild-surge-mirror-dismiss',castId:mirrorCast.id,actionAvailable:true};
  await act(subject,selection,400);
  if(source==='normal')await turn(subject);
  saved=combat(await read(subject));const grant=crypto.randomUUID();
  if(source==='surge')saved.classState.attacks.surgeAvailable=true;
  if(source==='wild'){saved.classState.ownTurn=false;grantSurgeAction(saved,grant);}
  subject=await create(3,{combat_state_json:JSON.stringify(saved)});
  const choice={...selection,source:source==='surge'?'surge':'normal',wildActionId:source==='wild'?grant:undefined};
  if(source==='wild')await act(subject,{...choice,wildActionId:crypto.randomUUID()},400);
  const done=await act(subject,choice),after=combat(done.after);
  assert.equal(surge(done.after).mirror!.ended,'dismissed');assert.equal(after.classState.attacks.normalUsed,true);
  assert.equal(after.classState.attacks.surgeAvailable,false);
  if(source==='wild'){assert.equal(after.classState.ownTurn,false);assert.deepEqual(surge(done.after).actions![0].used,{id:done.command.requestId,kind:'other'});}
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);
  startMirrorImage(after,{...mirrorCast,id:crypto.randomUUID()});
  subject=await create(3,{combat_state_json:JSON.stringify(after)});
  await act(subject,{...choice,castId:after.classState.sorcerer.surge!.mirror!.castId},400);
 }
 console.log('PASS mirror dismissal API: shared action costs, exhausted source rollback, immediate out-of-turn grant, replay and second-casting rejection');
 console.log('PASS surge actions API: spell and attack consumption, invalid source/timing rollback, replay, turn expiry and export/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
