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
 for(const roll of [75,76]){
  const subject=await create(3,{_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}]});await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const selection={ability:'wild-surge-effect',id:source,glow:{includeSelf:roll===76,scopeConfirmed:true}};await act(subject,{...selection,glow:undefined},400);await act(subject,{...selection,glow:{...selection.glow,scopeConfirmed:false}},400);
  const before=await read(subject),result=await act(subject,selection),r=surge(result.after).glows![0];assert.equal(r.seconds,60);assert.equal(r.targets.length,0);assert(!activeConditions(result.after,combat(result.after)).has('blinded'));
  for(const k of ['spell_slots_used_json','feature_resources_json'])assert.equal(result.after[k],before[k]);assert.deepEqual(combat(result.after).classState.spellCasts,combat(before).classState.spellCasts);assert.deepEqual(combat(result.after).classState.attacks,combat(before).classState.attacks);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',result.command)).status,200);await act(subject,selection,400);
  const end={ability:'wild-surge-glow-turn',id:r.id,name:'Ally',feet:5,immune:false,targetTurnEnded:true};await act(subject,end,400);await act(subject,{ability:'next-turn'});assert.equal(activeConditions(await read(subject),combat(await read(subject))).has('blinded'),roll===76);
  await act(subject,{...end,name:'Wild Surge acceptance'},400);await act(subject,{...end,feet:6},400);await act(subject,{...end,targetTurnEnded:false},400);await act(subject,end);await act(subject,end,400);
  const sync={ability:'wild-surge-glow-sync',id:r.id,name:'Ally',currentStateOnTarget:true};await act(subject,sync);await act(subject,sync,400);
  await act(subject,{...end,name:'Immune',immune:true});assert.equal(surge(await read(subject)).glows![0].targets[1].blind,false);
  await act(subject,{ability:'next-turn'});await act(subject,{...end,feet:20});assert.equal(surge(await read(subject)).glows![0].targets[0].blind,false,'Leaving range only ends blindness at target turn end');
  await act(subject,{ability:'next-turn'});await act(subject,end);assert.equal(surge(await read(subject)).glows![0].targets[0].blind,true);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).glows,surge(await read(subject)).glows);
  await act(subject,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});assert.equal(surge(await read(subject)).glows![0].targets[0].blind,true,'Light expiry does not end already triggered blindness');assert.equal(activeConditions(await read(subject),combat(await read(subject))).has('blinded'),roll===76);
  await act(subject,{ability:'start-own-turn'});if(roll===76){const attacked=(await act(subject,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[5,16]})).after;assert.equal(combat(attacked).history[0].mode,'disadvantage');}
  await act(subject,{ability:'next-turn'});assert(!activeConditions(await read(subject),combat(await read(subject))).has('blinded'));await act(subject,end);assert.equal(surge(await read(subject)).glows![0].targets[0].blind,false);await act(subject,{...end,name:'New target'},400);
  await req(`/characters/${subject}/actions`,'POST',{type:'takeDamage',amount:100});await act(subject,sync);
  const stacked=combat(imported);stacked.classState.sorcerer.surge!.glows!.push({...structuredClone(r),id:crypto.randomUUID()});const other=await create(3,{combat_state_json:JSON.stringify(stacked)});await act(other,{ability:'next-turn'});await act(other,{...end,name:'Overlap'});assert(surge(await read(other)).glows!.every(v=>v.targets.some(t=>t.name==='Overlap'&&t.blind)));
 }
 console.log('PASS surge glow API: turn-end only, 5-ft boundary, self ruling, blindness duration, repeat protection, immunity, expiry, overlapping effects, disadvantage and persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
