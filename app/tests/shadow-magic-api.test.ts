import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {readCombatState} from '../shared/combat.js';
import {shadowVisions,SHADOW_DARKVISION} from '../shared/shadow-magic.js';
import assert from 'node:assert/strict';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'shadow-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level}],_features:['shadow-magic--eyes-of-the-dark--lvl1','font-of-magic','metamagic','metamagic-extended-spell'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
const spent=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);const after=await read(id);if(status!==200)for(const key of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[key],before[key]);return {after,command};}
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const cast={ability:'cast-spell',spellId:'darkness',castingClass:'sorcerer',shadowDarkness:true,slotLevel:2};
try{
 const id=await create(1), original=await read(id);
 assert.deepEqual(shadowVisions(original,['darkvision']),['darkvision',SHADOW_DARKVISION]);
 assert.deepEqual(shadowVisions(original,[SHADOW_DARKVISION,SHADOW_DARKVISION]),[SHADOW_DARKVISION]);
 for(const bad of [await create(1,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:1}]}),await create(1,{_features:[]}),await create(1,{_features:[{feature_id:'shadow-magic--eyes-of-the-dark--lvl1',name:'fake',is_custom:1}]})])assert.deepEqual(shadowVisions(await read(bad),[SHADOW_DARKVISION,'darkvision']),['darkvision']);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(shadowVisions(copy,[]),[SHADOW_DARKVISION]);
 const doc=await (await req(`/characters/${id}/export`)).json(), imported=await (await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(shadowVisions(imported,[]),[SHADOW_DARKVISION]);

 const gifted=await create(3,{_spells:['shield','mage-armor','sleep','magic-missile'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),spell_slots_total_json:'[4,2]'});
 let c=await read(gifted);assert.equal(c.spells.filter((s:{spell_id:string})=>s.spell_id==='darkness').length,1);assert.equal(combat(c).classState.sorcerer.learning!.slots.filter(s=>s.spell).length,4);assert.deepEqual(combat(c).classState.sorcerer.learning!.review,[]);
 assert.ok(!(await read(id)).spells.some((s:{spell_id:string})=>s.spell_id==='darkness'));
 for(const extra of [{pool:'regular'},{slotLevel:3},{spellId:'shield'},{castingClass:'wizard'},{wizardCasting:'mastery'}])await act(gifted,{...cast,...extra},400);
 const beforeSlots=(await read(gifted)).spell_slots_used_json;const first=await act(gifted,cast);c=first.after;assert.equal(spent(c),2);assert.deepEqual([0,1].map(i=>(JSON.parse(c.spell_slots_used_json)||[])[i]??0),[0,1].map(i=>(JSON.parse(beforeSlots)||[])[i]??0));assert.equal(combat(c).classState.spellCasts[0].pool,null);assert.equal(combat(c).classState.spellCasts[0].sorceryPoints,2);assert.equal(combat(c).classState.sorcerer.shadowDarkness!.castId,first.command.requestId);assert.equal(combat(c).classState.sorcerer.shadowDarkness!.remainingSeconds,600);
 assert.equal((await req(`/characters/${gifted}/actions`,'POST',first.command)).status,200);assert.equal(spent(await read(gifted)),2);
 const copied=await (await req(`/characters/${gifted}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(combat(copied).classState.sorcerer.shadowDarkness,combat(c).classState.sorcerer.shadowDarkness);
 const exported=await (await req(`/characters/${gifted}/export`)).json(),restored=await (await req('/characters/import','POST',exported)).json();ids.push(restored.id);assert.deepEqual(combat(restored).classState.sorcerer.shadowDarkness,combat(c).classState.sorcerer.shadowDarkness);
 const edited=combat(c);edited.classState.sorcerer.shadowDarkness!.remainingSeconds=1200;edited.classState.spellCasts[0].shadowDarkness=undefined;assert.equal((await req(`/characters/${gifted}`,'PUT',{combat_state_json:JSON.stringify(edited)})).status,200);assert.equal(combat(await read(gifted)).classState.sorcerer.shadowDarkness!.remainingSeconds,600);assert.equal(combat(await read(gifted)).classState.spellCasts[0].shadowDarkness,true);
 await act(gifted,{ability:'shadow-darkness-time',seconds:599,elapsedInGame:true});assert.equal(combat(await read(gifted)).classState.sorcerer.shadowDarkness!.remainingSeconds,1);
 await act(gifted,{ability:'shadow-darkness-time',seconds:1,elapsedInGame:true});assert.equal(combat(await read(gifted)).concentration,'');assert.equal(combat(await read(gifted)).classState.sorcerer.shadowDarkness,undefined);
 await turn(gifted);await act(gifted,cast,400);assert.equal(spent(await read(gifted)),2);
 await act(gifted,{ability:'cast-spell',spellId:'darkness',castingClass:'sorcerer',pool:'regular',slotLevel:2});assert.equal(combat(await read(gifted)).classState.sorcerer.shadowDarkness,undefined);assert.equal(JSON.parse((await read(gifted)).spell_slots_used_json)[1],1);
 assert.equal((await req(`/characters/${gifted}/actions`,'POST',{type:'longRest'})).status,200);await act(gifted,cast);await req(`/characters/${gifted}/actions`,'POST',{type:'takeDamage',amount:100});assert.equal(combat(await read(gifted)).classState.sorcerer.shadowDarkness,undefined);
 const early=await create(2,{_spells:[{spell_id:'darkness',spellcasting_source:'sorcerer'}]});await act(early,cast,400);

 const extended=await create(3,{_spells:[],_features:['font-of-magic','metamagic-1','metamagic-extended-spell','shadow-magic--eyes-of-the-dark--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',option_type:'class_feature',option_id:'metamagic-extended-spell',level:3}]});
 const ex=(await act(extended,{...cast,metamagic:'extended'})).after;assert.equal(spent(ex),3);assert.equal(combat(ex).classState.sorcerer.shadowDarkness!.remainingSeconds,1200);await act(extended,{ability:'shadow-darkness-time',seconds:1200,elapsedInGame:true});assert.equal(combat(await read(extended)).concentration,'');
 const replaced=await create(6,{spell_slots_total_json:'[4,3,3]',_spells:[{spell_id:'fly',spellcasting_source:'sorcerer'}]});await act(replaced,cast);await turn(replaced);await act(replaced,{ability:'cast-spell',spellId:'fly',pool:'regular',slotLevel:3});assert.equal(combat(await read(replaced)).classState.sorcerer.shadowDarkness,undefined);
 const history=await create(6,{_spells:[{spell_id:'mage-hand',spellcasting_source:'sorcerer'}]});await act(history,cast);for(let i=0;i<21;i++){await turn(history);await act(history,{ability:'cast-spell',spellId:'mage-hand'});}assert.ok(combat(await read(history)).classState.sorcerer.shadowDarkness);await act(history,{ability:'shadow-darkness-time',seconds:600,elapsedInGame:true});assert.equal(combat(await read(history)).concentration,'');

 for(const extra of [{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:3}]},{_features:[{feature_id:'font-of-magic',name:'Font'},{feature_id:'shadow-magic--eyes-of-the-dark--lvl1',name:'Fake',is_custom:1}]}]){const wrong=await create(3,{_spells:[{spell_id:'darkness',spellcasting_source:'sorcerer'}],...extra});await act(wrong,cast,400);}
 const upgrade=await create(2,{_spells:[]});assert.equal((await req(`/characters/${upgrade}`,'PUT',{level:3,_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level:3}]})).status,200);assert.ok((await read(upgrade)).spells.some((s:{spell_id:string})=>s.spell_id==='darkness'));await act(upgrade,cast);await req(`/characters/${upgrade}/actions`,'POST',{type:'shortRest'});assert.equal(combat(await read(upgrade)).classState.sorcerer.shadowDarkness,undefined);
 const normal=await create(3,{_spells:['darkness','shield','sleep','magic-missile','mage-armor'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});assert.deepEqual(combat(await read(normal)).classState.sorcerer.learning!.review,[]);assert.equal(combat(await read(normal)).classState.sorcerer.learning!.slots.filter(s=>s.spell).length,4);
 console.log('PASS shadow Darkness: fixed grant excludes known count; 2 SP vs slot; source, level, payment rollback; replay, expiry, concentration loss, copy/import and edit protection');
 console.log('PASS shadow vision: first level, real source, custom rejection, existing vision preserved, copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
