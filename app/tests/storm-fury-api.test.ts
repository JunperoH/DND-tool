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
async function create(level=14,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'storm-sorcery',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level}],_features:['storm-sorcery--storm-fury--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const records=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.stormFury!;
const fury={ability:'storm-fury',attacker:'Ogre',meleeHitNow:true};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create();await act(id,{...fury,meleeHitNow:false},400);await act(id,{ability:'next-turn'});
 const first=await act(id,fury),r=records(first.after)[0];assert.equal(r.damage,14);assert.equal(r.dc,17);assert.ok(combat(first.after).classState.reactionUsed);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,fury,400);
 const save={ability:'storm-fury-save',id:r.id,rolls:[1],bonus:0,feet:15,straightAway:true};
 await act(id,{...save,feet:21},400);await act(id,{...save,advantage:true},400);await act(id,save);assert.equal(records(await read(id))[0].save!.feet,15);assert.equal(records(await read(id))[0].damage,14);await act(id,save,400);
 await act(id,{ability:'storm-fury-applied',id:r.id,appliedToTarget:true});assert.ok(records(await read(id))[0].applied);
 await act(id,{ability:'start-own-turn'});await act(id,{...fury,immune:true});const immune=records(await read(id))[0];assert.equal(immune.damage,0);await act(id,{...save,id:immune.id});assert.equal(records(await read(id))[0].save!.feet,15);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(records(copy),records(await read(id)));
 const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(records(imported),records(await read(id)));
 await turn(id);await act(id,{...fury,resistant:true});const passed=records(await read(id))[0];assert.equal(passed.damage,7);await act(id,{...save,id:passed.id,rolls:[1],bonus:30});assert.equal(records(await read(id))[0].save!.feet,0);assert.equal(records(await read(id))[0].damage,7);
 const blind=await create();await act(blind,{ability:'apply-self-effect',name:'Blind',kind:'other',conditions:['blinded']});await act(blind,fury);
 const hurt=await create();await act(hurt,fury);const pending=records(await read(hurt))[0];await req(`/characters/${hurt}/actions`,'POST',{type:'takeDamage',amount:100});await act(hurt,{...save,id:pending.id});assert.ok(records(await read(hurt))[0].save);await act(hurt,fury,400);
 const concentrating=await create();const cc=combat(await read(concentrating));cc.concentration='Existing concentration';assert.equal((await req(`/characters/${concentrating}`,'PUT',{combat_state_json:JSON.stringify(cc)})).status,200);
 await act(concentrating,{ability:'receive-damage',amount:20});assert.ok(combat(await read(concentrating)).classState.concentrationChecks.length);await act(concentrating,fury);
 const charmed=await create();await act(charmed,{ability:'apply-self-effect',name:'Charmed',kind:'other',conditions:['charmed']});await act(charmed,fury,400);await act(charmed,{...fury,targetNotCharmer:true});
 const mixed=await create(20,{_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:14},{class_id:'fighter',level:6}]});await act(mixed,fury);assert.equal(records(await read(mixed))[0].base,14);assert.equal(records(await read(mixed))[0].dc,18);
 for(const bad of [await create(13),await create(14,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:14}]}),await create(14,{_features:[{feature_id:'storm-sorcery--storm-fury--lvl14',name:'Fake',is_custom:1}]})])await act(bad,fury,400);
 console.log('PASS Storm Fury: reaction/off-turn/replay, source/level, lightning reductions, independent Strength save/push, immunity, no sight requirement, pending after unconsciousness, copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
