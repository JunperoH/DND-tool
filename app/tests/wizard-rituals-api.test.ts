import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
const base=process.env.API_BASE!;
if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use the isolated test stack');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(path, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(record:{combat_state_json:string})=>readCombatState(record.combat_state_json);
const rituals=(record:{combat_state_json:string})=>combat(record).classState.wizardRituals;
async function action(id:number,selection:ClassCombatSelection,status=200){
 const before=await read(id),command={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:before.revision,selection};
 const response=await req(`/characters/${id}/actions`,'POST',command);assert.equal(response.status,status,await response.clone().text());
 if(status!==200){const after=await read(id);for(const field of ['revision','combat_state_json','spell_slots_used_json','current_hp'])assert.equal(after[field],before[field],`rollback ${field}`);}
 return {record:await response.json(),command};
}
async function runtime(id:number,body:unknown){const response=await req(`/characters/${id}/actions`,'POST',body);assert.equal(response.status,200,await response.clone().text());return response.json();}
async function put(id:number,body:unknown){const response=await req(`/characters/${id}`,'PUT',body);assert.equal(response.status,200,await response.clone().text());return read(id);}
async function create(level=1,classes=[{class_id:'wizard',level}],custom=false){
 const response=await req('/characters','POST',{name:'Wizard ritual acceptance',race_id:'human',class_id:'wizard',level:classes.reduce((n,c)=>n+c.level,0),max_hp:40,current_hp:40,
  ability_scores_json:'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}',spell_slots_total_json:'[2,0,0,0,0,0,0,0,0]',spell_slots_used_json:'[2,0,0,0,0,0,0,0,0]',
  _inventory:[{custom_name:'10 gp familiar components',quantity:2}],_classes:classes,_features:[{feature_id:'spellcasting-wizard',name:'Wizard Spellcasting',is_custom:custom?1:0}],
  _spells:['detect-magic','alarm','find-familiar','identify','magic-missile','speak-with-animals','shield'].map(spell_id=>({spell_id,spellcasting_source:'wizard',is_prepared:0}))});
 assert.equal(response.status,201);const id=(await response.json()).id;ids.push(id);return id;
}
const start=(spellId:string):ClassCombatSelection=>({ability:'start-wizard-ritual',spellId,bookAndComponents:true});
const finish=(ritualId:string):ClassCombatSelection=>({ability:'finish-wizard-ritual',ritualId,maintainedCasting:true});
try{
 const id=await create();await action(id,start('magic-missile'),400);await action(id,start('speak-with-animals'),400);
 await action(id,{ability:'next-turn'});await action(id,start('detect-magic'),400);await action(id,{ability:'start-own-turn'});
 const begun=await action(id,start('detect-magic')),first=rituals(begun.record)[0];assert.equal(first.seconds,606);assert.equal(first.elapsed,0);assert.equal(combat(begun.record).concentrationCastId,first.id);assert.equal(combat(begun.record).classState.spellCasts.length,0);
 await action(id,start('alarm'),400);await action(id,{ability:'cast-spell',spellId:'magic-missile',castingClass:'wizard',pool:'regular',slotLevel:1},400);
 await action(id,{ability:'prepare-wizard-spells',spells:[],expectedRest:0,studied:true},400);
 const replay=await req(`/characters/${id}/actions`,'POST',begun.command);assert.equal(replay.status,200);assert.equal((await read(id)).revision,begun.record.revision);
 await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});assert.equal(rituals(await read(id))[0].elapsed,6);
 const beforeFinish=await read(id),done=await action(id,finish(first.id)),cast=combat(done.record).classState.spellCasts[0];
 assert.equal(rituals(done.record)[0].elapsed,606);assert.equal(rituals(done.record)[0].status,'completed');assert.equal(cast.ritual!.castingId,first.id);assert.equal(cast.pool,null);assert.equal(cast.effective.castingTime,'606 seconds');assert.equal(cast.original.castingTime,'1 action');assert.equal(cast.castLevel,1);assert.equal(cast.castingClass,'wizard');
 assert.equal(done.record.spell_slots_used_json,beforeFinish.spell_slots_used_json);assert.equal(combat(done.record).concentrationCastId,cast.id);assert.equal(combat(done.record).concentrationElapsedSeconds,0);
 await action(id,finish(first.id),400);
 const effect=await action(id,{ability:'record-wizard-ritual-effect',ritualId:first.id,target:'Self / room',effect:'Detected the aura; concentration maintained',appliedOnTarget:true});
 assert.equal(rituals(effect.record)[0].target,'Self / room');assert.ok(combat(effect.record).classState.events.some(event=>event.summary.includes('Detected the aura')));
 await action(id,{ability:'record-wizard-ritual-effect',ritualId:first.id,target:'Other',effect:'Forged',appliedOnTarget:true},400);
 const forged=combat(await read(id));forged.classState.wizardRituals=[];forged.classState.spellCasts[0].pool='regular';forged.classState.spellCasts[0].ritual=undefined;
 const protectedRecord=await put(id,{combat_state_json:JSON.stringify(forged)});assert.equal(rituals(protectedRecord)[0].effect,rituals(effect.record)[0].effect);assert.equal(combat(protectedRecord).classState.spellCasts[0].ritual!.castingId,first.id);
 const next=await action(id,start('alarm')),alarm=rituals(next.record)[0];assert.equal(alarm.seconds,660);assert.equal(combat(next.record).concentrationCastId,alarm.id);
 const ended=combat(await read(id));ended.concentration='';await put(id,{combat_state_json:JSON.stringify(ended)});assert.equal(rituals(await read(id))[0].status,'interrupted');await action(id,finish(alarm.id),400);
 const familiar=await action(id,{...start('find-familiar'),materials:{items:[{itemKey:(await read(id)).inventory[0].instance_id,quantity:1}],requirementConfirmed:true}});assert.equal(rituals(familiar.record)[0].seconds,4200);
 await runtime(id,{type:'shortRest'});assert.equal(rituals(await read(id))[0].status,'interrupted');await action(id,finish(rituals(familiar.record)[0].id),400);
 const retry=await action(id,start('alarm'));assert.equal(rituals(retry.record)[0].elapsed,0);await action(id,{ability:'cancel-wizard-ritual',ritualId:rituals(retry.record)[0].id});
 const hp=await action(id,start('alarm'));await runtime(id,{type:'takeDamage',amount:40});assert.equal(rituals(await read(id))[0].status,'interrupted');await action(id,finish(rituals(hp.record)[0].id),400);await action(id,start('alarm'),400);await runtime(id,{type:'heal',amount:40});
 const removed=await action(id,start('alarm'));await put(id,{_features:[]});assert.equal(rituals(await read(id))[0].status,'interrupted');await put(id,{_features:[{feature_id:'spellcasting-wizard',name:'Wizard Spellcasting'}]});await action(id,finish(rituals(removed.record)[0].id),400);
 const portable=await action(id,start('identify')),exported=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201);const copy=(await imported.json()).id;ids.push(copy);
 assert.deepEqual(rituals(await read(copy)),rituals(portable.record));await action(copy,finish(rituals(portable.record)[0].id));assert.equal(rituals(await read(id))[0].status,'casting');
 await runtime(id,{type:'longRest'});assert.equal(rituals(await read(id))[0].status,'interrupted');
 const editedHp=await action(id,start('alarm'));await put(id,{current_hp:0});assert.equal(rituals(await read(id))[0].status,'interrupted');await put(id,{current_hp:40});await action(id,finish(rituals(editedHp.record)[0].id),400);
 const downgraded=await action(id,start('alarm'));await put(id,{level:1,class_id:'sorcerer',_classes:[{class_id:'sorcerer',level:1}]});assert.equal(rituals(await read(id))[0].status,'interrupted');await put(id,{class_id:'wizard',_classes:[{class_id:'wizard',level:1}]});await action(id,finish(rituals(downgraded.record)[0].id),400);
 const fake=await create(1,undefined,true);await action(fake,start('alarm'),400);
 const mixed=await create(1,[{class_id:'wizard',level:1},{class_id:'sorcerer',level:2}]);const mixedStart=await action(mixed,start('detect-magic'));await action(mixed,finish(rituals(mixedStart.record)[0].id));
 await put(mixed,{_spells:[{spell_id:'detect-magic',spellcasting_source:'sorcerer',is_prepared:1}]});await action(mixed,start('detect-magic'),400);
 console.log('PASS Wizard rituals API: book/feature/source eligibility, unprepared and exhausted slots, declared casting time, concentration lifecycle, interruptions/retry, effect records, atomic failures, replay, edit protection, copy/import, rest and legal multiclass');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
