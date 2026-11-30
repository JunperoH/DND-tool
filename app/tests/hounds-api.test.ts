import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {houndSaveDisadvantage} from '../shared/hound-state.js';
import {readCombatState} from '../shared/combat.js';
import assert from 'node:assert/strict';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'shadow-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level}],_features:['shadow-magic--hound-of-ill-omen--lvl6','font-of-magic','metamagic','metamagic-extended-spell'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
const spent=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);const after=await read(id);if(status!==200)for(const key of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[key],before[key]);return {after,command};}
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}

const pets=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.hounds!;
const summon={ability:'hound-of-ill-omen',target:'Guard',visibleWithin120:true,unoccupiedWithin30:true,initiative:10};
try{
 const id=await create(6,{spell_slots_total_json:'[4,3,3]'});for(const extra of [{visibleWithin120:false},{unoccupiedWithin30:false}])await act(id,{...summon,...extra},400);
 const first=await act(id,summon),pet=pets(first.after)[0];assert.equal(spent(first.after),3);assert.equal(pet.temp,3);assert.equal(pet.hp,37);assert.equal(pet.initiative,12);assert.equal(pet.remaining,300);assert.equal(combat(first.after).concentration,'');assert.ok(combat(first.after).classState.attacks.bonusUsed);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(pets(await read(id)).length,1);await act(id,summon,400);
 await act(id,{ability:'hound-turn',id:pet.id,phase:'start',itsTurn:true});await act(id,{ability:'hound-move',id:pet.id,feet:25,difficult:true,towardTargetDirectly:true,distance:5});assert.equal(pets(await read(id))[0].movement,0);await act(id,{ability:'hound-move',id:pet.id,feet:1,towardTargetDirectly:true,distance:4},400);
 const bite=await act(id,{ability:'hound-attack',id:pet.id,within5:true,ac:20,rolls:[20],damageRolls:[1,2,3,4]});assert.equal(pets(bite.after)[0].attacks[0].damage,13);await act(id,{ability:'hound-attack',id:pet.id,within5:true,ac:10},400);
 await act(id,{ability:'hound-bite-save',id:pet.id,attackId:bite.command.requestId,bonus:0,rolls:[1]});assert.equal(pets(await read(id))[0].attacks[0].save!.passed,false);await act(id,{ability:'hound-applied',id:pet.id,attackId:bite.command.requestId,appliedOnTarget:true});
 await act(id,{ability:'hound-turn',id:pet.id,phase:'end',itsTurn:true,insideObject:true});assert.equal(pets(await read(id))[0].temp,0);assert.equal(pets(await read(id))[0].hp,35);
 assert.ok(houndSaveDisadvantage(combat(await read(id)),'Guard'));assert.ok(!houndSaveDisadvantage(combat(await read(id)),'Other'));
 await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,targets:{targets:[{name:'Guard',metamagic:false},{name:'Other',metamagic:false}],eligibleTargets:true,carefulSavesNow:false,targetNotCharmer:false}});const castId=combat(await read(id)).classState.spellSaves[0].cast.id;
 await act(id,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'con',result:'roll',rolls:[20]},400);await act(id,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'con',result:'roll',rolls:[20,1],note:'n'.repeat(500)});const save=combat(await read(id)).classState.spellSaves[0].targets[0].saves[0];assert.equal(save.mode,'disadvantage');assert.deepEqual(save.houndIds,[pet.id]);assert.equal(save.note.length,500);
 await act(id,{ability:'spell-target-save',castId,index:1,number:1,saveAbility:'con',result:'roll',rolls:[20]});assert.equal(combat(await read(id)).classState.spellSaves[0].targets[1].saves[0].mode,'normal');
 await act(id,{ability:'hound-position',id:pet.id,distance:10,confirmed:true});
 await act(id,{ability:'spell-save-applied',castId,index:0,saveId:save.id});
 assert.deepEqual(combat(await read(id)).classState.spellSaves[0].targets[0].saves[0].houndIds,[pet.id],
  'applying the saved result preserves which hound was present when it was rolled');
 await act(id,{ability:'hound-position',id:pet.id,distance:5,confirmed:true});
 await turn(id);await act(id,{...summon,target:'Other'});assert.equal(pets(await read(id)).filter(p=>!p.ended).length,2);assert.equal(spent(await read(id)),6);
 const copied=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(pets(copied),pets(await read(id)));const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(pets(imported),pets(copied));
 const forged=combat(await read(id));forged.classState.sorcerer.hounds![0].hp=37;await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.equal(pets(await read(id))[0].hp,35);
 await req(`/characters/${id}/actions`,'POST',{type:'takeDamage',amount:100});await act(id,{ability:'hound-turn',id:pet.id,phase:'start',itsTurn:true});const oa=await act(id,{ability:'hound-attack',id:pet.id,within5:true,ac:10,reaction:true,provokes:true,packTactics:true,rolls:[1,20],damageRolls:[6,6,6,6]});assert.equal(pets(oa.after)[0].attacks.at(-1)!.damage,27);await act(id,{ability:'hound-attack',id:pet.id,within5:true,ac:10,reaction:true,provokes:true},400);
 await act(id,{ability:'hound-target-zero',id:pet.id,targetAtZero:true});assert.ok(!houndSaveDisadvantage(combat(await read(id)),'Guard'));await act(id,{ability:'hound-bite-save',id:pet.id,attackId:oa.command.requestId,bonus:0,rolls:[20]});
 await act(id,{ability:'hound-time',seconds:300,elapsedInGame:true});assert.ok(pets(await read(id)).every(p=>!!p.ended));
 for(const extra of [{level:5,_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level:5}]},{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:6}]},{_features:[{feature_id:'shadow-magic--hound-of-ill-omen--lvl6',name:'Fake',is_custom:1},{feature_id:'font-of-magic',name:'Font'}]}])await act(await create(6,extra),summon,400);
 const expiry=await create(7);await act(expiry,summon);await act(expiry,{ability:'hound-time',seconds:299,elapsedInGame:true});assert.equal(pets(await read(expiry))[0].remaining,1);await act(expiry,{ability:'hound-time',seconds:1,elapsedInGame:true});assert.equal(pets(await read(expiry))[0].ended,'expired');

 const conditions=await create(6);await act(conditions,{ability:'apply-self-effect',name:'Charmed',kind:'other',conditions:['charmed']});await act(conditions,summon,400);const r=(await act(conditions,{...summon,targetNotCharmer:true})).after;const ch=pets(r)[0].id;await act(conditions,{ability:'hound-turn',id:ch,phase:'start',itsTurn:true});await act(conditions,{ability:'hound-condition',id:ch,conditions:['prone']});await act(conditions,{ability:'hound-move',id:ch,feet:15,difficult:true,towardTargetDirectly:true,distance:15});assert.equal(pets(await read(conditions))[0].movement,5);await act(conditions,{ability:'hound-hp',id:ch,amount:100});assert.equal(pets(await read(conditions))[0].ended,'hp-zero');
 const resting=await create(6);await act(resting,summon);await req(`/characters/${resting}/actions`,'POST',{type:'shortRest'});assert.equal(pets(await read(resting))[0].ended,'expired');
 console.log('PASS hounds: source and bonus/SP, initiative/temp HP, movement and object damage, Bite critical/STR save, target-only save disadvantage, multiple hounds, independent turns/reactions when caster down, expiry, copy/import and edit protection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
