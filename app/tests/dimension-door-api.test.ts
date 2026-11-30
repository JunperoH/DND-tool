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
try{
 for(const [failed,down] of [[false,false],[true,false],[true,true]]){
  const id=await create(7,down?{current_hp:10}:{});await act(id,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});await act(id,check(surge(await read(id)).window!.castId));const source=surge(await read(id)).records[0].id;await act(id,{ability:'wild-surge-roll',id:source,rolls:[31]});await act(id,{ability:'wild-surge-effect',id:source,astral:{plane:'Material',location:'Original bridge',transportedInScene:true}});await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
  const selection={ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Astral island',feet:500,destinationPlane:'Astral',destinationMethod:'visualized',destinationOccupied:failed,carriedWeight:0,...(!failed?{companion:{name:'Ally',size:'Small',feet:5,willing:true,gearWeight:0,carryingCapacity:50}}:{}),...(failed?{failureDice:[6,6,6,6]}:{})}};
  await act(id,{...selection,dimensionDoor:undefined},400);
  for(const change of [{feet:501},{destinationPlane:'Material'},{carriedWeight:10000}])await act(id,{...selection,dimensionDoor:{...selection.dimensionDoor,...change}},400);
  const before=await read(id),saved=await act(id,selection),state=combat(saved.after),receipt=state.classState.spellCasts[0].dimensionDoor!;assert.equal(receipt.failed,failed);assert.equal(receipt.companionPending,!failed);assert.equal(receipt.forceDamage,failed?24:0);assert.equal(saved.after.current_hp,Math.max(0,before.current_hp-(failed?24:0)));assert.equal(surge(saved.after).planarPosition!.location,failed?null:'Astral island');assert.equal(surge(saved.after).astral![0].location,'Original bridge');assert.ok(state.classState.attacks.normalUsed);assert.equal(state.concentration,down?'':'invisibility');assert.equal(state.classState.concentrationChecks.length,failed&&!down?1:0);if(failed&&!down)assert.equal(state.classState.concentrationChecks[0].dc,12);if(down)assert.equal(saved.after.life_status,'dying');assert.equal((await req(`/characters/${id}/actions`,'POST',saved.command)).status,200);
  const doc=await(await req(`/characters/${id}/export`)).json(),copy=await(await req('/characters/import','POST',doc)).json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.spellCasts[0].dimensionDoor,receipt);
 }

 for(const mode of ['resistance','immune','bastion','grave']){
  const origin=mode==='bastion'?'clockwork-soul':mode==='grave'?'shadow-magic':'wild-magic';const feature=mode==='bastion'?'clockwork-soul--bastion-of-law--lvl6':'shadow-magic--strength-of-the-grave--lvl1';
  const id=await create(7,{current_hp:mode==='grave'?10:100,subclass_id:origin,_classes:[{class_id:'sorcerer',subclass_id:origin,level:7}],_features:['font-of-magic',feature].map(feature_id=>({feature_id,name:feature_id}))});
  await act(id,{ability:'cast-spell',spellId:'invisibility',pool:'regular',slotLevel:2});await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
  let defense:unknown={external:{source:'Scene force protection',confirmed:true,resistant:mode==='resistance',immune:mode==='immune'}};
  if(mode==='bastion'){await act(id,{ability:'bastion-of-law',points:3,target:'self',name:'Self',feet:0});await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});defense={bastion:{wardId:combat(await read(id)).classState.sorcerer.bastion!.id,count:2,rolls:[8,8]}};}
  if(mode==='grave')defense={strengthGrave:{saveMode:'normal',rolls:[20]}};
  const selection={ability:'cast-spell',spellId:'dimension-door',pool:'regular',slotLevel:4,dimensionDoor:{to:'Occupied room',feet:50,destinationMethod:'visualized',destinationOccupied:true,carriedWeight:0,failureDice:mode==='grave'?[4,4,4,4]:[6,6,6,6],defense}};
  await act(id,{...selection,dimensionDoor:{...selection.dimensionDoor,destinationOccupied:false,failureDice:undefined}},400);
  if(mode==='bastion')await act(id,{...selection,dimensionDoor:{...selection.dimensionDoor,defense:{bastion:{wardId:crypto.randomUUID(),count:2,rolls:[8,8]}}}},400);
  const saved=await act(id,selection),c=combat(saved.after),actual=mode==='resistance'?12:mode==='immune'?0:mode==='bastion'?8:16;
  assert.equal(c.classState.spellCasts[0].dimensionDoor!.selfDamage,actual);assert.equal(saved.after.current_hp,mode==='grave'?1:100-actual);assert.equal(c.classState.concentrationChecks.length,actual?1:0);assert.equal(c.concentration,'invisibility');
  if(mode==='bastion'){assert.equal(c.classState.sorcerer.bastion!.remaining,1);assert.equal(JSON.parse(saved.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,3);}if(mode==='grave')assert.equal(c.classState.sorcerer.grave!.used,true);assert.equal((await req(`/characters/${id}/actions`,'POST',saved.command)).status,200);
 }
 console.log('PASS Dimension Door API: actual cast, same-plane/range/capacity rollback, successful landing, occupied failure damage, cost, replay and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
