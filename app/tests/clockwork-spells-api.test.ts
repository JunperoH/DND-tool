import { assertHttpStatus } from './http-test-response.js';
import {CLOCKWORK_MAGIC,defaultClockworkSpells} from '../shared/clockwork-spells.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Telepathic Speech acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['font-of-magic',CLOCKWORK_MAGIC].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



async function act(id:number,selection:unknown,status=200){const before=await read(id),r=await req(`/characters/${id}/actions`,'POST',{type:'resolveClassAction',expectedRevision:before.revision,requestId:crypto.randomUUID(),selection});await assertHttpStatus(r, status);if(status!==200)assert.equal((await read(id)).combat_state_json,before.combat_state_json);return read(id);}
async function level(id:number,n:number){const r=await req(`/characters/${id}`,'PUT',{level:n,_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level:n}]});await assertHttpStatus(r, 200);}
const replacement={ability:'clockwork-replace',at:2,slot:'alarm',spell:'shield'};
try{
 for(const n of [1,3,5,7,9]){const id=await create(n),r=await read(id),gifts=r.spells.filter((s:{grant_owner_id:string})=>s.grant_owner_id===CLOCKWORK_MAGIC);assert.deepEqual(gifts.map((s:{spell_id:string})=>s.spell_id).sort(),defaultClockworkSpells(n).map(s=>s.spell).sort());assert.ok(gifts.every((s:{name_en:string})=>!!s.name_en));assert.equal(combat(r).classState.sorcerer.learning?.slots.filter(s=>s.spell).length,1);assert.deepEqual(combat(r).classState.sorcerer.learning?.review,[]);assert.equal(combat(r).classState.sorcerer.psionic,undefined);}
 const id=await create(1);await act(id,replacement,400);await level(id,2);await act(id,{...replacement,spell:'charm-person'},400);await act(id,{...replacement,spell:'aid'},400);
 await act(id,{ability:'clockwork-manifestation',choice:6});assert.deepEqual(combat(await read(id)).classState.sorcerer.clockwork?.pending,[2]);let r=await act(id,replacement);assert.ok(r.spells.some((s:{spell_id:string})=>s.spell_id==='shield'));assert.ok(!r.spells.some((s:{spell_id:string})=>s.spell_id==='alarm'));assert.deepEqual(combat(r).classState.sorcerer.learning?.pendingLevels,[2]);await act(id,replacement,400);
 await level(id,1);await level(id,2);await act(id,{...replacement,spell:'mage-armor'},400);await level(id,3);await act(id,{...replacement,at:3,spell:'mage-armor'});r=await act(id,{ability:'cast-spell',spellId:'mage-armor',slotLevel:1,pool:'regular',castingClass:'sorcerer'});assert.equal(combat(r).classState.spellCasts[0].castingClass,'sorcerer');await act(id,{ability:'cast-spell',spellId:'mage-armor',slotLevel:1,psionicSorcery:true,castingClass:'sorcerer'},400);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.sorcerer.clockwork,combat(r).classState.sorcerer.clockwork);assert.equal(combat(copy).classState.sorcerer.clockworkManifest,6);
 const exported=await (await req(`/characters/${id}/export`)).json(),imp=await (await req('/characters/import','POST',exported)).json();ids.push(imp.id);assert.deepEqual(combat(imp).classState.sorcerer.clockwork,combat(r).classState.sorcerer.clockwork);
 const forged=combat(r);forged.classState.sorcerer.clockwork!.pending=[2];await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.deepEqual(combat(await read(id)).classState.sorcerer.clockwork?.pending,[]);
 await level(id,4);await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});await act(id,{...replacement,at:4,spell:'shield'},400);
 const fake=await create(1,{_features:[{feature_id:CLOCKWORK_MAGIC,name:'Fake',is_custom:1}]});assert.ok(!(await read(fake)).spells.some((s:{grant_owner_id:string})=>s.grant_owner_id===CLOCKWORK_MAGIC));await act(fake,{ability:'clockwork-manifestation',choice:1},400);
 console.log('PASS Clockwork Magic: ten grants, known count, separate school/level ledger, manifestation, spell source, no psionic payment, rest, copy/import and edit protection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
