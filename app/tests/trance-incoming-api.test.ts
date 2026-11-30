import { assertHttpStatus } from './http-test-response.js';
import {incomingAttackMode} from '../shared/incoming-attacks.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Restore Balance acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['font-of-magic','clockwork-soul--trance-of-order--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const trance=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.trance!;
const start={ability:'trance-of-order'};
try{
 const id=await create(14),shot={ability:'trance-incoming',attacker:'Guard',modifier:5,distance:10,otherMode:'advantage'};
 let r=(await act(id,{...shot,rolls:[1,20]})).after;assert.equal(combat(r).history[0].mode,'advantage');assert.equal(combat(r).history[0].total,25);
 await act(id,start);const before=await read(id);const first=await act(id,{...shot,rolls:[1]});r=first.after;const record=combat(r).history[0];assert.equal(record.mode,'normal');assert.equal(record.total,6);assert.equal(record.d20Minimum,undefined);assert.deepEqual(record.rows[0].dice,[1]);assert.equal(record.incomingAttack!.tranceId,trance(r).id);assert.equal(r.current_hp,100);assert.equal(r.feature_resources_json,before.feature_resources_json);assert.equal(combat(r).classState.reactionUsed,false);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).revision,r.revision);
 await act(id,{...shot,rolls:[1,20]},400);await act(id,{...shot,attacker:'',rolls:[1]},400);await act(id,{...shot,rolls:[21]},400);
 for(const otherMode of ['normal','advantage','disadvantage','both']){
  const disadvantage=['both','disadvantage'].includes(otherMode);r=(await act(id,{...shot,otherMode,rolls:disadvantage?[1,20]:[1]})).after;
  assert.equal(combat(r).history[0].mode,disadvantage?'disadvantage':'normal');assert.equal(combat(r).history[0].total,6);
 }
 await act(id,{ability:'trance-minimum',applyMinimum:false});r=(await act(id,{...shot,rolls:[20]})).after;assert.equal(combat(r).history[0].critical,true);assert.equal(combat(r).history[0].mode,'normal');
 const saved=combat(r).history[0],forged=combat(r);forged.history[0].total=999;forged.history[0].mode='advantage';await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.deepEqual(combat(await read(id)).history[0],saved);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(combat(copy).history[0],saved);
 await act(id,{ability:'apply-self-effect',name:'Stun',kind:'other',conditions:['stunned']});r=(await act(id,{...shot,otherMode:'normal',rolls:[2]})).after;assert.equal(combat(r).history[0].mode,'normal');assert.ok(combat(r).history[0].incomingAttack!.advantageSources.includes('stunned'));
 await act(id,{ability:'trance-time',seconds:60,elapsedInGame:true});r=(await act(id,{...shot,otherMode:'normal',rolls:[2,18]})).after;assert.equal(combat(r).history[0].mode,'advantage');assert.equal(combat(r).history[0].total,23);assert.equal(combat(r).history[0].incomingAttack!.tranceId,undefined);
 const down=await create(14);await act(down,start);await act(down,{ability:'receive-damage',amount:100});r=(await act(down,{...shot,otherMode:'normal',distance:5,rolls:[1]})).after;assert.equal(combat(r).history[0].total,6);assert.equal(combat(r).history[0].incomingAttack!.criticalOnHit,true);assert.equal(combat(r).history[0].critical,false);assert.equal(r.death_save_failures,0);
 r=(await act(down,{...shot,otherMode:'normal',distance:10,rolls:[3,18]})).after;assert.equal(combat(r).history[0].mode,'disadvantage');assert.equal(combat(r).history[0].incomingAttack!.criticalOnHit,false);assert.equal(combat(r).history[0].total,8);
 const context={attacker:'Guard',modifier:5,distance:10,otherMode:'normal' as const,visibleAttacker:true,ignoreInvisibility:false};
 const fresh=await read(copy.id),c=combat(fresh);c.classState.effects.reckless=true;assert.ok(incomingAttackMode(fresh,c,context).advantageSources.includes('reckless'));assert.equal(incomingAttackMode(fresh,c,context).mode,'normal');
 c.classState.monk.dodge=true;assert.equal(incomingAttackMode(fresh,c,context).mode,'disadvantage');assert.equal(incomingAttackMode(fresh,c,{...context,visibleAttacker:false}).mode,'normal');
 c.classState.monk.dodge=false;c.selfEffects.push({id:crypto.randomUUID(),name:'Invisible',nameEn:'Invisible',kind:'other',fromSpell:false,conditions:['invisible'],expiry:null});assert.equal(incomingAttackMode(fresh,c,context).mode,'disadvantage');assert.equal(incomingAttackMode(fresh,c,{...context,ignoreInvisibility:true}).mode,'normal');
 const longName=await create(14,{name:'S'.repeat(200)});r=(await act(longName,{...shot,attacker:'G'.repeat(100),rolls:[1,20]})).after;assert.equal(combat(r).history[0].target!.length,100);assert.equal(combat(r).history[0].rows[0].name.length,100);
 const low=await create(13);await act(low,{...shot,rolls:[1,20]},400);const fake=await create(14,{_features:[{feature_id:'clockwork-soul--trance-of-order--lvl14',name:'Fake',is_custom:1}]});await act(fake,{...shot,rolls:[1,20]},400);
 console.log('PASS Trance incoming: source eligibility, advantage prohibition, retained disadvantage/both, raw dice without own floor, conditions/distance/critical-on-hit, expiry, zero HP, no resource or HP charge, invalid rollback, replay, copy and history protection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
