import {PSIONIC_SPELLS,defaultPsionicSpells} from '../shared/psionic-spells.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Telepathic Speech acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'aberrant-mind',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}],_features:['font-of-magic',PSIONIC_SPELLS].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}



async function replace(id:number,at:number,slot:string,spell:string,status=200){const before=await read(id),command={type:'resolveClassAction',expectedRevision:before.revision,requestId:crypto.randomUUID(),selection:{ability:'psionic-replace',at,slot,spell}},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());if(status!==200)assert.equal((await read(id)).combat_state_json,before.combat_state_json);return command;}
async function levelUp(id:number,level:number){const r=await req(`/characters/${id}`,'PUT',{level,_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}]});assert.equal(r.status,200,await r.clone().text());}
try{
 for(const level of [1,3,5,7,9]){
  const id=await create(level),r=await read(id);
  assert.deepEqual(r.spells.filter((s:{grant_owner_id:string})=>s.grant_owner_id===PSIONIC_SPELLS).map((s:{spell_id:string})=>s.spell_id).sort(),defaultPsionicSpells(level).map(s=>s.spell).sort());
  assert.deepEqual(combat(r).classState.sorcerer.learning?.review,[]);
  assert.equal(combat(r).classState.sorcerer.learning?.slots.filter(s=>s.spell).length,1);
 }
 const learner=await create(1);await replace(learner,1,'arms-of-hadar','charm-person',400);await levelUp(learner,2);
 await replace(learner,2,'arms-of-hadar','detect-thoughts',400);await replace(learner,2,'arms-of-hadar','burning-hands',400);
 const command=await replace(learner,2,'arms-of-hadar','charm-person');assert.equal((await req(`/characters/${learner}/actions`,'POST',command)).status,200);
 let learned=await read(learner);assert.ok(learned.spells.some((s:{spell_id:string})=>s.spell_id==='charm-person'));assert.ok(!learned.spells.some((s:{spell_id:string})=>s.spell_id==='arms-of-hadar'));assert.deepEqual(combat(learned).classState.sorcerer.learning?.pendingLevels,[2]);
 await replace(learner,2,'dissonant-whispers','sleep',400);await levelUp(learner,1);await levelUp(learner,2);await replace(learner,2,'dissonant-whispers','sleep',400);
 await levelUp(learner,3);await replace(learner,3,'mind-sliver','friends');learned=await read(learner);assert.ok(learned.spells.some((s:{spell_id:string})=>s.spell_id==='friends'));assert.ok(!learned.spells.some((s:{spell_id:string})=>s.spell_id==='mind-sliver'));
 const forged=combat(learned);forged.classState.sorcerer.psionic!.pending=[2];await req(`/characters/${learner}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.deepEqual(combat(await read(learner)).classState.sorcerer.psionic?.pending,[]);
 const copy=await (await req(`/characters/${learner}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.sorcerer.psionic,combat(await read(learner)).classState.sorcerer.psionic);
 const doc=await (await req(`/characters/${learner}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(combat(imp).classState.sorcerer.psionic,combat(await read(learner)).classState.sorcerer.psionic);
 await levelUp(learner,4);await req(`/characters/${learner}/actions`,'POST',{type:'shortRest'});await replace(learner,4,'dissonant-whispers','sleep',400);
 const caster=await create(1);const before=await read(caster);const response=await req(`/characters/${caster}/actions`,'POST',{type:'resolveClassAction',expectedRevision:before.revision,requestId:crypto.randomUUID(),selection:{ability:'cast-spell',spellId:'arms-of-hadar',castingClass:'sorcerer',slotLevel:1,pool:'regular'}});assert.equal(response.status,200,await response.clone().text());assert.notEqual((await read(caster)).spell_slots_used_json,before.spell_slots_used_json);
 const bad=await create(3,{_features:[{feature_id:PSIONIC_SPELLS,name:'Fake',is_custom:1}]});assert.equal((await read(bad)).spells.some((s:{grant_owner_id:string})=>s.grant_owner_id===PSIONIC_SPELLS),false);
 const wrong=await create(3,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:3}]});assert.equal((await read(wrong)).spells.some((s:{grant_owner_id:string})=>s.grant_owner_id===PSIONIC_SPELLS),false);
 const current=await read(learner),castReply=await req(`/characters/${learner}/actions`,'POST',{type:'resolveClassAction',expectedRevision:current.revision,requestId:crypto.randomUUID(),selection:{ability:'cast-spell',spellId:'charm-person',castingClass:'sorcerer',slotLevel:1,pool:'regular'}});assert.equal(castReply.status,200,await castReply.clone().text());
 await req(`/characters/${learner}`,'PUT',{_features:[]});assert.equal((await read(learner)).spells.some((s:{grant_owner_id:string})=>s.grant_owner_id===PSIONIC_SPELLS),false);
 console.log('PASS Psionic spell grants and replacements: actual levels, source ownership, separate learning credit, invalid choices, replay, downgrade, forged edits, rest, copy/import and replacement casting');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
