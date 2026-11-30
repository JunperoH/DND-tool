import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=3,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'storm-sorcery',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level}],_features:['storm-sorcery--wind-speaker--lvl1','storm-sorcery--tempestuous-magic--lvl1','spellcasting-sorcerer'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}

const flight={timing:'before',feet:10,route:'Ground to balcony',movementAvailable:true};
const cast={ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,tempestuous:flight};
const receipt=(r:{combat_state_json:string})=>combat(r).classState.spellCasts[0];
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create();assert.ok((await read(id)).derived.snapshot.languages.includes('primordial'));
 await act(id,{...cast,tempestuous:{...flight,feet:11}},400);await act(id,{...cast,tempestuous:{...flight,route:''}},400);
 const first=await act(id,cast);assert.deepEqual(receipt(first.after).tempestuous,flight);assert.equal(combat(first.after).classState.attacks.bonusUsed,true);assert.equal(JSON.parse(first.after.spell_slots_used_json)[0],1);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,cast,400);assert.equal(JSON.parse((await read(id)).spell_slots_used_json)[0],1);
 await turn(id);await act(id,{...cast,tempestuous:{...flight,timing:'after',feet:5}});assert.equal(receipt(await read(id)).tempestuous!.timing,'after');
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(receipt(copy).tempestuous,receipt(await read(id)).tempestuous);
 const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(receipt(imported).tempestuous,receipt(await read(id)).tempestuous);
 await turn(id);await act(id,{ability:'cast-spell',spellId:'fire-bolt',tempestuous:flight},400);
 await act(id,{...cast,spellId:'misty-step',slotLevel:2},400);assert.equal(combat(await read(id)).classState.spellTiming.bonus,false);
 await act(id,{ability:'next-turn'});await act(id,cast,400);await act(id,{ability:'start-own-turn'});
 await act(id,{ability:'apply-self-effect',name:'Grappled',kind:'other',conditions:['grappled']});await act(id,cast,400);
 await act(id,{ability:'end-self-effect',effectId:combat(await read(id)).selfEffects[0].id});await act(id,{...cast,tempestuous:undefined});assert.equal(receipt(await read(id)).tempestuous,undefined);
 const afterId=await create();await act(afterId,{...cast,tempestuous:undefined});const castId=receipt(await read(afterId)).id;
 const after={ability:'tempestuous-after-cast',castId,feet:7,route:'Balcony to ground',movementAvailable:true,immediatelyAfterCasting:true};
 assert.equal(combat(await read(afterId)).classState.sorcerer.tempestuousWindow!.castId,castId);
 await act(afterId,{ability:'spell-roll-damage',castId,index:0,rolls:[[1,2]]});assert.ok(combat(await read(afterId)).classState.sorcerer.tempestuousWindow);
 await act(afterId,{...after,castId:crypto.randomUUID()},400);await act(afterId,{...after,immediatelyAfterCasting:false},400);
 const moved=await act(afterId,after);assert.equal(receipt(moved.after).tempestuous!.timing,'after');assert.equal(receipt(moved.after).tempestuous!.feet,7);assert.equal(JSON.parse(moved.after.spell_slots_used_json)[0],1);assert.equal(combat(moved.after).classState.sorcerer.tempestuousWindow,undefined);
 assert.equal((await req(`/characters/${afterId}/actions`,'POST',moved.command)).status,200);await act(afterId,after,400);
 for(const kind of ['turn','other-cast','rest']){
  const fresh=kind==='other-cast'?await create(5,{_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:3},{class_id:'fighter',level:2}],_features:['storm-sorcery--tempestuous-magic--lvl1','spellcasting-sorcerer','action-surge-1-use'].map(feature_id=>({feature_id,name:feature_id}))}):await create();
  if(kind==='other-cast')await act(fresh,{ability:'action-surge'});
  await act(fresh,{...cast,tempestuous:undefined});const prev=receipt(await read(fresh)).id;
  if(kind==='turn')await turn(fresh);else if(kind==='other-cast')await act(fresh,{ability:'cast-spell',spellId:'fire-bolt',actionSource:'surge'});else assert.equal((await req(`/characters/${fresh}/actions`,'POST',{type:'shortRest'})).status,200);
  await act(fresh,{...after,castId:prev},400);assert.equal(combat(await read(fresh)).classState.sorcerer.tempestuousWindow,undefined);
 }
 const bad=await create(3,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:3}]});await act(bad,cast,400);assert.ok(!(await read(bad)).derived.snapshot.languages.includes('primordial'));
 const fake=await create(3,{_features:[{feature_id:'storm-sorcery--tempestuous-magic--lvl1',name:'Fake',is_custom:1}]});await act(fake,cast,400);
 const mixed=await create(4,{_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:1},{class_id:'wizard',level:3}],_spells:[{spell_id:'magic-missile',spellcasting_source:'wizard',is_prepared:1}]});await act(mixed,{...cast,spellId:'magic-missile',castingClass:'wizard'});assert.equal(receipt(await read(mixed)).castingClass,'wizard');
 console.log('PASS Storm Sorcery: Primordial, actual before/after casts, 10 ft limit, bonus action, cantrip/bonus spell/off-turn/grapple rejection, rollback/replay, cross-class casting, copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
