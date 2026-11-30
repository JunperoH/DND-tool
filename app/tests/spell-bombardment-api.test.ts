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
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Spell Bombardment acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--spell-bombardment--lvl18'].map(feature_id=>({feature_id,name:feature_id})),_spells:['fireball','fire-bolt','scorching-ray'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const session=(r:{combat_state_json:string})=>combat(r).classState.spellRolls.at(-1)!;
const damage=(r:{combat_state_json:string})=>session(r).instances[0].damage!;
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
async function fire(id:number,rolls=[6,1,1,1,1,1,1,1]){await act(id,{ability:'cast-spell',spellId:'fireball',pool:'regular',slotLevel:3});const r=await read(id);await act(id,{ability:'spell-roll-damage',castId:session(r).cast.id,index:0,triggerConfirmed:true,rolls:[rolls]});}
const add=(r:{combat_state_json:string},extra={})=>({ability:'spell-bombardment',castId:session(r).cast.id,index:0,damageId:damage(r).id,expectedDamageRevision:damage(r).revision,part:0,die:0,roll:4,...extra});
try{
 const id=await create();await fire(id);let r=await read(id);const original=damage(r).total;await act(id,add(r,{die:1}),400);await act(id,add(r,{roll:7}),400);
 const first=await act(id,add(r));assert.equal(damage(first.after).total,original+4);assert.equal(damage(first.after).parts[0].dice[0].value,6);assert.equal(damage(first.after).parts[0].dice.at(-1)!.value,4);assert.equal(damage(first.after).revision,2);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,add(await read(id)),400);
 // Preserve the adjusted record through target setup and copy/export.
 await act(id,{ability:'spell-roll-targets',castId:session(first.after).cast.id,targets:['Guard'],eligibleTargets:true});
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(damage(copy),damage(await read(id)));
 const doc=await (await req(`/characters/${id}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(damage(imp),damage(await read(id)));
 const edited=combat(await read(id));edited.classState.sorcerer.bombardmentTurn=undefined;edited.classState.spellRolls[0].instances[0].damage!.bombardment=undefined;await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.ok(damage(await read(id)).bombardment);assert.equal(combat(await read(id)).classState.sorcerer.bombardmentTurn,combat(await read(id)).classState.turn);
 await turn(id);await fire(id);r=await read(id);await act(id,add(r,{roll:6}));assert.equal(damage(await read(id)).total,19);await act(id,add(await read(id)),400);
 const stale=await create();await fire(stale);r=await read(stale);await turn(stale);await act(stale,add(r),400);
 const rest=await create();await fire(rest);r=await read(rest);await req(`/characters/${rest}/actions`,'POST',{type:'shortRest'});await act(rest,add(r),400);
 const applied=await create();await fire(applied);r=await read(applied);await act(applied,{ability:'spell-roll-applied',castId:session(r).cast.id,index:0,damageId:damage(r).id,expectedDamageRevision:1});await act(applied,add(await read(applied)),400);
 for(const bad of [await create(17),await create(18,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:18}]}),await create(18,{_features:[{feature_id:'wild-magic--spell-bombardment--lvl18',name:'Fake',is_custom:1}]})]){await fire(bad);await act(bad,add(await read(bad)),400);}
 const noMax=await create();await fire(noMax,[1,1,1,1,1,1,1,1]);await act(noMax,add(await read(noMax)),400);
 const two=await create();await act(two,{ability:'cast-spell',spellId:'fireball',pool:'regular',slotLevel:3});const castOne=session(await read(two)).cast.id;await turn(two);await act(two,{ability:'cast-spell',spellId:'fireball',pool:'regular',slotLevel:3});const castTwo=session(await read(two)).cast.id;
 await act(two,{ability:'spell-roll-damage',castId:castOne,index:0,triggerConfirmed:true,rolls:[[6,1,1,1,1,1,1,1]]});const firstDamage=combat(await read(two)).classState.spellRolls.find(v=>v.cast.id===castOne)!.instances[0].damage!;
 await act(two,{ability:'spell-bombardment',castId:castOne,index:0,damageId:firstDamage.id,expectedDamageRevision:1,part:0,die:0,roll:3});
 await act(two,{ability:'spell-roll-damage',castId:castTwo,index:0,triggerConfirmed:true,rolls:[[6,1,1,1,1,1,1,1]]});await act(two,add(await read(two)),400);
 console.log('PASS Spell Bombardment: real damage source, max-face selection, added same-size die, original retained, revision/replay, once-only, turn/rest expiry, applied lock, copy/import and source gates');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
