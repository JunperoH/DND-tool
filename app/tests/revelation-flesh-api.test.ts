import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {fleshSpeed,fleshActive} from '../shared/revelation-flesh.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Telepathic Speech acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'aberrant-mind',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}],_features:['font-of-magic','aberrant-mind--revelation-in-flesh--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const manifest={ability:'revelation-in-flesh',benefits:['sight','flight','swim','pliable']};
const forms=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.flesh!;
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create(14);await act(id,{...manifest,benefits:['flight','flight']},400);const first=await act(id,manifest);assert.equal(forms(first.after)[0].remaining,600);assert.equal(JSON.parse(first.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,4);assert.equal(fleshSpeed(first.after,combat(first.after),'flight'),30);assert.equal(fleshSpeed(first.after,combat(first.after),'swim'),60);await act(id,manifest,400);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);
 await act(id,{ability:'apply-self-effect',name:'Grip and fear',kind:'other',conditions:['grappled','frightened']});let r=await read(id);const effect=combat(r).selfEffects.find(e=>e.name==='Grip and fear')!;assert.equal(fleshSpeed(r,combat(r),'flight'),0);await act(id,{ability:'flesh-escape',effectId:effect.id,condition:'grappled',nonmagical:false,movementAvailable:true});r=await read(id);assert.deepEqual(combat(r).selfEffects.find(e=>e.id===effect.id)?.conditions,['frightened']);
 await act(id,{ability:'flesh-move',feet:5,spaceInches:0.5,route:'Gap',movementAvailable:true},400);await act(id,{ability:'flesh-move',feet:5,spaceInches:1,route:'Gap',movementAvailable:true});
 await act(id,{ability:'apply-self-effect',name:'Magic restraint',kind:'spell',fromSpell:true,conditions:['restrained']});r=await read(id);await act(id,{ability:'flesh-escape',effectId:combat(r).selfEffects.find(e=>e.name==='Magic restraint')!.id,condition:'restrained',nonmagical:true,movementAvailable:true},400);
 await act(id,{ability:'apply-self-effect',name:'Stun',kind:'other',conditions:['stunned']});r=await read(id);assert.equal(forms(r)[0].remaining,600);assert.ok(fleshActive(r,combat(r),'sight'));assert.equal(fleshSpeed(r,combat(r),'swim'),0);await act(id,{ability:'flesh-time',seconds:599,elapsedInGame:true});assert.equal(forms(await read(id))[0].remaining,1);await act(id,{ability:'flesh-time',seconds:1,elapsedInGame:true});assert.equal(fleshSpeed(await read(id),combat(await read(id)),'flight'),null);
 const again=await create(14);await act(again,{...manifest,benefits:['flight']});await turn(again);await act(again,{...manifest,benefits:['swim']});r=await read(again);assert.equal(forms(r).length,2);assert.equal(forms(r)[0].remaining,594);assert.equal(forms(r)[1].remaining,600);
 const forged=combat(r);forged.classState.sorcerer.flesh![0].remaining=1;await req(`/characters/${again}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.equal(forms(await read(again))[0].remaining,594);
 const copy=await (await req(`/characters/${again}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(forms(copy),forms(await read(again)));
 const doc=await (await req(`/characters/${again}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(forms(imp),forms(await read(again)));
 await req(`/characters/${again}/actions`,'POST',{type:'shortRest'});assert.ok(forms(await read(again)).every(f=>f.remaining===0));
 for(const bad of [await create(13),await create(14,{_features:[{feature_id:'aberrant-mind--revelation-in-flesh--lvl14',name:'Fake',is_custom:1}]})])await act(bad,manifest,400);
 const down=await create(14);await act(down,manifest);await req(`/characters/${down}/actions`,'POST',{type:'takeDamage',amount:100});r=await read(down);assert.equal(forms(r)[0].remaining,600);assert.equal(fleshSpeed(r,combat(r),'flight'),0);
 const ropes=await create(14);await act(ropes,{...manifest,benefits:['pliable']});await act(ropes,{ability:'apply-self-effect',name:'Rope',kind:'other',conditions:['restrained']});r=await read(ropes);const ropeId=combat(r).selfEffects.find(e=>e.name==='Rope')!.id;await act(ropes,{ability:'flesh-escape',effectId:ropeId,condition:'restrained',nonmagical:false,movementAvailable:true},400);await act(ropes,{ability:'flesh-escape',effectId:ropeId,condition:'restrained',nonmagical:true,movementAvailable:true});
 await req(`/characters/${ropes}`,'PUT',{_features:[]});assert.ok(forms(await read(ropes)).every(f=>f.remaining===0));
 const poor=await create(14);await req(`/characters/${poor}/actions`,'POST',{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:12});await act(poor,manifest,400);
 console.log('PASS Revelation in Flesh: four benefits, costs/bonus/source gates, movement and selective escape, persistent incapacity, separate durations, time/rest, replay and copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
