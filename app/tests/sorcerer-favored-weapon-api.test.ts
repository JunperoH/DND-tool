import { trackedCreationBody } from './tracked-api-fixture.js';
import {newPreset,makePart} from '../shared/combat-rolls.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()};const r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200){for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);}return {after,command};}
async function create(war=false){const r=await req('/characters','POST',{name:'Favored weapon API',race_id:'human',class_id:'sorcerer',subclass_id:'divine-soul',level:war?3:1,max_hp:30,current_hp:30,_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:1},...(war?[{class_id:'cleric',subclass_id:'war',level:2}]:[])],_features:['divine-soul--favored-by-the-gods--lvl1',...(war?['channel-divinity','war--channel-divinity-guided-strike--lvl2']:[])].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}]});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}
const attack={ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},manual:[5]};
try{
 for(const war of [false,true]){
 const id=await create(war);const rolled=await act(id,attack),original=combat(rolled.after).history[0];
 if(war)await act(id,{ability:'guided-strike',self:true,sourceId:original.id,beforeOutcome:true});
 const selection={ability:'favored-weapon-attack',attackId:original.id,missed:true,stillResolving:true,rolls:[3,4]};
 const added=await act(id,selection),record=combat(added.after).history[0];assert.equal(record.total,5+7+(war?10:0));assert.equal(record.adjustmentOf,original.id);assert.equal(combat(added.after).history.find(r=>r.id===original.id)!.total,5);assert.equal(record.rows.reduce((s,r)=>s+r.total,0),record.total);
 await act(id,selection,400);
 if(war)await act(id,{ability:'guided-strike',self:true,sourceId:original.id,beforeOutcome:true},400);
 const replay=await req(`/characters/${id}/actions`,'POST',added.command);assert.equal(replay.status,200);assert.equal((await replay.json()).revision,added.after.revision);
 const damage=await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'damage',options:{},hit:true,attackId:original.id,manual:[4]});assert.equal(combat(damage.after).history[0].weaponDamageOf,original.id);assert.equal(combat(damage.after).history[0].total,4);
 await act(id,selection,400);
 }
 for(const raw of [5,1,20]){
 const id=await create(),state=combat(await read(id)),preset={...newPreset(),name:'Favored custom',attack:true,attackAbility:'none' as const,attackProficiency:false,attackBonus:0,parts:[makePart({id:'base',count:1,die:6,bonus:0,ability:'none'})]};
 state.presets=[preset];const patch=await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(state)});assert.equal(patch.status,200,await patch.clone().text());
 const rolled=await act(id,{ability:'custom-preset-attack',presetId:preset.id,target:'Ogre',rolls:[raw]}),original=combat(rolled.after).classState.customAttacks![0];
 const selection={ability:'favored-weapon-attack',attackId:original.attackId,missed:true,stillResolving:true,rolls:[3,4]};
 if(raw===20){await act(id,selection,400);continue;}
 const added=await act(id,selection),saved=combat(added.after).classState.customAttacks![0];assert.equal(saved.total,raw);assert.equal(saved.favoredByGods!.total,raw+7);assert.deepEqual(saved.dice,[raw]);assert.equal(saved.damage,null);
 await act(id,selection,400);
 const replay=await req(`/characters/${id}/actions`,'POST',added.command);assert.equal(replay.status,200);assert.equal((await replay.json()).revision,added.after.revision);
 if(raw===1)await act(id,{ability:'custom-preset-result',attackId:original.attackId,outcome:'hit',rolls:[[4]]},400);
 const done=await act(id,{ability:'custom-preset-result',attackId:original.attackId,outcome:raw===1?'miss':'hit',rolls:raw===1?[]:[[4]]});assert.equal(combat(done.after).classState.customAttacks![0].damage!.total,raw===1?0:4);
 await act(id,selection,400);
 // Result evidence outlives the short dice history and survives ordinary edits.
 const pruned=combat(done.after);pruned.history=[];const edited=await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(pruned)});assert.equal(edited.status,200);assert.equal(combat(await read(id)).classState.customAttacks![0].favoredByGods!.total,raw+7);
 }
 const id=await create(),rolled=await act(id,attack);await act(id,{ability:'next-turn'});await act(id,{ability:'favored-weapon-attack',attackId:combat(rolled.after).history[0].id,missed:true,stillResolving:true,rolls:[4,4]},400);
 console.log('PASS favored weapons: linked original, 2d4 totals, prior Guided Strike, timing rejection, replay, consumed attack and original-bound damage');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
