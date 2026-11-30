import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {surgeCreatureRecord} from '../shared/surge-creatures.js';
import assert from 'node:assert/strict';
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
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 for(const [roll,count] of [[37,1],[38,6]]){
  const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;
  const countSelection={ability:'wild-surge-flumph-count',id:source,roll:count};await act(subject,countSelection,400);
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const placement={creature:'Flumph',location:'Unoccupied east square',feet:60,unoccupied:true,dmControlled:true,placedInScene:true};
  const flumphs={frightenedOfCaster:true,creatures:Array.from({length:count},(_,i)=>({...placement,creature:`Flumph ${i}`}))};
  const selection={ability:'wild-surge-effect',id:source,flumphs};await act(subject,selection,400);
  await act(subject,{...countSelection,roll:7},400);const rolled=await act(subject,countSelection);
  assert.equal(surge(rolled.after).records[0].flumphCount,count);assert.equal((await req(`/characters/${subject}/actions`,'POST',rolled.command)).status,200);await act(subject,countSelection,400);
  const document=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',document)).json();ids.push(imported.id);assert.equal(surge(imported).records[0].flumphCount,count);
  await act(subject,{...selection,flumphs:{...flumphs,creatures:count===1?[placement,placement]:[placement]}},400);
  for(const change of [{feet:61},{unoccupied:false}])await act(subject,{...selection,flumphs:{...flumphs,creatures:flumphs.creatures.map(c=>({...c,...change}))}},400);
  if(count>1)await act(subject,{...selection,flumphs:{...flumphs,creatures:flumphs.creatures.map(c=>({...c,creature:'Same'}))}},400);
  const result=await act(subject,selection),entries=surge(result.after).creatures!;
  assert.equal(entries.length,count);assert.equal(new Set(entries.map(c=>c.id)).size,count);
  assert.ok(entries.every(c=>c.kind==='flumph'&&c.seconds===60&&c.fearSource===result.after.name&&c.feet===60));
  await act(subject,selection,400);await turn(subject);assert.ok(surge(await read(subject)).creatures!.every(c=>c.seconds===54));
  await act(subject,{ability:'wild-surge-time',seconds:54,elapsedInGame:true});
  for(const entry of entries)await act(subject,{ability:'wild-surge-creature-departed',id:entry.id,removedFromScene:true});
 }
 for(const roll of [5,6,47,48]){
  const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const creature={creature:roll<10?'Monodrone A':'Unicorn A',location:'East of caster',feet:5,unoccupied:true,dmControlled:true,placedInScene:true};
  const selection={ability:'wild-surge-effect',id:source,creature};
  await act(subject,{...selection,creature:undefined},400);
  for(const change of [{feet:6},{feet:-1},{creature:''},{location:''},{dmControlled:false},{placedInScene:false}])await act(subject,{...selection,creature:{...creature,...change}},400);
  if(roll<10)await act(subject,{...selection,creature:{...creature,unoccupied:false}},400);
  const before=await read(subject),done=await act(subject,selection),entry=surge(done.after).creatures![0];
  assert.equal(surgeCreatureRecord.safeParse({...entry,feet:60}).success,false);assert.equal(entry.seconds,60);assert.equal(entry.kind,roll<10?'modron':'unicorn');assert.equal(entry.sourceId,source);
  for(const key of ['feature_resources_json','spell_slots_used_json'])assert.equal(done.after[key],before[key]);
  assert.deepEqual(combat(done.after).classState.attacks,combat(before).classState.attacks);
  assert.deepEqual(combat(done.after).classState.spellCasts,combat(before).classState.spellCasts);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,selection,400);
  const departure={ability:'wild-surge-creature-departed',id:entry.id,removedFromScene:true};await act(subject,departure,400);
  // Ordinary edits cannot erase the independent creature timer.
  const edited=combat(done.after);edited.classState.sorcerer.surge!.creatures=[];
  assert.equal((await req(`/characters/${subject}`,'PUT',{combat_state_json:JSON.stringify(edited),expectedRevision:done.after.revision})).status,200);
  assert.deepEqual(surge(await read(subject)).creatures,[entry]);
  const exported=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);
  assert.deepEqual(surge(imported).creatures,[entry]);
  await turn(subject);assert.equal(surge(await read(subject)).creatures![0].seconds,54);
  await act(subject,{ability:'wild-surge-time',seconds:54,elapsedInGame:true});
  await req(`/characters/${subject}/actions`,'POST',{type:'takeDamage',amount:100});
  const ended=await act(subject,departure);assert.equal(surge(ended.after).creatures![0].departure!.id,ended.command.requestId);
  await act(subject,departure,400);
  // Retain all pending disappearance receipts, and release only explicitly resolved records.
  const seed=combat(imported);seed.classState.sorcerer.surge!.creatures=Array.from({length:40},()=>({...entry,id:crypto.randomUUID(),seconds:0}));
  const pending=seed.classState.sorcerer.surge!.records.find(r=>r.id===source)!;pending.applied=false;
  const full=await create(3,{combat_state_json:JSON.stringify(seed)});await act(full,selection,400);
  await act(full,{...departure,id:seed.classState.sorcerer.surge!.creatures[0].id});await act(full,selection);
  assert.equal(surge(await read(full)).creatures!.length,40);
 }
 console.log('PASS surge creatures API: six results including frozen flumph counts, placement validation, immutable timer, no resource/action/spell cost, replay, import, unconscious departure and capacity');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
