import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {grantSurgeAction} from '../shared/surge-actions.js';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const move=(feet:number,locomotion='walk',difficult=false)=>({ability:'ordinary-move',feet,locomotion,difficult,route:'Across the courtyard',pathConfirmed:true});
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const catalogOwner=await create(3),catalog=await (await req(`/characters/${catalogOwner}/wild-shape-forms`)).json(),panther=catalog.forms.find((x:{form:{id:string}})=>x.form.id==='panther').form;
 const shaped=combat(await read(catalogOwner));shaped.classState.druid.shape={id:crypto.randomUUID(),form:panther,currentHp:panther.maxHp,hitDiceUsed:0,remainingSeconds:3600,equipment:'merged'};
 const native=await create(3,{combat_state_json:JSON.stringify(shaped)});
 await act(native,move(41,'climb'),400);await act(native,move(40,'climb'));await act(native,move(1,'climb'),400);
 await act(native,{...move(6,'climb'),walkingSpeed:true},400);
 const fallback=await act(native,{...move(5,'climb'),walkingSpeed:true});assert.equal(combat(fallback.after).classState.movement!.spent,50);
 assert.equal((await req(`/characters/${native}/actions`,'POST',fallback.command)).status,200);
 const clone=await create(3,{combat_state_json:fallback.after.combat_state_json});await act(clone,{...move(1,'climb'),walkingSpeed:true},400);
 await turn(native);await act(native,{...move(25,'climb'),walkingSpeed:true});assert.equal(combat(await read(native)).classState.movement!.spent,50);

 const id=await create(18,{subclass_id:'storm-sorcery',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:18}],_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Wind Soul'}]});
 const before=combat(await read(id));const result=await act(id,move(10));
 assert.deepEqual(combat(result.after).classState.attacks,before.classState.attacks,'movement does not spend an action');
 assert.equal((await req(`/characters/${id}/actions`,'POST',result.command)).status,200);assert.equal(combat(await read(id)).classState.movement!.spent,10);
 await act(id,move(20,'fly'));await act(id,move(1),400);await act(id,move(30,'fly'));await act(id,move(1,'fly'),400);
 const exported=await(await req(`/characters/${id}/export`)).json(),imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);
 await act(imported.id,move(1,'fly'),400);await turn(imported.id);await act(imported.id,move(15,'swim'));assert.equal(combat(await read(imported.id)).classState.movement!.spent,30);
 await turn(id);await act(id,{ability:'apply-self-effect',name:'Prone for movement',kind:'other',conditions:['prone']});
 await act(id,move(1,'fly'),400);await act(id,move(10,'walk',true));assert.equal(combat(await read(id)).classState.movement!.spent,30);
 await act(id,move(1),400);await turn(id);await act(id,{ability:'apply-self-effect',name:'Held',kind:'other',conditions:['grappled']});await act(id,move(1),400);
 const walker=await create(3);await act(walker,move(1,'fly'),400);await act(walker,move(0),400);await act(walker,{...move(1),pathConfirmed:false},400);
 await act(walker,{ability:'next-turn'});await act(walker,move(1),400);
 await act(walker,{ability:'start-own-turn'});const seed=combat(await read(walker));grantSurgeAction(seed,crypto.randomUUID());
 const immediate=await create(3,{combat_state_json:JSON.stringify(seed)});await act(immediate,move(1000),400);assert.equal(combat(await read(immediate)).classState.sorcerer.surge!.actions![0].expired,false);
 await act(immediate,move(5));assert.equal(combat(await read(immediate)).classState.sorcerer.surge!.actions![0].expired,true,'moving closes an unused immediate action');
 const standing=await create(3);await act(standing,move(20));await act(standing,{ability:'apply-self-effect',name:'Knocked down and afraid',kind:'other',conditions:['prone','frightened']});
 await act(standing,{ability:'stand-up',canStand:true},400);
 const dash=await act(standing,{ability:'ordinary-dash'});assert.equal(combat(dash.after).classState.attacks.normalUsed,true);assert.equal(combat(dash.after).classState.movement!.dashes.length,1);
 assert.equal((await req(`/characters/${standing}/actions`,'POST',dash.command)).status,200);await act(standing,{ability:'ordinary-dash'},400);
 await act(standing,{ability:'stand-up',canStand:true});let state=combat(await read(standing));assert.equal(state.classState.movement!.spent,35);assert.deepEqual(state.selfEffects.find(e=>e.name==='Knocked down and afraid')!.conditions,['frightened']);
 await act(standing,{ability:'stand-up',canStand:true},400);await act(standing,move(25));await act(standing,move(1),400);
 for(const custom of [0,1]){
  const athlete=await create(4,{_features:[{feature_id:'athlete',name:'Athlete',is_custom:custom}]});await act(athlete,{ability:'apply-self-effect',name:'Down',kind:'other',conditions:['prone']});await act(athlete,{ability:'stand-up',canStand:true});
  state=combat(await read(athlete));assert.equal(state.classState.movement!.spent,custom?15:5);
  await act(athlete,move(10,'climb'),custom?400:200);
 }
 const outSeed=combat(await read(walker));outSeed.classState.ownTurn=false;const wildId=crypto.randomUUID();grantSurgeAction(outSeed,wildId);
 const outside=await create(3,{combat_state_json:JSON.stringify(outSeed)});await act(outside,{ability:'ordinary-dash'},400);await act(outside,{ability:'ordinary-dash',wildActionId:wildId});
 state=combat(await read(outside));assert.equal(state.classState.sorcerer.surge!.actions![0].used!.kind,'other');assert.equal(state.classState.attacks.normalUsed,false);await act(outside,move(1),400);
 await act(outside,{ability:'ordinary-dash',wildActionId:wildId},400);
 const extraSeed=combat(await read(walker));extraSeed.classState.attacks.surgeAvailable=true;
 const extra=await create(3,{combat_state_json:JSON.stringify(extraSeed)});await act(extra,{ability:'ordinary-dash',source:'surge'});state=combat(await read(extra));assert.equal(state.classState.attacks.normalUsed,false);assert.equal(state.classState.attacks.surgeAvailable,false);await act(extra,{ability:'ordinary-dash',source:'surge'},400);
 const slow=await create(3,{custom_overrides_json:'{"speed":25}'});await act(slow,{ability:'apply-self-effect',name:'Down',kind:'other',conditions:['prone']});await act(slow,{ability:'stand-up',canStand:true});assert.equal(combat(await read(slow)).classState.movement!.spent,12,'division rounds down');
 await act(slow,{ability:'apply-self-effect',name:'Held down',kind:'other',conditions:['prone','grappled']});await act(slow,{ability:'stand-up',canStand:true},400);
 console.log('PASS ordinary movement API: shared walk/flight, terrain and crawling, swimming, source/condition/turn gates, no action cost, replay, import and turn reset');
}finally{for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
