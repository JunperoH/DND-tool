import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(path, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(c:{combat_state_json:string})=>readCombatState(c.combat_state_json);
const surge=(c:{combat_state_json:string})=>combat(c).classState.sorcerer.surge!;
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:before.revision,selection};const response=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(response, status);const after=await read(id);if(status!==200)for(const key of ['revision','combat_state_json','spell_slots_used_json','feature_resources_json'])assert.equal(after[key],before[key]);return after;}
try{
 for(const level of [3,14]){
  const response=await req('/characters','POST',{name:'Surge trigger audit',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:50,current_hp:50,ability_scores_json:'{"str":10,"dex":10,"con":12,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1',...(level===14?['wild-magic--controlled-chaos--lvl14']:[])].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','shield'].map(spell_id=>({spell_id,casting_origin:'class',spellcasting_source:'sorcerer'}))});assert.equal(response.status,201);const id=(await response.json()).id;ids.push(id);
  await act(id,{ability:'tides-of-chaos',kind:'check'});await act(id,{ability:'roll-ability-check',attribute:'str',rolls:[3,15]});
  await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});let c=await read(id);const first=surge(c).window!.castId;
  await act(id,{ability:'wild-magic-surge',castId:first,reason:'check',dmRequires:false,roll:12},400);
  await act(id,{ability:'wild-magic-surge',castId:first,reason:'check',dmRequires:true,roll:12});assert(combat(await read(id)).classState.sorcerer.tides!.used,'an ordinary d20 miss does not recover Tides');
  // A different leveled reaction spell still belongs to this same turn.
  await act(id,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1});c=await read(id);const second=surge(c).window!.castId;assert.notEqual(second,first);
  await act(id,{ability:'wild-magic-surge',castId:second,reason:'check',dmRequires:true,roll:1},400);
  await act(id,{ability:'wild-magic-surge',castId:first,reason:'tides',dmRequires:true},400);
  await act(id,{ability:'wild-magic-surge',castId:second,reason:'tides',dmRequires:true,roll:1},400);
  c=await act(id,{ability:'wild-magic-surge',castId:second,reason:'tides',dmRequires:true});const root=surge(c).records[0].id;
  assert(combat(c).classState.sorcerer.tides!.used,'requesting direct surge alone does not recover Tides');
  await act(id,{ability:'wild-magic-surge',castId:second,reason:'tides',dmRequires:true},400);
  c=await act(id,{ability:'wild-surge-roll',id:root,rolls:level===14?[1,99]:[1]});assert.equal(combat(c).classState.sorcerer.tides!.used,false);
  if(level===14){assert.equal(surge(c).records[0].choice,null);await act(id,{ability:'wild-surge-effect',id:root},400);await act(id,{ability:'wild-surge-choose',id:root,index:0});await act(id,{ability:'wild-surge-choose',id:root,index:1},400);}
  await act(id,{ability:'wild-surge-effect',id:root});await act(id,{ability:'next-turn'});c=await act(id,{ability:'start-own-turn'});
  const recurring=surge(c).records[0];assert.equal(recurring.reason,'recurring');assert.equal(recurring.d20,null);assert.equal(surge(c).recurring!.seconds,54);
  c=await act(id,{ability:'wild-surge-roll',id:recurring.id,rolls:level===14?[2,99]:[2]});if(level===14)c=await act(id,{ability:'wild-surge-choose',id:recurring.id,index:0});
  assert(surge(c).records[0].applied);assert.equal(surge(c).recurring!.seconds,54);assert.equal(surge(c).recurring!.sourceId,root);
  await act(id,{ability:'wild-surge-effect',id:recurring.id},400);
  await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});c=await read(id);c=await act(id,{ability:'wild-magic-surge',castId:surge(c).window!.castId,reason:'check',dmRequires:true,roll:20});assert.equal(surge(c).records[0].d20,20,'new turn restores the ordinary d20 opportunity independently of recurring surges');
  await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});c=await read(id);const staleCast=surge(c).window!.castId;
  const invalid=await req(`/characters/${id}/actions`,'POST',{type:'heal',amount:-1});assert.equal(invalid.status,400);assert.equal(surge(await read(id)).window!.castId,staleCast,'rejected activity cannot close the window');
  const healed=await req(`/characters/${id}/actions`,'POST',{type:'heal',amount:1});assert.equal(healed.status,200);assert.equal(surge(await read(id)).window,undefined,'unrelated runtime activity closes the immediate DM window');
  await act(id,{ability:'wild-magic-surge',castId:staleCast,reason:'check',dmRequires:true,roll:1},400);
  await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:2});const beforeEdit=await read(id),editedCast=surge(beforeEdit).window!.castId;
  const edited=await req(`/characters/${id}`,'PUT',{name:'Edited during an unconsumed trigger window'});assert.equal(edited.status,200);const afterEdit=await read(id);assert.equal(surge(afterEdit).window,undefined);assert.deepEqual(surge(afterEdit).records,surge(beforeEdit).records,'editing cannot erase already generated surge receipts');
  await act(id,{ability:'wild-magic-surge',castId:editedCast,reason:'check',dmRequires:true,roll:1},400);
  await act(id,{ability:'next-turn'});c=await act(id,{ability:'start-own-turn'});const older=surge(c).records[0].id;await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:2});c=await read(id);const newerCast=surge(c).window!.castId;
  c=await act(id,{ability:'wild-surge-roll',id:older,rolls:level===14?[2,99]:[2]});assert.equal(surge(c).window,undefined,'resolving a different surge cannot preserve the new spell window');
  await act(id,{ability:'wild-magic-surge',castId:newerCast,reason:'check',dmRequires:true,roll:1},400);
 }
 const mixedResponse=await req('/characters','POST',{name:'Multiclass trigger source',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:4,max_hp:30,current_hp:30,ability_scores_json:'{"str":10,"dex":10,"con":12,"int":14,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},{class_id:'wizard',level:1}],_features:[{feature_id:'wild-magic--wild-magic-surge--lvl1',name:'Wild Magic Surge'},{feature_id:'spellcasting-wizard',name:'Wizard Spellcasting'}],_spells:[{spell_id:'thunderwave',casting_origin:'class',spellcasting_source:'wizard',is_prepared:1},{spell_id:'shield',casting_origin:'class',spellcasting_source:'sorcerer'}]});assert.equal(mixedResponse.status,201);const mixed=(await mixedResponse.json()).id;ids.push(mixed);
 await act(mixed,{ability:'next-turn'});await act(mixed,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1,castingClass:'sorcerer'});const offTurn=await read(mixed);assert.equal(combat(offTurn).classState.ownTurn,false);await act(mixed,{ability:'wild-magic-surge',castId:surge(offTurn).window!.castId,reason:'check',dmRequires:true,roll:20});await act(mixed,{ability:'start-own-turn',sameRound:true});
 await act(mixed,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,castingClass:'wizard'});let mc=await read(mixed);assert.equal(surge(mc).window,undefined,'a wizard spell on both lists is not a sorcerer cast');
 await act(mixed,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1,castingClass:'sorcerer'});mc=await read(mixed);assert(surge(mc).window);await act(mixed,{ability:'wild-magic-surge',castId:surge(mc).window!.castId,reason:'check',dmRequires:true,roll:1});
 console.log('PASS trigger audit: separate same-turn casts share one d20; direct Tides remains available, recovery waits for d100, Controlled Chaos freezes, recurring ignores 01–02, new turn resets d20');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
