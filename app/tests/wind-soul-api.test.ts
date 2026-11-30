import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {windSoulFlight} from '../shared/wind-soul.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'storm-sorcery',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level}],_features:['storm-sorcery--wind-soul--lvl18'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const soul=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.windSoul;
const share={ability:'wind-soul',targets:['Guard','Scout'],within30:true};
const speed=(r:Parameters<typeof windSoulFlight>[0])=>windSoulFlight(r,combat(r));
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create();assert.equal(speed(await read(id)),60);await act(id,{...share,within30:false},400);await act(id,{...share,targets:Array.from({length:8},(_,i)=>`Target ${i}`)},400);await act(id,{...share,targets:['Guard','guard']},400);
 const first=await act(id,share);assert.equal(speed(first.after),30);assert.equal(soul(first.after)!.share!.remaining,3600);assert.equal(soul(first.after)!.share!.limit,7);assert.ok(combat(first.after).classState.attacks.normalUsed);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,share,400);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(soul(copy),soul(first.after));
 const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(soul(imported),soul(first.after));
 await act(id,{ability:'apply-self-effect',name:'Grappled',kind:'other',conditions:['grappled']});assert.equal(speed(await read(id)),0);assert.equal(soul(await read(id))!.share!.remaining,3600);await act(id,{ability:'end-self-effect',effectId:combat(await read(id)).selfEffects[0].id});assert.equal(speed(await read(id)),30);
 await req(`/characters/${id}/actions`,'POST',{type:'takeDamage',amount:100});assert.equal(speed(await read(id)),0);assert.equal(soul(await read(id))!.share!.remaining,3600);await req(`/characters/${id}/actions`,'POST',{type:'heal',amount:100});assert.equal(speed(await read(id)),30);
 await act(id,{ability:'wind-soul-time',seconds:3599,elapsedInGame:true});assert.equal(speed(await read(id)),30);await act(id,{ability:'wind-soul-time',seconds:1,elapsedInGame:true});assert.equal(speed(await read(id)),60);assert.ok(soul(await read(id))!.used);
 await turn(id);await act(id,share,400);
 for(const type of ['shortRest','longRest']){assert.equal((await req(`/characters/${id}/actions`,'POST',{type})).status,200);assert.equal(soul(await read(id))!.used,false);assert.equal(speed(await read(id)),60);await act(id,share);assert.equal(speed(await read(id)),30);}
 const edited=combat(await read(id));edited.classState.sorcerer.windSoul!.used=false;edited.classState.sorcerer.windSoul!.share!.remaining=0;assert.equal((await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(edited)})).status,200);assert.equal(soul(await read(id))!.used,true);assert.equal(speed(await read(id)),30);
 for(const bad of [await create(17),await create(18,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:18}]}),await create(18,{_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Fake',is_custom:1}]})]){assert.equal(speed(await read(bad)),null);await act(bad,share,400);}
 console.log('PASS Wind Soul: 60/30 flight, sharing cap/range/actions, mobility conditions, persistent grants, 3600 expiry, rest recovery, replay/rollback, edit protection, copy/import and source gates');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
