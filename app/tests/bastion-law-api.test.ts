import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {readCombatState} from '../shared/combat.js';
import assert from 'node:assert/strict';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Bastion acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:20,current_hp:20,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['clockwork-soul--bastion-of-law--lvl6','font-of-magic','metamagic','metamagic-extended-spell'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);const after=await read(id);if(status!==200)for(const key of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[key],before[key]);return {after,command};}


const ward=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.bastion!;
const createWard=(points=3,extra={})=>({ability:'bastion-of-law',points,target:'self',name:'Self',feet:0,visible:true,...extra});
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const used=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
try{
 const id=await create(6);const first=await act(id,createWard());let r=first.after;assert.equal(used(r),3);assert.equal(ward(r).remaining,3);assert.equal(combat(r).classState.attacks.normalUsed,true);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(used(await read(id)),3);
 await act(id,createWard(),400);await act(id,{ability:'receive-damage',amount:20,bastion:{wardId:ward(r).id,count:4}},400);
 await act(id,{ability:'receive-damage',amount:20,bastion:{wardId:ward(r).id,count:2,rolls:[8]}},400);
 r=(await act(id,{ability:'receive-damage',amount:20,damageType:'fire',resistant:true,bastion:{wardId:ward(r).id,count:2,rolls:[3,4]}})).after;
 assert.equal(r.current_hp,14,'20 minus 7 then resistance floors to 6');assert.equal(ward(r).remaining,1);assert.equal(ward(r).last!.total,7);assert.equal(combat(r).classState.reactionUsed,false);
 await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(ward(await read(id)).remaining,1);
 const oldId=ward(r).id;await turn(id);r=(await act(id,createWard(2,{target:'other',name:'Ally',feet:30}))).after;assert.equal(used(r),5);assert.equal(ward(r).remaining,2);assert.notEqual(ward(r).id,oldId);
 await act(id,{ability:'receive-damage',amount:10,bastion:{wardId:oldId,count:1}},400);await act(id,{ability:'receive-damage',amount:10,bastion:{wardId:ward(r).id,count:1}},400);
 r=(await act(id,{ability:'bastion-external',wardId:ward(r).id,count:2,rolls:[8,8],damageTaken:true})).after;assert.equal(ward(r).remaining,0);assert.equal(ward(r).last!.total,16);assert.equal(r.current_hp,14);
 await act(id,{ability:'bastion-external',wardId:ward(r).id,count:1,damageTaken:true},400);
 const forged=combat(r);forged.classState.sorcerer.bastion!.remaining=5;assert.equal((await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)})).status,200);assert.equal(ward(await read(id)).remaining,0);
 await req(`/characters/${id}/actions`,'POST',{type:'longRest'});assert.equal(ward(await read(id)),undefined);
 for(const extra of [{points:0},{points:6},{feet:31},{visible:false,target:'other'}])await act(id,createWard(1,extra),400);
 for(const level of [1,5])await act(await create(level),createWard(1),400);
 const fake=await create(6,{_features:[{feature_id:'clockwork-soul--bastion-of-law--lvl6',name:'fake',is_custom:1}]});await act(fake,createWard(1),400);
 const poor=await create(6);r=(await act(poor,createWard(5))).after;await turn(poor);await act(poor,createWard(2),400);assert.equal(ward(await read(poor)).id,ward(r).id);
 const down=await create(6);r=(await act(down,createWard(2))).after;await act(down,{ability:'receive-damage',amount:20});assert.equal(ward(await read(down)).remaining,2);r=(await act(down,{ability:'receive-damage',amount:5,bastion:{wardId:ward(r).id,count:2,rolls:[8,8]}})).after;assert.equal(r.death_save_failures,0);assert.equal(ward(r).remaining,0);
 const temp=await create(6,{temp_hp:5});r=(await act(temp,createWard(1))).after;r=(await act(temp,{ability:'receive-damage',amount:10,bastion:{wardId:ward(r).id,count:1,rolls:[8]}})).after;assert.equal(r.current_hp,20);assert.equal(r.temp_hp,3);
 const copied=await (await req(`/characters/${temp}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(ward(copied),ward(await read(temp)));
 const doc=await (await req(`/characters/${temp}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(ward(imported),ward(copied));
 const focus=await create(6,{max_hp:100,current_hp:100,spell_slots_total_json:'[4,3,3]',_spells:[{spell_id:'darkness',spellcasting_source:'sorcerer'}]});await act(focus,createWard(3,{visible:false}));await turn(focus);await act(focus,{ability:'cast-spell',spellId:'darkness',pool:'regular',slotLevel:2});r=await read(focus);
 r=(await act(focus,{ability:'receive-damage',amount:5,bastion:{wardId:ward(r).id,count:1,rolls:[8]}})).after;assert.equal(combat(r).classState.concentrationChecks.length,0);assert.equal(combat(r).concentration,'darkness');
 r=(await act(focus,{ability:'receive-damage',amount:40,bastion:{wardId:ward(r).id,count:2,rolls:[8,8]}})).after;assert.equal(combat(r).classState.concentrationChecks[0].damage,24);assert.equal(combat(r).classState.concentrationChecks[0].dc,12);
 console.log('Bastion API: creation, limits, replacement, typed reduction, temp HP, unconscious use, external dice, rollback, replay, PUT protection and rests passed');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
