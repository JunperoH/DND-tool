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
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Restore Balance acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['font-of-magic','clockwork-soul--restore-balance--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const state=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.balance!;
try{
 const id=await create(5,{_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}]});const selection={ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{mode:'disadvantage'},restoreBalance:{visible:true,roll:20}};
 await act(id,{...selection,options:{mode:'normal'}},400);await act(id,{...selection,manual:[25]},400);await act(id,{...selection,kind:'damage'},400);
 const first=await act(id,selection);let r=first.after;const roll=combat(r).history[0];assert.equal(roll.rows[0].bonus,2);assert.equal(roll.total,22);assert.equal(roll.mode,'normal');assert.deepEqual(roll.rows[0].dice,[20]);assert.equal(roll.manual,true);assert.equal(roll.restoreBalanceId,state(r).records[0].id);assert.equal(state(r).records[0].linkedWeaponAttack!.weaponId,'dagger');assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(state(await read(id)).used,1);
 await act(id,selection,400);await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'damage',attackId:roll.id,hit:true,options:{critical:false}},400);
 r=(await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'damage',attackId:roll.id,hit:true,options:{critical:true,mode:'advantage'},manual:[7]})).after;assert.equal(combat(r).history[0].mode,'normal');assert.equal(combat(r).history[0].weaponDamageOf,roll.id);assert.equal(combat(r).history[0].total,7);assert.equal(state(r).used,1);
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});r=(await act(id,{...selection,restoreBalance:{visible:true,roll:1}})).after;const miss=combat(r).history[0];await act(id,{ability:'weapon-roll',weaponId:'dagger',kind:'damage',attackId:miss.id,hit:true,options:{}},400);
 const copied=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(state(copied),state(await read(id)));
 const sequenceCharacter=await create(6,{_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level:1},{class_id:'fighter',level:5}],_features:['clockwork-soul--restore-balance--lvl1','extra-attack-1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}]});
 r=(await act(sequenceCharacter,{ability:'start-attack-action',source:'normal',actionAvailable:true})).after;const sequenceId=combat(r).classState.attacks.action!.id;assert.equal(combat(r).classState.attacks.action!.strikes.length,2);
 const sequence={...selection,ability:'sequence-strike',source:'action',sequenceId,index:0};const firstStrike=await act(sequenceCharacter,sequence);r=firstStrike.after;assert.equal(combat(r).classState.attacks.action!.strikes[0].natural,20);assert.equal(combat(r).classState.attacks.action!.strikes[0].outcome,'critical');assert.equal(state(r).used,1);
 await act(sequenceCharacter,sequence,400);await act(sequenceCharacter,{...sequence,index:1},400);await act(sequenceCharacter,{...sequence,kind:'miss'},400);
 r=(await act(sequenceCharacter,{...sequence,restoreBalance:undefined,kind:'damage',hit:true,options:{critical:true,mode:'advantage'},manual:[6]})).after;assert.equal(combat(r).history[0].mode,'normal');assert.ok(combat(r).classState.attacks.action!.strikes[0].damageId);
 r=(await act(sequenceCharacter,{...sequence,index:1,restoreBalance:undefined,options:{mode:'advantage'}})).after;assert.equal(combat(r).history[0].mode,'advantage');assert.equal(combat(r).history[0].rows[0].dice.length,2);assert.equal(state(r).used,1);
 console.log('PASS Restore Balance weapons: source mode, raw d20, reaction/replay, natural 1/20, linked damage mode and copy');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
