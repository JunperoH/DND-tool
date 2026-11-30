import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'draconic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level}],_features:['draconic-presence','font-of-magic'].map(feature_id=>({feature_id,name:feature_id})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}

const start={ability:'draconic-presence',mode:'awe',actionAvailable:true};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create(20,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:18},{class_id:'fighter',level:2}],_features:['font-of-magic','draconic-presence','action-surge-1-use'].map(feature_id=>({feature_id,name:feature_id})),_spells:['fire-bolt','thunderwave','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});
 const cast={ability:'cast-spell',spellId:'fire-bolt'};
 const first=await act(id,cast);assert.equal(combat(first.after).classState.attacks.normalUsed,true);assert.equal(combat(first.after).classState.spellCasts[0].actionSource,'normal');
 await act(id,cast,400);await act(id,start,400);await act(id,{ability:'start-attack-action',source:'normal',actionAvailable:true},400);
 await act(id,{...cast,actionSource:'surge'},400);await act(id,{ability:'action-surge'});
 const extra=await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,actionSource:'surge'});assert.equal(combat(extra.after).classState.attacks.surgeAvailable,false);assert.equal(combat(extra.after).classState.spellCasts[0].actionSource,'surge');
 assert.equal((await req(`/characters/${id}/actions`,'POST',extra.command)).status,200);
 await act(id,{...cast,actionSource:'surge'},400);
 await act(id,{ability:'next-turn'});await act(id,cast,400);await act(id,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1});
 await act(id,{ability:'start-own-turn'});await act(id,start);await act(id,cast,400);
 await turn(id);await act(id,{ability:'start-attack-action',source:'normal',actionAvailable:true});await act(id,cast,400);
 const poor=await create(5,{_spells:[{spell_id:'thunderwave',spellcasting_source:'sorcerer'}]});
 await act(poor,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:9},400);assert.equal(combat(await read(poor)).classState.attacks.normalUsed,false);
 console.log('PASS shared spell actions: normal cast blocks spell/attack/presence, Action Surge pays once, reaction out of turn, turn reset and failure rollback');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
