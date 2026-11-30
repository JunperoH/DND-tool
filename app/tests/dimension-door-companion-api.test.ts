import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield','dimension-door','invisibility'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
const stored=(record:Record<string,unknown>)=>Object.fromEntries(Object.entries(record).filter(([key])=>key!=='derived'));
try{
 for(const mode of ['success','resistance','down','bastion','grave']){
  const origin=mode==='bastion'?'clockwork-soul':mode==='grave'?'shadow-magic':'wild-magic';
  const target=await create(7,{name:'Companion',current_hp:['down','grave'].includes(mode)?10:100,subclass_id:origin,_classes:[{class_id:'sorcerer',subclass_id:origin,level:7}],_features:['font-of-magic',mode==='bastion'?'clockwork-soul--bastion-of-law--lvl6':'shadow-magic--strength-of-the-grave--lvl1'].map(feature_id=>({feature_id,name:feature_id}))});
  await act(target,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});
  let defense:unknown=mode==='resistance'?{external:{source:'Force ward',confirmed:true,resistant:true}}:undefined;
  if(mode==='bastion'){
   await act(target,{ability:'next-turn'});await act(target,{ability:'start-own-turn'});
   await act(target,{ability:'bastion-of-law',points:3,target:'self',name:'Self',feet:0});
   defense={bastion:{wardId:combat(await read(target)).classState.sorcerer.bastion!.id,count:2,rolls:[8,8]}};
  }
  if(mode==='grave')defense={strengthGrave:{saveMode:'normal',rolls:[20]}};
  const caster=await create(7,mode==='down'?{current_hp:10}:{}),failed=mode!=='success';
  const cast=await act(caster,{ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Landing room',feet:50,destinationPlane:'Material',destinationMethod:'visualized',destinationOccupied:failed,carriedWeight:0,companion:{name:'Companion',size:'Medium',feet:5,willing:true,gearWeight:0,carryingCapacity:210},...(failed?{failureDice:mode==='grave'?[4,4,4,4]:[6,6,6,6]}:{})}});
  const castId=combat(cast.after).classState.spellCasts[0].id;
  const selection={ability:'dimension-door-companion',casterId:caster,casterRevision:cast.after.revision,castId,plane:'Material',confirmed:true,defense};
  const unchanged=await read(caster);
  for(const invalid of [{...selection,casterRevision:selection.casterRevision-1},{...selection,plane:'Astral'},{...selection,castId:crypto.randomUUID()},{...selection,confirmed:false},...(failed?[{...selection,defense:{bastion:{wardId:crypto.randomUUID(),count:1,rolls:[8]}}}]:[{...selection,defense:{external:{source:'invalid',confirmed:true,immune:true}}}])]){
   await act(target,invalid,400);assert.deepEqual(stored(await read(caster)),stored(unchanged),'caster rollback');
  }
  const wrong=await create(7,{name:'Wrong companion'});await act(wrong,selection,400);
  const doc=await(await req(`/characters/${caster}/export`)).json(),copy=await(await req('/characters/import','POST',doc)).json();ids.push(copy.id);await act(target,{...selection,casterId:copy.id,casterRevision:copy.revision},400);
  const before=await read(target),saved=await act(target,selection),c=combat(saved.after),arrival=c.classState.dimensionDoorArrivals![0],source=await read(caster),receipt=combat(source).classState.spellCasts[0].dimensionDoor!;
  const actual=mode==='success'?0:mode==='resistance'?12:mode==='bastion'?8:mode==='grave'?16:24;
  assert.equal(arrival.resolution.damage,actual);assert.equal(saved.after.current_hp,mode==='grave'?1:Math.max(0,before.current_hp-actual));assert.equal(receipt.companionPending,false);assert.deepEqual(receipt.companionResolution,arrival.resolution);assert.equal(source.revision,unchanged.revision+1);
  assert.equal(saved.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(c.classState.attacks.normalUsed,combat(before).classState.attacks.normalUsed);assert.equal(c.concentration,mode==='down'?'':'invisibility');assert.equal(c.classState.concentrationChecks.length,actual&&mode!=='down'?1:0);
  if(mode==='success')assert.equal(c.classState.sorcerer.surge!.planarPosition!.location,'Landing room');else assert.equal(c.classState.sorcerer.surge?.planarPosition,undefined);
  if(mode==='bastion')assert.equal(c.classState.sorcerer.bastion!.remaining,1);if(mode==='grave')assert.equal(c.classState.sorcerer.grave!.used,true);
  assert.equal((await req(`/characters/${target}/actions`,'POST',saved.command)).status,200);assert.deepEqual(stored(await read(caster)),stored(source));assert.deepEqual(stored(await read(target)),stored(saved.after));
  await act(target,{...selection,casterRevision:source.revision},400);
  const forgedSource=combat(source);forgedSource.classState.spellCasts[0].dimensionDoor!.companionPending=true;forgedSource.classState.spellCasts[0].dimensionDoor!.companionResolution=undefined;forgedSource.classState.spellCasts[0].dimensionDoor!.casterCharacterId=copy.id;
  assert.equal((await req(`/characters/${caster}`,'PUT',{combat_state_json:JSON.stringify(forgedSource)})).status,200);assert.deepEqual(combat(await read(caster)).classState.spellCasts[0].dimensionDoor,receipt);
  const forgedTarget=combat(saved.after);forgedTarget.classState.dimensionDoorArrivals=[];
  assert.equal((await req(`/characters/${target}`,'PUT',{combat_state_json:JSON.stringify(forgedTarget)})).status,200);assert.deepEqual(combat(await read(target)).classState.dimensionDoorArrivals,c.classState.dimensionDoorArrivals);
  const exported=await(await req(`/characters/${target}/export`)).json(),targetCopy=await(await req('/characters/import','POST',exported)).json();ids.push(targetCopy.id);assert.deepEqual(combat(targetCopy).classState.dimensionDoorArrivals,c.classState.dimensionDoorArrivals);
 }
 const target=await create(7,{name:'Astral companion'}),caster=await create(7);
 for(const id of [target,caster]){
  await act(id,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});await act(id,check(surge(await read(id)).window!.castId));const entry=surge(await read(id)).records[0].id;
  await act(id,{ability:'wild-surge-roll',id:entry,rolls:[31]});await act(id,{ability:'wild-surge-effect',id:entry,astral:{plane:'Material',location:'Original bridge',transportedInScene:true}});
 }
 await act(caster,{ability:'next-turn'});await act(caster,{ability:'start-own-turn'});
 const cast=await act(caster,{ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Astral balcony',feet:50,destinationPlane:'星界',destinationMethod:'visualized',destinationOccupied:false,carriedWeight:0,companion:{name:'Astral companion',size:'Medium',feet:5,willing:true,gearWeight:0,carryingCapacity:210}}});
 const selection={ability:'dimension-door-companion',casterId:caster,casterRevision:cast.after.revision,castId:combat(cast.after).classState.spellCasts[0].id,plane:'Material',confirmed:true};await act(target,selection,400);
 await act(target,{...selection,plane:'星界'});const arrived=surge(await read(target));assert.equal(arrived.planarPosition!.location,'Astral balcony');assert.equal(arrived.astral![0].location,'Original bridge');assert.equal(arrived.astral![0].ownEnds,2);
 for(const ability of ['next-turn','start-own-turn','next-turn'])await act(target,{ability});
 await act(target,{ability:'wild-surge-astral-return',id:arrived.astral![0].id,location:'Original bridge',originalOccupied:false,nearestUnoccupied:true,returnedInScene:true});assert.equal(surge(await read(target)).planarPosition!.plane,'Material');
 console.log('PASS Dimension Door companions: original cast authority, atomic dual-character resolution, success position, failure defenses/death/concentration, replay and import isolation');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
