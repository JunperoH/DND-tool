import { trackedCreationBody } from './tracked-api-fixture.js';
import {movementSpeeds} from '../shared/movement-speeds.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}
const move=(feet:number,locomotion='walk',difficult=false)=>({ability:'ordinary-move',feet,locomotion,difficult,route:'Across the courtyard',pathConfirmed:true});
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const id=await create(3),receive={ability:'longstrider-receive',caster:'Scene druid',remainingSeconds:60,selfTargetAndSpellResolved:true};
 await act(id,{...receive,remainingSeconds:3601},400);
 const first=await act(id,receive);assert.equal(movementSpeeds(first.after,combat(first.after)).walk,40);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);
 const second=await act(id,{...receive,remainingSeconds:120});assert.equal(movementSpeeds(second.after,combat(second.after)).walk,40,'overlap is not +20');
 await act(id,move(35));await act(id,{ability:'longstrider-time',seconds:60,elapsedInGame:true});assert.equal(movementSpeeds(await read(id),combat(await read(id))).walk,40);
 const active=combat(await read(id)).classState.longstrider!.find(e=>e.seconds>0)!;await act(id,{ability:'longstrider-end',id:active.id,dispelResolved:true});assert.equal(movementSpeeds(await read(id),combat(await read(id))).walk,30);
 await act(id,move(1),400);assert.equal(combat(await read(id)).classState.movement!.spent,35,'ending a speed benefit does not refund movement');
 const imported=await create(3,{combat_state_json:(await read(id)).combat_state_json});assert.deepEqual(combat(await read(imported)).classState.longstrider,combat(await read(id)).classState.longstrider);
 const mage=await create(3,{class_id:'wizard',_classes:[{class_id:'wizard',level:3}],_spells:[{spell_id:'longstrider',spellcasting_source:'wizard',is_prepared:1}]});
 await act(mage,{ability:'cast-spell',spellId:'longstrider',pool:'regular',slotLevel:1});const cast=combat(await read(mage)).classState.spellCasts[0];
 await act(mage,{...receive,castId:cast.id,remainingSeconds:7200,extended:true},400);
 const applied=await act(mage,{...receive,castId:cast.id,remainingSeconds:3600});assert.equal(movementSpeeds(applied.after,combat(applied.after)).walk,40);await act(mage,{...receive,castId:cast.id},400);
 await act(mage,{ability:'longstrider-time',seconds:3600,elapsedInGame:true});await act(mage,{...receive,castId:cast.id},400);
 const storm=await create(18,{subclass_id:'storm-sorcery',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:18}],_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Wind Soul'}]});
 await act(storm,receive);await turn(storm);assert.equal(combat(await read(storm)).classState.longstrider![0].seconds,54);assert.equal(movementSpeeds(await read(storm),combat(await read(storm))).fly,70);await act(storm,move(70,'fly'));await act(storm,move(1,'fly'),400);
 const resting=await create(3);await act(resting,{...receive,remainingSeconds:7200,extended:true});
 const beforeRest=await read(resting),restResponse=await req(`/characters/${resting}/actions`,'POST',{type:'shortRest',requestId:crypto.randomUUID(),expectedRevision:beforeRest.revision});assert.equal(restResponse.status,200,await restResponse.clone().text());assert.equal(combat(await read(resting)).classState.longstrider![0].seconds,3600);
 const edited=combat(await read(resting));edited.classState.longstrider=[];const editResponse=await req(`/characters/${resting}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.equal(editResponse.status,200,await editResponse.clone().text());assert.equal(combat(await read(resting)).classState.longstrider![0].seconds,3600);
 const unconscious=await create(3,{current_hp:0});await act(unconscious,receive);await act(unconscious,{ability:'longstrider-time',seconds:60,elapsedInGame:true});assert.equal(combat(await read(unconscious)).classState.longstrider![0].seconds,0);
 console.log('PASS Longstrider API: recorded casting and scene source, fixed duration, overlap, timed expiry, dispel, shared spending, duplicate and import');
}finally{for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
