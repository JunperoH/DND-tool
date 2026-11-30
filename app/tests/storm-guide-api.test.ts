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
async function create(level=6,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'storm-sorcery',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level}],_features:['storm-sorcery--storm-guide--lvl6'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}


const guide=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.stormGuide;
const rain={ability:'storm-guide',mode:'rain',raining:true},wind={ability:'storm-guide',mode:'wind',windy:true,direction:'East'};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create();await act(id,{...rain,raining:false},400);const first=await act(id,rain);assert.ok(guide(first.after)!.rain);assert.ok(combat(first.after).classState.attacks.normalUsed);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,rain,400);
 await act(id,{...wind,windy:false},400);await act(id,wind);assert.equal(guide(await read(id))!.wind!.ownEnds,2);await act(id,{ability:'storm-guide',mode:'end-rain'},400);
 await act(id,{ability:'next-turn'});assert.equal(guide(await read(id))!.wind!.ownEnds,1);await act(id,wind,400);await act(id,{ability:'start-own-turn'});assert.ok(guide(await read(id))!.wind);
 await act(id,{ability:'next-turn'});assert.equal(guide(await read(id))!.wind,null);assert.ok(guide(await read(id))!.rain);await act(id,{ability:'start-own-turn'});
 await act(id,{ability:'storm-guide',mode:'end-rain'});assert.equal(guide(await read(id))!.rain,false);
 await turn(id);await act(id,rain);await act(id,wind);const original=guide(await read(id));
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(guide(copy),original);
 const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(guide(imported),original);
 await act(id,{ability:'apply-self-effect',name:'Incapacitated',kind:'other',conditions:['incapacitated']});assert.ok(guide(await read(id))!.rain);await act(id,wind,400);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{type:'shortRest'})).status,200);assert.ok(guide(await read(id))!.rain);assert.equal(guide(await read(id))!.wind,null);
 for(const bad of [await create(5),await create(6,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:6}]}),await create(6,{_features:[{feature_id:'storm-sorcery--storm-guide--lvl6',name:'Fake',is_custom:1}]})])await act(bad,rain,400);
 console.log('PASS Storm Guide: weather confirmation, actions/bonus, source/level, end-next-own-turn, persistent rain, incapacitation, rest, copy/import, replay/rollback');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
