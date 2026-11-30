import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield','dimension-door','invisibility'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const stable=(r:Record<string,unknown>)=>Object.fromEntries(Object.entries(r).filter(([k])=>k!=='derived'));
const review=async(id:number,castId:string)=>(await req(`/characters/${id}/dimension-door-migration/${castId}`)).json();
try{
 for(const mode of ['scene','linked']){
  const original=await create(7);
  await act(original,{ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Legacy landing',feet:50,destinationPlane:'Material',destinationMethod:'visualized',destinationOccupied:false,carriedWeight:0,companion:{name:'Companion',size:'Medium',feet:5,willing:true,gearWeight:0,carryingCapacity:210}}});
  const exported=await(await req(`/characters/${original}/export`)).json(),legacy=combat(exported.character),castId=legacy.classState.spellCasts[0].id;delete legacy.classState.spellCasts[0].dimensionDoor!.casterCharacterId;exported.character.combat_state_json=JSON.stringify(legacy);
  await req(`/characters/${original}`,'DELETE');
  const source=await(await req('/characters/import','POST',exported)).json();ids.push(source.id);
  const copy=await(await req(`/characters/${source.id}/copy`,'POST')).json();ids.push(copy.id);
  const initial=await review(source.id,castId);assert.equal(initial.eligible,true);assert.equal(initial.claimedBy,null);assert.deepEqual(initial.copies.map((c:{characterId:number})=>c.characterId),[source.id,copy.id]);
  let selection={ability:'dimension-door-migrate',castId,copies:initial.copies.map((c:{characterId:number;revision:number})=>({characterId:c.characterId,revision:c.revision})),originalConfirmed:true,unresolvedConfirmed:true};
  for(const invalid of [{...selection,copies:selection.copies.slice(0,1)},{...selection,copies:[selection.copies[0],selection.copies[0]]},{...selection,originalConfirmed:false},{...selection,unresolvedConfirmed:false}]){
   const unchanged=await read(copy.id);await act(source.id,invalid,400);assert.deepEqual(stable(await read(copy.id)),stable(unchanged));
  }
  assert.equal((await req(`/characters/${copy.id}`,'PUT',{name:'Renamed copy'})).status,200);await act(source.id,selection,400);
  const extra=await(await req('/characters/import','POST',exported)).json();ids.push(extra.id);const current=await review(source.id,castId);
  selection={...selection,copies:current.copies.map((c:{characterId:number;revision:number})=>({characterId:c.characterId,revision:c.revision}))};
  const before=await read(source.id),saved=await act(source.id,selection);
  for(const id of [source.id,copy.id,extra.id]){
   const row=await read(id),door=combat(row).classState.spellCasts[0].dimensionDoor!;assert.equal(door.casterCharacterId,source.id);assert.equal(door.companionPending,true);assert.deepEqual(door.legacyBinding!.copyIds,[source.id,copy.id,extra.id]);assert.equal(door.legacyBinding!.id,saved.command.requestId);
  }
  for(const key of ['current_hp','spell_slots_used_json','feature_resources_json'])assert.equal(saved.after[key],before[key]);
  const copyAfter=await read(copy.id);assert.equal((await req(`/characters/${source.id}/actions`,'POST',saved.command)).status,200);assert.deepEqual(stable(await read(copy.id)),stable(copyAfter));await act(copy.id,selection,400);
  const target=await create(7,{name:'Companion'});
  if(mode==='scene')await act(source.id,{ability:'dimension-door-scene',castId,plane:'Material',appliedInScene:true});
  else await act(target,{ability:'dimension-door-companion',casterId:source.id,casterRevision:(await read(source.id)).revision,castId,plane:'Material',confirmed:true});
  assert.equal(combat(await read(source.id)).classState.spellCasts[0].dimensionDoor!.companionPending,false);
  await act(copy.id,{ability:'dimension-door-scene',castId,plane:'Material',appliedInScene:true},400);
  await req(`/characters/${source.id}`,'DELETE');await req(`/characters/${copy.id}`,'DELETE');await req(`/characters/${extra.id}`,'DELETE');
  const later=await(await req('/characters/import','POST',exported)).json();ids.push(later.id);const blocked=await review(later.id,castId);assert.equal(blocked.claimedBy,source.id);assert.equal(blocked.eligible,false);
  await act(later.id,{...selection,copies:[{characterId:later.id,revision:later.revision}]},400);
 }
 console.log('PASS Dimension Door legacy migration: reviewed copy set, stale/incomplete snapshot rollback, atomic binding, unchanged costs, replay, real scene/linked settlement and durable duplicate-import guard');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
