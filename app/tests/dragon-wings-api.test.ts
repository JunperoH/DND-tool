import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {dragonFlightSpeed} from '../shared/sorcerer-movement.js';
import {armorEffects} from '../shared/armor-rules.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=14,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'draconic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level}],_features:[{feature_id:'dragon-wings',name:'Dragon Wings'}],...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const wing=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.dragonWings;
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const manifest={ability:'dragon-wings',manifest:true,bonusAvailable:true,clothing:'adapted'};
async function patch(id:number,body:unknown){const r=await req(`/characters/${id}`,'PUT',body);await assertHttpStatus(r, 200);return read(id);}
try{
 const id=await create();await act(id,{...manifest,clothing:undefined},400);
 const first=await act(id,manifest);assert.ok(wing(first.after));assert.equal(dragonFlightSpeed(first.after,combat(first.after)),30);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);
 await act(id,{...manifest,manifest:false},400);await turn(id);await act(id,manifest,400);
 const faster=await patch(id,{custom_overrides_json:'{"speed":45}'});assert.equal(dragonFlightSpeed(faster,combat(faster)),45);
 await act(id,{ability:'apply-self-effect',name:'Pinned',kind:'other',conditions:['grappled']});let r=await read(id);assert.equal(dragonFlightSpeed(r,combat(r)),0);assert.ok(wing(r));
 await act(id,{ability:'end-self-effect',effectId:combat(r).selfEffects[0].id});r=await read(id);assert.equal(dragonFlightSpeed(r,combat(r)),45);
 for(const condition of ['restrained','paralyzed','petrified','stunned','incapacitated']){
  await act(id,{ability:'apply-self-effect',name:`Wings ${condition}`,kind:'other',conditions:[condition]});
  r=await read(id);assert.ok(wing(r),`${condition} does not dismiss Dragon Wings`);
  assert.equal(dragonFlightSpeed(r,combat(r)),condition==='incapacitated'?45:0,condition);
  if(condition!=='restrained')await act(id,{...manifest,manifest:false},400);
  await act(id,{ability:'end-self-effect',effectId:combat(r).selfEffects.find(e=>e.name===`Wings ${condition}`)!.id});
  r=await read(id);assert.equal(dragonFlightSpeed(r,combat(r)),45);
 }
 await req(`/characters/${id}/actions`,'POST',{type:'takeDamage',amount:100});r=await read(id);assert.ok(wing(r));assert.equal(dragonFlightSpeed(r,combat(r)),0);await act(id,{...manifest,manifest:false},400);
 await req(`/characters/${id}/actions`,'POST',{type:'heal',amount:100});r=await read(id);assert.ok(wing(r));assert.equal(dragonFlightSpeed(r,combat(r)),45);
 for(const type of ['shortRest','longRest']){assert.equal((await req(`/characters/${id}/actions`,'POST',{type})).status,200);assert.ok(wing(await read(id)));}
 const original=wing(await read(id)),edited=combat(await read(id));edited.classState.sorcerer.dragonWings=undefined;await patch(id,{combat_state_json:JSON.stringify(edited)});assert.deepEqual(wing(await read(id)),original);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(wing(copy),original);
 const document=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',document)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(wing(imported),original);
 await turn(id);await act(id,{...manifest,manifest:false});assert.equal(wing(await read(id)),undefined);
 await turn(id);await act(id,manifest);await patch(id,{_features:[]});assert.equal(wing(await read(id)),undefined);
 for(const bad of [await create(13),await create(14,{_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:14}]}),await create(14,{_features:[{feature_id:'dragon-wings',name:'Custom',is_custom:1}]})])await act(bad,manifest,400);
 const armor=await create(14,{_inventory:[{equipment_id:'leather-armor',quantity:1,is_equipped:1},{equipment_id:'shield',quantity:1,is_equipped:1}]});
 await act(armor,manifest,400);const worn=armorEffects(await read(armor)).worn.filter(i=>i.kind!=='shield').map(i=>i.key);assert.equal(worn.length,1);
 await act(armor,{...manifest,armorKeys:['fake']},400);await act(armor,{...manifest,armorKeys:worn,clothing:'damage-accepted'});assert.deepEqual(wing(await read(armor))!.armorKeys,worn);
 const shield=await create(14,{_inventory:[{equipment_id:'shield',quantity:1,is_equipped:1}]});await act(shield,manifest);assert.deepEqual(wing(await read(shield))!.armorKeys,[]);
 console.log('PASS Dragon Wings: source/level, bonus action, dynamic speed, movement conditions, unconscious persistence, rests, armor/shield/clothing, replay/rollback, edit protection, copy/import and dismissal');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
