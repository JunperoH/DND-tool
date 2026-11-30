import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {activeConditions} from '../shared/conditions.js';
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
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 for(const roll of [69,70]){
  const seed=readCombatState(null);seed.concentration='Existing focus';
  const subject=await create(3,{combat_state_json:JSON.stringify(seed),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}]});await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const veil={includeSelf:true,others:[{name:'Ally',feet:30},{name:'Enemy',feet:5}],allCreaturesInRange:true},selection={ability:'wild-surge-effect',id:source,veil};
  await act(subject,{...selection,veil:undefined},400);await act(subject,{...selection,veil:{...veil,allCreaturesInRange:false}},400);await act(subject,{...selection,veil:{...veil,others:[{name:'Ally',feet:31}]}},400);await act(subject,{...selection,veil:{...veil,others:[{name:'Wild Surge acceptance',feet:0}]}},400);
  const before=await read(subject),result=await act(subject,selection),r=surge(result.after).veils![0];
  assert.equal(r.seconds,60);assert.equal(r.targets.length,3);assert.equal(r.targets[0].self,true);assert(activeConditions(result.after,combat(result.after)).has('invisible'));assert.equal(combat(result.after).concentration,'Existing focus');
  for(const k of ['spell_slots_used_json','feature_resources_json'])assert.equal(result.after[k],before[k]);assert.deepEqual(combat(result.after).classState.spellCasts,combat(before).classState.spellCasts);assert.deepEqual(combat(result.after).classState.attacks,combat(before).classState.attacks);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',result.command)).status,200);await act(subject,selection,400);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).veils,[r]);
  const sync={ability:'wild-surge-veil-sync',id:r.id,index:1,currentStateOnTarget:true};await act(subject,{...sync,index:0},400);await act(subject,sync);await act(subject,sync,400);
  await act(subject,{ability:'wild-surge-veil-ended',id:r.id,index:1,reason:'attack',actionResolvedInScene:true});let latest=surge(await read(subject)).veils![0];assert.equal(latest.targets[1].ended,'attack');assert.equal(latest.targets[0].ended,undefined);assert.equal(latest.targets[2].ended,undefined);
  await act(subject,{ability:'next-turn'});await act(subject,{ability:'start-own-turn'});assert.equal(surge(await read(subject)).veils![0].seconds,54);
  if(roll===69){const attack=(await act(subject,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[5,16]})).after;assert.equal(combat(attack).history[0].mode,'advantage');}
  else await act(subject,{ability:'cast-spell',spellId:'fire-bolt'});
  latest=surge(await read(subject)).veils![0];assert.equal(latest.targets[0].ended,roll===69?'attack':'spell');assert.equal(latest.targets[2].ended,undefined);assert(!activeConditions(await read(subject),combat(await read(subject))).has('invisible'));
  await act(subject,{ability:'wild-surge-time',seconds:54,elapsedInGame:true});assert.equal(surge(await read(subject)).veils![0].targets[2].ended,'expired');await act(subject,{...sync,index:2});await act(subject,{...sync,index:2},400);
  // Both overlapping effects end on the same creature's action, without ending another target's effect.
  const overlap=combat(imported);overlap.classState.sorcerer.surge!.veils!.push({...structuredClone(r),id:crypto.randomUUID()});
  const stacked=await create(3,{combat_state_json:JSON.stringify(overlap)});await act(stacked,{ability:'wild-surge-veil-ended',id:r.id,index:2,reason:'spell',actionResolvedInScene:true});assert(surge(await read(stacked)).veils!.every(v=>v.targets[2].ended==='spell'&&!v.targets[0].ended));
  await act(stacked,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await req(`/characters/${stacked}/actions`,'POST',{type:'takeDamage',amount:100});await act(stacked,{...sync,id:r.id});
 }
 const excluded=await create(3);await act(excluded,check(await cast(excluded)));const pending=surge(await read(excluded)).records[0];await act(excluded,{ability:'wild-surge-roll',id:pending.id,rolls:[70]});await act(excluded,{ability:'wild-surge-effect',id:pending.id,veil:{others:[],allCreaturesInRange:true}});assert.equal(surge(await read(excluded)).veils![0].targets.length,0);assert(!activeConditions(await read(excluded),combat(await read(excluded))).has('invisible'));
 const seed=readCombatState(null);seed.classState.sorcerer.surge={records:[],invisibility:{sourceId:crypto.randomUUID(),seconds:60}};const empty=await create(3,{combat_state_json:JSON.stringify(seed)});assert(activeConditions(await read(empty),combat(await read(empty))).has('invisible'));
 console.log('PASS area invisibility API: both rolls, full range, self/others, independent endings, attack advantage, casting, overlapping effects, timers, replay and persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
