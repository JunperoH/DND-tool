import { trackedCreationBody } from './tracked-api-fixture.js';
import {advanceSurgeTime,surgeBlocksVerbal} from '../shared/wild-surge-state.js';
import {activeManifestations} from '../shared/surge-manifestations.js';
import {activeConditions} from '../shared/conditions.js';
import {effectiveCreatureSize} from '../shared/creature-size.js';
import assert from 'node:assert/strict';
import {bardCombatStats} from '../shared/bard-weapons.js';
import {readCombatState,DAMAGE_TYPES} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number){await act(id,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});return surge(await read(id)).window!.castId;}
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 {
  const subject=await create(),castId=await cast(subject);await act(subject,check(castId));const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[83,83]});await act(subject,{ability:'wild-surge-choose',id:source,index:0});await act(subject,{ability:'wild-surge-effect',id:source,necrotic:{others:[],allCreaturesInRange:true,roll:5}});
  const id=surge(await read(subject)).necrotic![0].id,receipt={ability:'wild-surge-necrotic-self-record',id,finalDamage:0,note:'Died before the pending damage was applied; no damage dealt',resolvedAtTable:true};
  await act(subject,receipt,400);await act(subject,{ability:'receive-damage',amount:1000,damageType:'force'});assert.equal((await read(subject)).life_status,'dead');
  await act(subject,{...receipt,note:''},400);await act(subject,{...receipt,resolvedAtTable:false},400);await act(subject,{...receipt,finalDamage:-1},400);
  const before=await read(subject),done=await act(subject,receipt);assert.equal(done.after.current_hp,before.current_hp);assert.equal(done.after.life_status,'dead');assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,receipt,400);
  const healed=await act(subject,{ability:'wild-surge-necrotic-heal',id});assert.deepEqual(surge(healed.after).necrotic![0].healing,{total:0,restored:0,dead:true});assert.equal(healed.after.life_status,'dead');
  const doc=await(await req(`/characters/${subject}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.equal(surge(imp).necrotic![0].selfDamageNote,receipt.note);
 }
 for(const percentile of [57,58]){
  const subject=await create(),castId=await cast(subject);await act(subject,check(castId));const id=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(subject,{ability:'wild-surge-choose',id,index:0});
  await act(subject,{ability:'wild-surge-effect',id,rolls:[1,1]},400);const before=await read(subject),done=await act(subject,{ability:'wild-surge-effect',id});assert.equal(surge(done.after).fireTouch!.seconds,60);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);
  const touch={ability:'wild-surge-ignite',sourceId:id,object:'Cloak',holder:'self',flammable:true,touchedNow:true};
  await act(subject,{...touch,holder:'other'},400);await act(subject,{...touch,flammable:false},400);await act(subject,{...touch,touchedNow:false},400);await act(subject,{...touch,sourceId:crypto.randomUUID()},400);
  const lit=await act(subject,touch);assert.equal(surge(lit.after).ignitions![0].holder,'self');assert.equal(lit.after.current_hp,before.current_hp);assert.equal((await req(`/characters/${subject}/actions`,'POST',lit.command)).status,200);assert.equal(surge(await read(subject)).ignitions!.length,1);
  await act(subject,{...touch,object:'Dry grass',holder:'unattended'});await turn(subject);assert.equal(surge(await read(subject)).fireTouch!.seconds,54);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp).ignitions,surge(await read(subject)).ignitions);
  await act(subject,{ability:'wild-surge-time',seconds:53,elapsedInGame:true});assert.equal(surge(await read(subject)).fireTouch!.seconds,1);await act(subject,{...touch,object:'Paper'});
  await act(subject,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});assert.equal(surge(await read(subject)).fireTouch!.seconds,0);await act(subject,touch,400);assert.equal(surge(await read(subject)).ignitions!.length,3);
 }
 for(const percentile of [53,54]){
  const subject=await create();await act(subject,{ability:'apply-self-effect',name:'Existing intoxication',kind:'other',alcoholIntoxication:true,conditions:['poisoned']});await act(subject,{ability:'apply-self-effect',name:'Unrelated poison',kind:'poison',conditions:['poisoned']});
  const castId=await cast(subject);await act(subject,check(castId));const id=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(subject,{ability:'wild-surge-choose',id,index:0});
  await act(subject,{ability:'wild-surge-effect',id,alcoholRolls:[1,1,1,1]},400);await act(subject,{ability:'wild-surge-effect',id,alcoholRolls:[1,1,1,1,7]},400);
  const dice=Array(5).fill(percentile===53?1:6),before=await read(subject),done=await act(subject,{ability:'wild-surge-effect',id,alcoholRolls:dice});assert.equal(surge(done.after).alcohol!.seconds,(percentile===53?5:30)*86400);assert.deepEqual(surge(done.after).alcohol!.rolls,dice);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);
  assert.ok(activeConditions(done.after,combat(done.after)).has('poisoned'),'Unrelated poison remains');const unrelated=combat(done.after).selfEffects.find(e=>e.name==='Unrelated poison')!;await act(subject,{ability:'end-self-effect',effectId:unrelated.id});const immune=await read(subject);assert.ok(!activeConditions(immune,combat(immune)).has('poisoned'));assert.equal(combat(immune).selfEffects.length,1);
  await act(subject,{ability:'apply-self-effect',name:'New intoxication',kind:'other',alcoholIntoxication:true,conditions:['poisoned']});assert.equal(combat(await read(subject)).selfEffects.length,1);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,{ability:'wild-surge-effect',id,alcoholRolls:dice},400);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp).alcohol,surge(immune).alcohol);assert.equal(combat(imp).selfEffects[0].alcoholIntoxication,true);
  await act(subject,{ability:'wild-surge-time',seconds:surge(immune).alcohol!.seconds-1,elapsedInGame:true});assert.equal(surge(await read(subject)).alcohol!.seconds,1);await act(subject,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});const expired=await read(subject);assert.equal(surge(expired).alcohol!.seconds,0);assert.ok(activeConditions(expired,combat(expired)).has('poisoned'),'Unended prior intoxication is no longer suppressed');
 }

 for(const percentile of [11,12,35,36]){
  const subject=await create(),castId=await cast(subject);await act(subject,check(castId));const id=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(subject,{ability:'wild-surge-choose',id,index:0});
  const kind=percentile<20?'height':'age',current=kind==='age'?5:72,roll=percentile%2?9:10,choice={current,roll,confirmedCurrent:true};
  await act(subject,{ability:'wild-surge-effect',id},400);await act(subject,{ability:'wild-surge-effect',id,alteration:{...choice,confirmedCurrent:false}},400);await act(subject,{ability:'wild-surge-effect',id,alteration:{...choice,roll:11}},400);
  const before=await read(subject),done=await act(subject,{ability:'wild-surge-effect',id,alteration:choice}),r=surge(done.after).alterations![0];assert.equal(r.before,current);assert.equal(r.after,kind==='age'?Math.max(1,current+(roll%2?-roll:roll)):current+(roll%2?-roll:roll));assert.equal(r.roll,roll);assert.equal(r.sourceId,id);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(effectiveCreatureSize(done.after,combat(done.after)),effectiveCreatureSize(before,combat(before)));
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,{ability:'wild-surge-effect',id,alteration:choice},400);assert.equal(surge(await read(subject)).alterations!.length,1);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp).alterations,surge(done.after).alterations);
 }

 for(const percentile of [17,18,23,24,55,56]){
  const subject=await create(),castId=await cast(subject);await act(subject,check(castId));const id=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(subject,{ability:'wild-surge-choose',id,index:0});await act(subject,{ability:'wild-surge-effect',id,rolls:[1,1]},400);
  const key=percentile<20?'beard':percentile<30?'blue':'hair',reason=key==='beard'?'sneezed':key==='blue'?'remove-curse':'regrown',before=await read(subject),done=await act(subject,{ability:'wild-surge-effect',id});
  assert.deepEqual(surge(done.after).appearance?.[key],{sourceId:id,active:true,seconds:key==='hair'?86400:null});assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(done.after.feature_resources_json,before.feature_resources_json);
  const ending={ability:'wild-surge-appearance-end',kind:key,sourceId:id,reason,resolvedAtTable:true};
  await act(subject,{...ending,resolvedAtTable:false},400);await act(subject,{...ending,sourceId:crypto.randomUUID()},400);await act(subject,{...ending,reason:key==='beard'?'remove-curse':'sneezed'},400);
  const copy=await(await req(`/characters/${subject}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy).appearance,surge(done.after).appearance);
  await act(subject,{ability:'wild-surge-time',seconds:86399,elapsedInGame:true});assert.equal(surge(await read(subject)).appearance?.[key]?.active,true);
  if(key==='hair'){assert.equal(surge(await read(subject)).appearance!.hair!.seconds,1);await act(subject,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});assert.equal(surge(await read(subject)).appearance!.hair!.active,false);await act(subject,ending,400);}
  else {await act(subject,ending);assert.equal(surge(await read(subject)).appearance?.[key]?.active,false);}
  await req(`/characters/${copy.id}/actions`,'POST',{type:'takeDamage',amount:100});const down=await read(copy.id),ended=await act(copy.id,ending);assert.equal(ended.after.current_hp,down.current_hp);assert.equal(ended.after.feature_resources_json,down.feature_resources_json);
  assert.equal((await req(`/characters/${copy.id}/actions`,'POST',ended.command)).status,200);await act(copy.id,ending,400);
  const doc=await(await req(`/characters/${copy.id}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp).appearance,surge(ended.after).appearance);
 }

 const coexist=readCombatState(null),manifestSource=crypto.randomUUID();coexist.classState.sorcerer.surge={records:[],manifestations:{shouting:{sourceId:manifestSource,seconds:60},butterflies:{sourceId:manifestSource,seconds:30},music:{sourceId:manifestSource,seconds:6}},mute:{sourceId:manifestSource,seconds:60}};
 advanceSurgeTime(coexist,6);assert.deepEqual(activeManifestations(coexist).map(m=>m.seconds),[54,24]);assert.ok(surgeBlocksVerbal(coexist,{components:'V, S'}));assert.equal(coexist.classState.sorcerer.surge.mute!.seconds,54);

 for(const percentile of [61,62,79,80,97,98]){
  const subject=await create(),castId=await cast(subject);await act(subject,check(castId));const id=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(subject,{ability:'wild-surge-choose',id,index:0});await act(subject,{ability:'wild-surge-effect',id,rolls:[1,1]},400);
  const before=await read(subject),done=await act(subject,{ability:'wild-surge-effect',id}),key=percentile<70?'shouting':percentile<90?'butterflies':'music';
  assert.deepEqual(surge(done.after).manifestations?.[key],{sourceId:id,seconds:60});assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.equal(combat(done.after).concentration,combat(before).concentration);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,{ability:'wild-surge-effect',id},400);
  await turn(subject);assert.equal(surge(await read(subject)).manifestations?.[key]?.seconds,54);
  await act(subject,{ability:'cast-spell',spellId:'fire-bolt'});assert.equal(surge(await read(subject)).manifestations?.[key]?.seconds,54);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imp=await(await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp).manifestations,surge(await read(subject)).manifestations);
  await act(subject,{ability:'wild-surge-time',seconds:53,elapsedInGame:true});assert.equal(activeManifestations(combat(await read(subject)))[0].seconds,1);await act(subject,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});assert.equal(activeManifestations(combat(await read(subject))).length,0);
 }

 for(const percentile of [3,4]){
  const viewer=await create(),castId=await cast(viewer);await act(viewer,check(castId));const id=surge(await read(viewer)).records[0].id;
  await act(viewer,{ability:'wild-surge-roll',id,rolls:[percentile,percentile]});await act(viewer,{ability:'wild-surge-choose',id,index:0});
  await act(viewer,{ability:'wild-surge-effect',id,rolls:[1,1]},400);
  const before=await read(viewer),done=await act(viewer,{ability:'wild-surge-effect',id});
  assert.deepEqual(surge(done.after).seeInvisible,{sourceId:id,seconds:60});assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(done.after.feature_resources_json,before.feature_resources_json);
  assert.equal((await req(`/characters/${viewer}/actions`,'POST',done.command)).status,200);await act(viewer,{ability:'wild-surge-effect',id},400);
  await turn(viewer);assert.equal(surge(await read(viewer)).seeInvisible!.seconds,54);
  const doc=await(await req(`/characters/${viewer}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).seeInvisible,surge(await read(viewer)).seeInvisible);
  await act(viewer,{ability:'wild-surge-time',seconds:53,elapsedInGame:true});assert.equal(surge(await read(viewer)).seeInvisible!.seconds,1);
  await act(viewer,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});assert.equal(surge(await read(viewer)).seeInvisible!.seconds,0);
 }


 {
  const ordinary=await create(5,{subclass_id:'draconic',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:5}],_features:['font-of-magic','metamagic-1','metamagic-extended-spell'].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:'metamagic-extended-spell',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}],_spells:[{spell_id:'mirror-image',spellcasting_source:'sorcerer'}]});
  const first=await act(ordinary,{ability:'cast-spell',spellId:'mirror-image',pool:'regular',slotLevel:2}),old=surge(first.after).mirror!;assert.equal(old.origin,'spell');assert.equal(old.seconds,60);assert.equal(JSON.parse(first.after.spell_slots_used_json)[1],1);assert.equal(surge(first.after).records.length,0);
  await turn(ordinary);const second=await act(ordinary,{ability:'cast-spell',spellId:'mirror-image',pool:'regular',slotLevel:2,metamagic:'extended'}),latest=surge(second.after).mirror!;assert.equal(latest.seconds,120);assert.equal(surge(second.after).mirrors!.length,2);assert.equal(JSON.parse(second.after.spell_slots_used_json)[1],2);assert.equal(JSON.parse(second.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,1);
  const attack={ability:'wild-surge-mirror-attack',castId:latest.castId,attackKey:'Ordinary first',attackAgainstYou:true,bypass:'none',redirectRoll:6,attackRoll:12,attackBonus:0};await act(ordinary,attack);assert.equal(surge(await read(ordinary)).mirror!.castId,old.castId);assert.equal(surge(await read(ordinary)).mirrors!.find(m=>m.castId===latest.castId)!.duplicates,2);

  const endingCopy=await(await req(`/characters/${ordinary}/copy`,'POST')).json();ids.push(endingCopy.id);const endingBoth=await(await req(`/characters/${ordinary}/copy`,'POST')).json();ids.push(endingBoth.id);
  const ending={ability:'mirror-image-ended',castIds:[latest.castId],reason:'dispelled',note:'Dispel Magic resolved at table',resolvedAtTable:true};
  for(const bad of [{note:''},{resolvedAtTable:false},{castIds:[latest.castId,latest.castId]},{castIds:[old.castId,crypto.randomUUID()]}])await act(endingCopy.id,{...ending,...bad},400);
  const ended=await act(endingCopy.id,ending);assert.equal(surge(ended.after).mirror!.castId,old.castId);assert.equal(surge(ended.after).mirror!.seconds,54);assert.equal(surge(ended.after).mirrors!.find(m=>m.castId===latest.castId)!.ending!.note,ending.note);assert.deepEqual(surge(ended.after).mirrors!.find(m=>m.castId===latest.castId)!.attacks,surge(endingCopy).mirrors!.find(m=>m.castId===latest.castId)!.attacks);
  assert.equal((await req(`/characters/${endingCopy.id}/actions`,'POST',ended.command)).status,200);await act(endingCopy.id,ending,400);await act(endingCopy.id,{...ending,castIds:[old.castId,latest.castId]},400);assert.equal(surge(await read(endingCopy.id)).mirror!.seconds,54);
  await act(endingCopy.id,{...ending,castIds:[old.castId],reason:'other',note:'Another resolved effect ended this casting'});assert.ok(surge(await read(endingCopy.id)).mirrors!.every(m=>m.seconds===0));
  await req(`/characters/${endingBoth.id}/actions`,'POST',{type:'takeDamage',amount:100});const down=await read(endingBoth.id);assert.equal(down.current_hp,0);await act(endingBoth.id,{...ending,castIds:[latest.castId,old.castId]});const both=await read(endingBoth.id);assert.equal(both.current_hp,0);assert.equal(both.feature_resources_json,down.feature_resources_json);assert.equal(both.spell_slots_used_json,down.spell_slots_used_json);assert.ok(surge(both).mirrors!.every(m=>m.ended==='dispelled'));
  const endDoc=await(await req(`/characters/${endingBoth.id}/export`)).json(),endImported=await(await req('/characters/import','POST',endDoc)).json();ids.push(endImported.id);assert.deepEqual(surge(endImported).mirrors,surge(both).mirrors);
  await act(ordinary,{...attack,castId:old.castId},400);
  await turn(ordinary);await act(ordinary,{ability:'wild-surge-mirror-dismiss',castId:old.castId,actionAvailable:true});assert.equal(surge(await read(ordinary)).mirror!.castId,latest.castId);assert.equal(surge(await read(ordinary)).mirror!.duplicates,2);
  const copied=await(await req(`/characters/${ordinary}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(surge(copied).mirrors,surge(await read(ordinary)).mirrors);
  await act(ordinary,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});assert.equal(surge(await read(ordinary)).mirror!.seconds,54);await act(ordinary,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});assert.equal(surge(await read(ordinary)).mirror!.seconds,0);await act(ordinary,{...attack,attackKey:'Expired ordinary'},400);
 }

 for(const percentile of [85,86]){
  const mirror=await create(3);await act(mirror,check(await cast(mirror)));const source=surge(await read(mirror)).records[0].id;await act(mirror,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const before=await read(mirror),done=await act(mirror,{ability:'wild-surge-effect',id:source}),effect=surge(done.after).mirror!;assert.equal(effect.duplicates,3);assert.equal(effect.seconds,60);assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.equal(done.after.current_hp,100);assert.ok(!done.after.spells.some((s:{spell_id:string})=>s.spell_id==='mirror-image'));
  const receipt=combat(done.after).classState.spellCasts.find(c=>c.id===effect.castId)!;assert.equal(receipt.spellId,'mirror-image');assert.equal(receipt.castLevel,2);assert.equal(receipt.pool,null);assert.equal(receipt.effective.concentration,false);assert.equal(receipt.surgeCasting!.sourceId,source);assert.equal((await req(`/characters/${mirror}/actions`,'POST',done.command)).status,200);await act(mirror,{ability:'wild-surge-effect',id:source},400);
  const attack={ability:'wild-surge-mirror-attack',castId:effect.castId,attackKey:'A1',attackAgainstYou:true,bypass:'none',redirectRoll:5,attackRoll:20,attackBonus:0};
  await act(mirror,{...attack,attackAgainstYou:false},400);await act(mirror,{...attack,redirectRoll:21},400);await act(mirror,{...attack,bypass:'true-sight'},400);
  const first=await act(mirror,attack);assert.equal(surge(first.after).mirror!.duplicates,3);assert.equal(surge(first.after).mirror!.attacks[0].redirected,false);assert.equal((await req(`/characters/${mirror}/actions`,'POST',first.command)).status,200);await act(mirror,attack,400);
  await act(mirror,{...attack,attackKey:'A2',redirectRoll:6,attackRoll:1,attackBonus:100});assert.equal(surge(await read(mirror)).mirror!.duplicates,3);assert.equal(surge(await read(mirror)).mirror!.attacks[0].destroyed,false);
  for(const bypass of ['cannot-see','other-senses','true-sight']){await act(mirror,{...attack,attackKey:bypass,bypass,redirectRoll:undefined});assert.equal(surge(await read(mirror)).mirror!.duplicates,3);assert.equal(surge(await read(mirror)).mirror!.attacks[0].redirectRoll,null);}
  const copied=await(await req(`/characters/${mirror}/copy`,'POST')).json();ids.push(copied.id);const doc=await(await req(`/characters/${mirror}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);for(const portable of [copied,imported])assert.deepEqual(surge(portable).mirror,surge(await read(mirror)).mirror);
  await act(mirror,{...attack,attackKey:'A3',redirectRoll:6,attackRoll:12});assert.equal(surge(await read(mirror)).mirror!.duplicates,2);assert.equal(surge(await read(mirror)).mirror!.attacks[0].ac,12);
  await act(mirror,{...attack,attackKey:'A4',redirectRoll:7});assert.equal(surge(await read(mirror)).mirror!.duplicates,2);
  await act(mirror,{...attack,attackKey:'A5',redirectRoll:8,attackRoll:20,attackBonus:-100});assert.equal(surge(await read(mirror)).mirror!.duplicates,1);
  await act(mirror,{...attack,attackKey:'A6',redirectRoll:10});assert.equal(surge(await read(mirror)).mirror!.duplicates,1);
  await act(mirror,{...attack,attackKey:'A7',redirectRoll:11});assert.equal(surge(await read(mirror)).mirror!.duplicates,0);assert.equal(surge(await read(mirror)).mirror!.seconds,0);assert.equal((await read(mirror)).current_hp,100);await act(mirror,{...attack,attackKey:'A8'},400);
  await turn(copied.id);assert.equal(surge(await read(copied.id)).mirror!.seconds,54);await act(copied.id,{ability:'wild-surge-time',seconds:54,elapsedInGame:true});await act(copied.id,{...attack,attackKey:'Expired'},400);
  await turn(imported.id);await act(imported.id,{ability:'wild-surge-mirror-dismiss',castId:effect.castId,actionAvailable:true});assert.equal(surge(await read(imported.id)).mirror!.ended,'dismissed');await act(imported.id,{...attack,attackKey:'Dismissed'},400);
 }

 for(const percentile of [83,84]){
  const necrotic=await create(3,{current_hp:50,temp_hp:percentile===84?7:0});await act(necrotic,check(await cast(necrotic)));const source=surge(await read(necrotic)).records[0].id;await act(necrotic,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const choice={others:[{name:'Resistant',feet:30},{name:'Immune',feet:1}],allCreaturesInRange:true,roll:5},command={ability:'wild-surge-effect',id:source,necrotic:choice};
  await act(necrotic,{ability:'wild-surge-effect',id:source},400);
  for(const bad of [{allCreaturesInRange:false},{roll:11},{roll:0},{others:[{name:'Far',feet:31}]},{others:[{name:'A',feet:1},{name:'a',feet:2}]}])await act(necrotic,{...command,necrotic:{...choice,...bad}},400);
  const created=await act(necrotic,command),event=surge(created.after).necrotic![0];assert.equal(created.after.current_hp,50);assert.equal(event.roll,5);assert.equal((await req(`/characters/${necrotic}/actions`,'POST',created.command)).status,200);await act(necrotic,command,400);
  const heal={ability:'wild-surge-necrotic-heal',id:event.id};await act(necrotic,heal,400);
  const self={ability:'wild-surge-necrotic-self',id:event.id,options:{}};const own=await act(necrotic,self);assert.equal(surge(own.after).necrotic![0].selfDamage,5);assert.equal(own.after.current_hp,percentile===83?45:50);if(percentile===84)assert.equal(own.after.temp_hp,2);
  assert.equal((await req(`/characters/${necrotic}/actions`,'POST',own.command)).status,200);await act(necrotic,self,400);await act(necrotic,heal,400);
  await act(necrotic,{ability:'wild-surge-necrotic-target',id:event.id,index:0,finalDamage:2,appliedOnTarget:true},400);
  const marked=await act(necrotic,{ability:'wild-surge-necrotic-target',id:event.id,index:0,finalDamage:2,note:'Resistance',appliedOnTarget:true});assert.equal((await req(`/characters/${necrotic}/actions`,'POST',marked.command)).status,200);
  await act(necrotic,{ability:'wild-surge-necrotic-target',id:event.id,index:1,finalDamage:0,note:'Immunity',appliedOnTarget:true});
  const copied=await(await req(`/characters/${necrotic}/copy`,'POST')).json();ids.push(copied.id);const doc=await(await req(`/characters/${necrotic}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);
  for(const portable of [copied,imported])assert.deepEqual(surge(portable).necrotic,surge(await read(necrotic)).necrotic);
  const done=await act(necrotic,heal);assert.equal(done.after.current_hp,percentile===83?52:57);assert.deepEqual(surge(done.after).necrotic![0].healing,{total:7,restored:7,dead:false});assert.equal(done.after.feature_resources_json,created.after.feature_resources_json);assert.equal(done.after.spell_slots_used_json,created.after.spell_slots_used_json);
  assert.equal((await req(`/characters/${necrotic}/actions`,'POST',done.command)).status,200);await act(necrotic,heal,400);
  await req(`/characters/${copied.id}/actions`,'POST',{type:'heal',amount:100});await act(copied.id,heal);assert.equal((await read(copied.id)).current_hp,100);assert.equal(surge(await read(copied.id)).necrotic![0].healing!.restored,0);
 }
 for(const [hp,max,roll,immune,expectedHp,expectedLife] of [[3,20,5,false,5,'alive'],[3,5,10,false,0,'dead'],[3,20,5,true,3,'alive']] as const){
  const id=await create(3,{current_hp:hp,max_hp:max});await act(id,check(await cast(id)));const source=surge(await read(id)).records[0].id;await act(id,{ability:'wild-surge-roll',id:source,rolls:[83]});await act(id,{ability:'wild-surge-effect',id:source,necrotic:{others:[],allCreaturesInRange:true,roll}});const event=surge(await read(id)).necrotic![0];
  await act(id,{ability:'wild-surge-necrotic-self',id:event.id,options:{immune}});await act(id,{ability:'wild-surge-necrotic-heal',id:event.id});assert.equal((await read(id)).current_hp,expectedHp);assert.equal((await read(id)).life_status,expectedLife);assert.equal(surge(await read(id)).necrotic![0].healing!.total,immune?0:roll);
 }

 for(const percentile of [95,96]){
  const piercing=await create(3);await act(piercing,check(await cast(piercing)));const source=surge(await read(piercing)).records[0].id;await act(piercing,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const choice={others:[{name:'Enemy',feet:30}],allCreaturesInRange:true},command={ability:'wild-surge-effect',id:source,piercing:choice};
  await act(piercing,{ability:'wild-surge-effect',id:source},400);
  for(const bad of [{allCreaturesInRange:false},{others:[{name:'Far',feet:31}]},{others:[{name:'A',feet:1},{name:'a',feet:2}]}])await act(piercing,{...command,piercing:{...choice,...bad}},400);
  await act(piercing,{...command,rolls:[1,1]},400);
  const done=await act(piercing,command),effect=surge(done.after).piercing![0];assert.equal(effect.seconds,60);assert.equal(effect.sourceId,source);assert.equal(done.after.current_hp,100);
  assert.equal((await req(`/characters/${piercing}/actions`,'POST',done.command)).status,200);await act(piercing,command,400);
  const marked=await act(piercing,{ability:'wild-surge-piercing-applied',id:effect.id,index:0,appliedOnTarget:true});assert.equal((await req(`/characters/${piercing}/actions`,'POST',marked.command)).status,200);await act(piercing,{ability:'wild-surge-piercing-applied',id:effect.id,index:0,appliedOnTarget:true},400);
  const copy=await(await req(`/characters/${piercing}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy).piercing,surge(await read(piercing)).piercing);
  const doc=await(await req(`/characters/${piercing}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).piercing,surge(await read(piercing)).piercing);
  for(const damageType of DAMAGE_TYPES.filter(t=>t!=='healing')){const hp=(await read(piercing)).current_hp;await act(piercing,{ability:'receive-damage',amount:1,damageType});assert.equal((await read(piercing)).current_hp,hp-(damageType==='piercing'?2:1));}
  for(const [extra,expected] of [[{resistant:true},4],[{vulnerable:true},10],[{immune:true},0]] as const){const hp=(await read(piercing)).current_hp;await act(piercing,{ability:'receive-damage',amount:5,damageType:'piercing',...extra});assert.equal((await read(piercing)).current_hp,hp-expected);}
  let hp=(await read(piercing)).current_hp;await act(piercing,{ability:'receive-damage',amount:5});assert.equal((await read(piercing)).current_hp,hp-5,'Resolved untyped damage is not doubled again');
  await turn(piercing);assert.equal(surge(await read(piercing)).piercing![0].seconds,54);await act(piercing,{ability:'wild-surge-time',seconds:53,elapsedInGame:true});hp=(await read(piercing)).current_hp;await act(piercing,{ability:'receive-damage',amount:1,damageType:'piercing'});assert.equal((await read(piercing)).current_hp,hp-2);
  await act(piercing,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});hp=(await read(piercing)).current_hp;await act(piercing,{ability:'receive-damage',amount:1,damageType:'piercing'});assert.equal((await read(piercing)).current_hp,hp-1);
  assert.equal((await req(`/characters/${copy.id}/actions`,'POST',{type:'shortRest'})).status,200);assert.equal(surge(await read(copy.id)).piercing![0].seconds,0);
 }

 for(const percentile of [73,74]){
  const poisoned=await create(3);await act(poisoned,check(await cast(poisoned)));const source=surge(await read(poisoned)).records[0].id;await act(poisoned,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const choice={candidates:[{name:'Self',feet:0,self:true},{name:'Enemy',feet:60,self:false}],allCreaturesInRange:true,targetRoll:percentile===73?1:2,hoursRoll:1},command={ability:'wild-surge-effect',id:source,poison:choice};
  await act(poisoned,{ability:'wild-surge-effect',id:source},400);
  for(const bad of [{allCreaturesInRange:false},{targetRoll:3},{hoursRoll:5},{candidates:[{name:'Enemy',feet:1,self:false}]},{candidates:[{name:'Self',feet:1,self:true}]},{candidates:[...choice.candidates,{name:'Enemy',feet:1}]}])await act(poisoned,{...command,poison:{...choice,...bad}},400);
  const done=await act(poisoned,command),record=surge(done.after).poison![0];assert.equal(record.hours,1);assert.equal(record.seconds,3600);assert.equal(record.targetRoll,choice.targetRoll);assert.equal(activeConditions(done.after).has('poisoned'),percentile===73);
  assert.equal((await req(`/characters/${poisoned}/actions`,'POST',done.command)).status,200);await act(poisoned,command,400);
  if(percentile===73){await act(poisoned,{ability:'roll-ability-check',attribute:'str',rolls:[18,4]});assert.equal(combat(await read(poisoned)).history[0].mode,'disadvantage');}
  else {const applied=await act(poisoned,{ability:'wild-surge-poison-applied',id:record.id,immune:false,appliedOnTarget:true});assert.equal((await req(`/characters/${poisoned}/actions`,'POST',applied.command)).status,200);await act(poisoned,{ability:'wild-surge-poison-applied',id:record.id,immune:true,appliedOnTarget:true},400);}
  const copy=await(await req(`/characters/${poisoned}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy).poison,surge(await read(poisoned)).poison);
  const doc=await(await req(`/characters/${poisoned}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).poison,surge(await read(poisoned)).poison);
  if(percentile===73){
   assert.equal((await req(`/characters/${copy.id}/actions`,'POST',{type:'shortRest'})).status,200);assert.equal(surge(await read(copy.id)).poison![0].seconds,0);assert.equal(activeConditions(await read(copy.id)).has('poisoned'),false);
   assert.equal((await req(`/characters/${imported.id}/actions`,'POST',{type:'longRest'})).status,200);assert.equal(surge(await read(imported.id)).poison![0].seconds,0);assert.equal(activeConditions(await read(imported.id)).has('poisoned'),false);
  }
  await turn(poisoned);assert.equal(surge(await read(poisoned)).poison![0].seconds,3594);
  await act(poisoned,{ability:'wild-surge-time',seconds:3593,elapsedInGame:true});assert.equal(surge(await read(poisoned)).poison![0].seconds,1);assert.equal(activeConditions(await read(poisoned)).has('poisoned'),percentile===73);
  await act(poisoned,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});assert.equal(surge(await read(poisoned)).poison![0].seconds,0);assert.equal(activeConditions(await read(poisoned)).has('poisoned'),false);
 }
 for(const percentile of [67,68]){
  const fear=await create(3);await act(fear,check(await cast(fear)));const source=surge(await read(fear)).records[0].id;await act(fear,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  if(percentile===68)await act(fear,{ability:'next-turn'});
  const command={ability:'wild-surge-effect',id:source,fear:{creature:'Nearest ogre',nearestConfirmed:true}};
  await act(fear,{ability:'wild-surge-effect',id:source},400);await act(fear,{...command,fear:{creature:'',nearestConfirmed:true}},400);await act(fear,{...command,fear:{creature:'Ogre',nearestConfirmed:false}},400);await act(fear,{...command,rolls:[1,1]},400);
  const applied=await act(fear,command),effect=combat(applied.after).selfEffects.find(e=>e.surgeSourceId===source)!;
  assert.equal(effect.fearSource,'Nearest ogre');assert.equal(effect.fromSpell,false);assert.equal(effect.expiry!.remaining,percentile===67?2:1);assert.ok(activeConditions(applied.after).has('frightened'));
  assert.equal((await req(`/characters/${fear}/actions`,'POST',applied.command)).status,200);await act(fear,command,400);
  await act(fear,{ability:'roll-ability-check',attribute:'str',fearSourceVisible:true,rolls:[18,4]});assert.equal(combat(await read(fear)).history[0].mode,'disadvantage');
  await act(fear,{ability:'roll-ability-check',attribute:'str',fearSourceVisible:false,rolls:[18]});assert.equal(combat(await read(fear)).history[0].mode,'normal');
  await act(fear,{ability:'roll-ability-check',attribute:'str',fearSourceVisible:true,mode:'advantage',rolls:[10]});assert.equal(combat(await read(fear)).history[0].mode,'normal');
  const copy=await(await req(`/characters/${fear}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(combat(copy).selfEffects,combat(await read(fear)).selfEffects);
  const doc=await(await req(`/characters/${fear}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(combat(imported).selfEffects,combat(await read(fear)).selfEffects);
  const other=await act(fear,{ability:'apply-self-effect',name:'Other fear',kind:'other',conditions:['frightened']});
  await act(fear,{ability:'next-turn'});assert.equal(combat(await read(fear)).selfEffects.find(e=>e.surgeSourceId===source)!.expiry!.remaining,1);
  await act(fear,{ability:'next-turn'});assert.equal(combat(await read(fear)).selfEffects.find(e=>e.surgeSourceId===source)!.expiry!.remaining,1,'Other creatures ending turns do not expire this fear');
  await act(fear,{ability:'start-own-turn'});assert.ok(combat(await read(fear)).selfEffects.some(e=>e.surgeSourceId===source));await act(fear,{ability:'next-turn'});
  assert.ok(!combat(await read(fear)).selfEffects.some(e=>e.surgeSourceId===source));assert.ok(activeConditions(await read(fear)).has('frightened'),'Independent fear survives');
  await act(fear,{ability:'end-self-effect',effectId:other.command.requestId});assert.ok(!activeConditions(await read(fear)).has('frightened'));
 }
 for(const percentile of [65,66]){
  const lightning=await create(3);await act(lightning,check(await cast(lightning)));const source=surge(await read(lightning)).records[0].id;await act(lightning,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const choice={targets:[{name:'Near',feet:0},{name:'Edge',feet:30},{name:'Other',feet:15}],creaturesInRange:true,rolls:[1,2,3,4]},resolve={ability:'wild-surge-effect',id:source,lightning:choice};
  await act(lightning,{ability:'wild-surge-effect',id:source},400);
  for(const bad of [{targets:[{name:'Far',feet:31}]},{targets:[{name:'Near',feet:0},{name:'near',feet:1}]},{targets:[...choice.targets,{name:'Fourth',feet:1}]},{creaturesInRange:false},{rolls:[1,2,3]},{rolls:[1,2,3,11]}])await act(lightning,{...resolve,lightning:{...choice,...bad}},400);
  const before=await read(lightning),done=await act(lightning,resolve),event=surge(done.after).lightning![0];assert.equal(event.base,10);assert.deepEqual(event.rolls,[1,2,3,4]);assert.equal(event.targets.length,3);assert.equal(event.sourceId,source);assert.equal(done.after.current_hp,100);assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.deepEqual(combat(done.after).classState.spellCasts,combat(before).classState.spellCasts);
  assert.equal((await req(`/characters/${lightning}/actions`,'POST',done.command)).status,200);await act(lightning,resolve,400);
  const customCopy=await(await req(`/characters/${lightning}/copy`,'POST')).json();ids.push(customCopy.id);
  const adjusted={ability:'wild-surge-lightning-applied',id:event.id,index:0,mode:'final',finalAmount:7,adjustmentNote:'Ward absorbed 3',appliedOnTarget:true};
  for(const bad of [{adjustmentNote:''},{finalAmount:undefined},{finalAmount:-1},{finalAmount:1.5},{resistant:true},{vulnerable:true},{immune:true},{mode:'calculated'}])await act(customCopy.id,{...adjusted,...bad},400);
  await act(customCopy.id,adjusted);const customTarget=surge(await read(customCopy.id)).lightning![0].targets[0];assert.equal(customTarget.finalDamage,7);assert.equal(customTarget.adjustmentNote,'Ward absorbed 3');assert.equal(customTarget.mode,'final');assert.equal(surge(await read(customCopy.id)).lightning![0].base,10);
  const customDoc=await(await req(`/characters/${customCopy.id}/export`)).json(),customImported=await(await req('/characters/import','POST',customDoc)).json();ids.push(customImported.id);assert.deepEqual(surge(customImported).lightning,surge(await read(customCopy.id)).lightning);
  for(const [index,flags,total] of [[0,{resistant:true},5],[1,{vulnerable:true},20],[2,{immune:true,resistant:true,vulnerable:true},0]] as const){await act(lightning,{ability:'wild-surge-lightning-applied',id:event.id,index,...flags,appliedOnTarget:true});assert.equal(surge(await read(lightning)).lightning![0].targets[index].finalDamage,total);}
  await act(lightning,{ability:'wild-surge-lightning-applied',id:event.id,index:0,appliedOnTarget:true},400);assert.equal((await read(lightning)).current_hp,100);
  const copy=await(await req(`/characters/${lightning}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy).lightning,surge(await read(lightning)).lightning);
  const doc=await(await req(`/characters/${lightning}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).lightning,surge(await read(lightning)).lightning);
 }
 {
  const empty=await create(3);await act(empty,check(await cast(empty)));const id=surge(await read(empty)).records[0].id;await act(empty,{ability:'wild-surge-roll',id,rolls:[65]});
  await act(empty,{ability:'wild-surge-effect',id,lightning:{targets:[],creaturesInRange:true,rolls:[1,1,1,1]}},400);
  await act(empty,{ability:'wild-surge-effect',id,lightning:{targets:[],creaturesInRange:true}});assert.equal(surge(await read(empty)).lightning![0].base,0);assert.deepEqual(surge(await read(empty)).lightning![0].rolls,[]);
 }
 // Spell Bombardment shares its once-per-turn budget across missile and ordinary spell dice.
 {
  const bomber=await create(18,{_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--spell-bombardment--lvl18'].map(feature_id=>({feature_id,name:feature_id}))});
  const wave=await cast(bomber);await act(bomber,check(wave));const source=surge(await read(bomber)).records[0].id;
  await act(bomber,{ability:'wild-surge-roll',id:source,rolls:[9]});await act(bomber,{ability:'wild-surge-effect',id:source});const castId=combat(await read(bomber)).classState.spellCasts[0].id;
  await act(bomber,{ability:'surge-missile-roll',castId,targets:[{name:'One',darts:4},{name:'Two',darts:3}],targetsVisibleInRange:true,roll:4});
  const record=combat(await read(bomber)).classState.spellRolls.find(s=>s.cast.id===castId)!.surgeMissiles!;
  const use={ability:'surge-missile-bombardment',castId,damageId:record.id,expectedDamageRevision:1,roll:2};
  const copies=[];for(let i=0;i<3;i++){const copy=await(await req(`/characters/${bomber}/copy`,'POST')).json();ids.push(copy.id);copies.push(copy.id);}
  const [otherFirst,applied,expired]=copies;
  await act(otherFirst,{ability:'spell-roll-damage',castId:wave,index:0,rolls:[[8,1]]});const ordinary=combat(await read(otherFirst)).classState.spellRolls.find(s=>s.cast.id===wave)!.instances[0].damage!;
  await act(otherFirst,{ability:'spell-bombardment',castId:wave,index:0,damageId:ordinary.id,expectedDamageRevision:ordinary.revision,part:0,die:0,roll:1});await act(otherFirst,use,400);
  await act(applied,{ability:'surge-missile-applied',castId,damageId:record.id,index:0,finalDamage:20,targetRulesConfirmed:true});await act(applied,use,400);
  await turn(expired);await act(expired,use,400);
  await act(bomber,{...use,roll:5},400);const result=await act(bomber,use),updated=combat(result.after).classState.spellRolls.find(s=>s.cast.id===castId)!.surgeMissiles!;
  assert.equal(updated.perDart,7);assert.equal(updated.revision,2);assert.deepEqual(updated.targets.map(t=>t.base),[28,21]);assert.equal(updated.bombardment!.roll,2);
  assert.equal((await req(`/characters/${bomber}/actions`,'POST',result.command)).status,200);await act(bomber,{...use,expectedDamageRevision:2},400);
  await act(bomber,{ability:'surge-missile-applied',castId,damageId:record.id,index:0,finalDamage:20,targetRulesConfirmed:true},400);
  await act(bomber,{ability:'surge-missile-applied',castId,damageId:record.id,expectedDamageRevision:2,index:0,finalDamage:28,targetRulesConfirmed:true});
  await act(bomber,{ability:'spell-roll-damage',castId:wave,index:0,rolls:[[8,1]]});const waveDamage=combat(await read(bomber)).classState.spellRolls.find(s=>s.cast.id===wave)!.instances[0].damage!;
  await act(bomber,{ability:'spell-bombardment',castId:wave,index:0,damageId:waveDamage.id,expectedDamageRevision:waveDamage.revision,part:0,die:0,roll:1},400);
 }
 for(const percentile of [9,10]){
  const missile=await create(3);await act(missile,check(await cast(missile)));const source=surge(await read(missile)).records[0].id;
  await act(missile,{ability:'wild-surge-roll',id:source,rolls:[percentile]});const before=await read(missile);
  await act(missile,{ability:'wild-surge-effect',id:source});const after=await read(missile),castRecord=combat(after).classState.spellCasts[0];
  assert.equal(castRecord.spellId,'magic-missile');assert.equal(castRecord.castLevel,5);assert.equal(castRecord.pool,null);assert.equal(castRecord.surgeCasting!.center,'chosen-targets');assert.equal(after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(after.feature_resources_json,before.feature_resources_json);assert.ok(!after.spells.some((s:{spell_id:string})=>s.spell_id==='magic-missile'));assert.ok(!combat(after).classState.spellSaves.some(s=>s.cast.id===castRecord.id));
  const roll={ability:'surge-missile-roll',castId:castRecord.id,targets:[{name:'Enemy',darts:4},{name:'Shielded enemy',darts:3}],targetsVisibleInRange:true,roll:3};
  await act(missile,{...roll,targets:[{name:'Enemy',darts:6}]},400);await act(missile,{...roll,targets:[{name:'Enemy',darts:4},{name:'enemy',darts:3}]},400);await act(missile,{...roll,roll:5},400);await act(missile,{...roll,targetsVisibleInRange:false},400);
  const resolved=await act(missile,roll),session=combat(resolved.after).classState.spellRolls.find(s=>s.cast.id===castRecord.id)!;assert.equal(session.surgeMissiles!.perDart,4);assert.deepEqual(session.surgeMissiles!.targets.map(t=>t.base),[16,12]);assert.equal(resolved.after.current_hp,100);
  assert.equal((await req(`/characters/${missile}/actions`,'POST',resolved.command)).status,200);await act(missile,roll,400);
  await act(missile,{ability:'spell-manual-damage',castId:castRecord.id,index:0,effect:'extra darts',damageTriggered:true,groups:[{type:'force',amount:99}]},400);
  await act(missile,{ability:'surge-missile-applied',castId:castRecord.id,damageId:session.surgeMissiles!.id,index:1,finalDamage:0,targetRulesConfirmed:true});
  await act(missile,{ability:'surge-missile-applied',castId:castRecord.id,damageId:session.surgeMissiles!.id,index:1,finalDamage:12,targetRulesConfirmed:true},400);
  const copy=await(await req(`/characters/${missile}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(combat(copy).classState.spellRolls,combat(await read(missile)).classState.spellRolls);
  const doc=await(await req(`/characters/${missile}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(combat(imported).classState.spellRolls,combat(await read(missile)).classState.spellRolls);
  await act(missile,{ability:'wild-surge-effect',id:source},400);
 }
 for(const percentile of [29,30]){
  const moved=await create(3);await act(moved,{ability:'create-spell-slot',level:1,bonusAvailable:true});await act(moved,check(await cast(moved)));const source=surge(await read(moved)).records[0].id;
  await act(moved,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const relocation={from:'Near the wall',to:'Visible balcony',feet:60,destinationVisibleUnoccupied:true},move={ability:'wild-surge-effect',id:source,relocation};
  await act(moved,{ability:'wild-surge-effect',id:source},400);
  for(const extra of [{feet:61},{feet:-1},{from:''},{to:''},{destinationVisibleUnoccupied:false}])await act(moved,{...move,relocation:{...relocation,...extra}},400);
  await act(moved,{...move,rolls:[1,1]},400);await act(moved,{...move,pool:'regular'},400);
  const blind=await act(moved,{ability:'apply-self-effect',name:'Blind',kind:'other',conditions:['blinded']});await act(moved,move,400);await act(moved,{ability:'end-self-effect',effectId:blind.command.requestId});
  if(percentile===30)await act(moved,{ability:'next-turn'});
  const before=await read(moved),first=await act(moved,move);assert.equal(first.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(first.after.feature_resources_json,before.feature_resources_json);
  assert.deepEqual(combat(first.after).classState.attacks,combat(before).classState.attacks,'Spontaneous teleport does not consume another action');
  assert.equal(surge(first.after).relocation!.feet,60);assert.equal(surge(first.after).relocation!.to,relocation.to);assert.equal(surge(first.after).relocation!.sourceId,source);assert.equal(surge(first.after).records[0].applied,true);
  assert.equal(surge(first.after).teleport,undefined,'One-off teleport does not grant the repeatable 43–44 effect');
  assert.equal((await req(`/characters/${moved}/actions`,'POST',first.command)).status,200);await act(moved,move,400);
  const copy=await(await req(`/characters/${moved}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy).relocation,surge(first.after).relocation);await act(copy.id,move,400);
  const doc=await(await req(`/characters/${moved}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).relocation,surge(first.after).relocation);
 }
 for(const percentile of [43,44]){
  const tele=await create(3);await act(tele,check(await cast(tele)));const source=surge(await read(tele)).records[0].id;
  await act(tele,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const jump={ability:'wild-surge-teleport',sourceId:source,from:'Behind the pillar',to:'Across the room',feet:20,destinationConfirmed:true};
  await act(tele,jump,400);await act(tele,{ability:'wild-surge-effect',id:source,rolls:[1,1]},400);await act(tele,{ability:'wild-surge-effect',id:source,relocation:{from:'A',to:'B',feet:20,destinationVisibleUnoccupied:true}},400);await act(tele,{ability:'wild-surge-effect',id:source});
  assert.equal(surge(await read(tele)).teleport!.seconds,60);
  for(const extra of [{feet:21},{feet:-1},{from:''},{to:''},{destinationConfirmed:false},{sourceId:crypto.randomUUID()}])await act(tele,{...jump,...extra},400);
  // This table entry does not require sight or walking speed; teleporting does not spend a spell slot.
  await act(tele,{ability:'apply-self-effect',name:'Blind and held',kind:'other',conditions:['blinded','grappled','restrained']});
  const before=await read(tele),first=await act(tele,jump);assert.equal(first.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(first.after.feature_resources_json,before.feature_resources_json);
  assert.equal(surge(first.after).teleport!.last!.feet,20);assert.equal(surge(first.after).teleport!.last!.to,jump.to);assert.equal(combat(first.after).classState.attacks.bonusUsed,true);
  assert.equal((await req(`/characters/${tele}/actions`,'POST',first.command)).status,200);await act(tele,jump,400);
  await act(tele,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2},400);
  const copy=await(await req(`/characters/${tele}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy).teleport,surge(await read(tele)).teleport);
  const doc=await(await req(`/characters/${tele}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).teleport,surge(await read(tele)).teleport);
  await act(tele,{ability:'next-turn'});await act(tele,jump,400);await act(tele,{ability:'start-own-turn'});assert.equal(surge(await read(tele)).teleport!.seconds,54);
  await act(tele,{...jump,feet:5,to:'Near the door'});await turn(tele);
  await act(tele,{ability:'apply-self-effect',name:'Stunned',kind:'other',conditions:['stunned']});await act(tele,jump,400);
  assert.equal(surge(await read(tele)).teleport!.seconds,48,'Incapacitation prevents use but does not end the timed surge');
  await act(copy.id,{ability:'wild-surge-time',seconds:59,elapsedInGame:true});assert.equal(surge(await read(copy.id)).teleport!.seconds,1);
  await act(copy.id,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});assert.equal(surge(await read(copy.id)).teleport!.seconds,0);await act(copy.id,jump,400);
 }
 for(const percentile of [7,8]){
  const fire=await create(3);await act(fire,check(await cast(fire)));const source=surge(await read(fire)).records[0].id;
  await act(fire,{ability:'wild-surge-roll',id:source,rolls:[percentile]});const before=await read(fire);
  await act(fire,{ability:'wild-surge-effect',id:source});const after=await read(fire),fireCast=combat(after).classState.spellCasts[0];
  assert.equal(fireCast.spellId,'fireball');assert.equal(fireCast.castLevel,3);assert.equal(fireCast.pool,null);assert.equal(fireCast.metamagic,null);assert.equal(fireCast.surgeCasting!.sourceId,source);assert.equal(fireCast.surgeCasting!.center,'self');
  assert.equal(after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(after.feature_resources_json,before.feature_resources_json);assert.ok(!after.spells.some((s:{spell_id:string})=>s.spell_id==='fireball'));
  const fireSession=combat(after).classState.spellRolls.find(s=>s.cast.id===fireCast.id)!;assert.equal(fireSession.profile.parts[0].count,8);assert.equal(fireSession.profile.parts[0].sides,6);
  assert.equal(combat(after).classState.spellSaves.find(s=>s.cast.id===fireCast.id)!.targets[0].name,after.name);
  await act(fire,{ability:'spell-roll-damage',castId:fireCast.id,index:0,rolls:[[1,2,3,4,5,6,1,2]]});
  const damage=combat(await read(fire)).classState.spellRolls.find(s=>s.cast.id===fireCast.id)!.instances[0].damage!;assert.equal(damage.total,24);
  await act(fire,{ability:'spell-empower',castId:fireCast.id,index:0,damageId:damage.id,expectedDamageRevision:1,dice:[{part:0,die:0}],rolls:[6]},400);
  await act(fire,{ability:'wild-surge-effect',id:source},400);
  // Copy/export must preserve the forced cast and permit completing its pending save.
  const copied=await(await req(`/characters/${fire}/copy`,'POST')).json();ids.push(copied.id);
  const exported=await(await req(`/characters/${fire}/export`)).json();
  const importResponse=await req('/characters/import','POST',exported);assert.equal(importResponse.status,201,await importResponse.clone().text());
  const imported=await importResponse.json();ids.push(imported.id);
  for(const portable of [copied,imported]){
   const saved=combat(await read(portable.id));
   assert.deepEqual(saved.classState.spellRolls.find(s=>s.cast.id===fireCast.id),combat(await read(fire)).classState.spellRolls.find(s=>s.cast.id===fireCast.id));
   assert.deepEqual(saved.classState.spellSaves.find(s=>s.cast.id===fireCast.id)!.cast.surgeCasting,fireCast.surgeCasting);
   await act(portable.id,{ability:'spell-target-save',castId:fireCast.id,index:0,number:1,saveAbility:'dex',result:'passed'});
   const ownSave=combat(await read(portable.id)).classState.spellSaves.find(s=>s.cast.id===fireCast.id)!.targets[0].saves[0];
   await act(portable.id,{ability:'spell-save-damage',castId:fireCast.id,index:0,saveId:ownSave.id,mode:'base',groups:[{type:'fire',amount:24}],sourceRoll:{id:damage.id,revision:damage.revision},damageUsesThisSave:true});
   const completed=combat(await read(portable.id)).classState.spellSaves.find(s=>s.cast.id===fireCast.id)!.targets[0].saves[0];
   assert.equal(completed.damage!.total,12);assert.equal((await read(portable.id)).current_hp,100,'Recording target damage does not apply HP twice');
   await act(portable.id,{ability:'spell-save-applied',castId:fireCast.id,index:0,saveId:ownSave.id});
   await act(portable.id,{ability:'spell-target-save',castId:fireCast.id,index:0,number:2,saveAbility:'dex',result:'failed'},400);
   await act(portable.id,{ability:'wild-surge-effect',id:source},400);
  }
  assert.equal(combat(await read(fire)).classState.spellSaves.find(s=>s.cast.id===fireCast.id)!.targets[0].saves.length,0,'Portable characters do not mutate the original pending save');
 }

 for(const ending of ['turn','zero']){
  const plant=await create(3);await act(plant,check(await cast(plant)));const plantId=surge(await read(plant)).records[0].id;
  await act(plant,{ability:'wild-surge-roll',id:plantId,rolls:[ending==='turn'?41:42]});
  await act(plant,{ability:'wild-surge-effect',id:plantId});assert.ok(activeConditions(await read(plant)).has('incapacitated'));
  await act(plant,{ability:'cast-spell',spellId:'fire-bolt'},400);
  for(const damageType of DAMAGE_TYPES.filter(t=>t!=='healing')){
   const hp=(await read(plant)).current_hp;await act(plant,{ability:'receive-damage',amount:1,damageType});assert.equal((await read(plant)).current_hp,hp-2);
  }
  let hp=(await read(plant)).current_hp;await act(plant,{ability:'receive-damage',amount:5,damageType:'fire',resistant:true});assert.equal((await read(plant)).current_hp,hp-4);
  hp=(await read(plant)).current_hp;await act(plant,{ability:'receive-damage',amount:5,damageType:'fire',vulnerable:true});assert.equal((await read(plant)).current_hp,hp-10,'vulnerability does not stack');
  hp=(await read(plant)).current_hp;await act(plant,{ability:'receive-damage',amount:5,damageType:'fire',immune:true});assert.equal((await read(plant)).current_hp,hp);
  await act(plant,{ability:'receive-damage',amount:5});assert.equal((await read(plant)).current_hp,hp-5,'already resolved untyped damage is not doubled again');
  if(ending==='turn'){
   await turn(plant);assert.equal(surge(await read(plant)).plant!.ended,'turn-start');assert.ok(!activeConditions(await read(plant)).has('incapacitated'));
   await act(plant,{ability:'cast-spell',spellId:'fire-bolt'});
   hp=(await read(plant)).current_hp;await act(plant,{ability:'receive-damage',amount:1,damageType:'fire'});assert.equal((await read(plant)).current_hp,hp-1);
  }else{
   await act(plant,{ability:'receive-damage',amount:30,damageType:'force'});assert.equal((await read(plant)).current_hp,0);assert.equal(surge(await read(plant)).plant!.ended,'zero-hp');assert.equal((await read(plant)).life_status,'dying');
  }
  assert.equal(surge(await read(plant)).plant!.active,false);
 }

 for(const level of [3,14]){
  const recurring=await create(level);await act(recurring,check(await cast(recurring)));const root=surge(await read(recurring)).records[0].id;
  await act(recurring,{ability:'wild-surge-roll',id:root,rolls:level===14?[2,99]:[1]});
  if(level===14)await act(recurring,{ability:'wild-surge-choose',id:root,index:0});
  await act(recurring,{ability:'wild-surge-effect',id:root});
  const castRoot=surge(await read(recurring)).records[0].castId;
  for(let i=0;i<10;i++){
   await turn(recurring);let r=surge(await read(recurring)).records[0];
   assert.equal(r.reason,'recurring');assert.equal(r.triggerSourceId,root);assert.equal(r.castId,castRoot);assert.equal(r.d20,null);assert.equal(r.controlled,level===14);
   assert.equal(surge(await read(recurring)).recurring!.seconds,54-i*6);
   if(i===0){
    await act(recurring,{ability:'wild-surge-roll',id:r.id,rolls:level===14?[1,39]:[2]});
    if(level===14)await act(recurring,{ability:'wild-surge-choose',id:r.id,index:0});
    r=surge(await read(recurring)).records[0];assert.ok(r.applied);assert.match(r.note,/ignores/);
    await act(recurring,{ability:'wild-surge-effect',id:r.id},400);
    assert.equal(surge(await read(recurring)).recurring!.seconds,54,'ignored roll must not restart duration');
   }else{
    await act(recurring,{ability:'wild-surge-roll',id:r.id,rolls:level===14?[1,39]:[39]});
    if(level===14)await act(recurring,{ability:'wild-surge-choose',id:r.id,index:1});
    await act(recurring,{ability:'wild-surge-effect',id:r.id,rolls:[1,1]});
   }
  }
  const before=surge(await read(recurring)).records.length;await turn(recurring);assert.equal(surge(await read(recurring)).records.length,before,'no eleventh turn-start surge');
 }

 for(const finish of ['attack','spell','time']){
  const invisible=await create(3,{_inventory:[{equipment_id:'dagger',quantity:1}]});
  await act(invisible,check(await cast(invisible)));const invisId=surge(await read(invisible)).records[0].id;
  await act(invisible,{ability:'wild-surge-roll',id:invisId,rolls:[finish==='spell'?90:89]});
  await act(invisible,{ability:'wild-surge-effect',id:invisId});
  assert.ok(activeConditions(await read(invisible)).has('invisible'));
  await act(invisible,{ability:'cast-spell',spellId:'not-a-spell'},400);
  assert.ok(activeConditions(await read(invisible)).has('invisible'),'failed cast preserves invisibility');
  if(finish==='attack'){
   await act(invisible,{ability:'weapon-roll',weaponId:'dagger',kind:'attack',options:{},rolls:[5,16]});
   assert.equal(combat(await read(invisible)).history[0].mode,'advantage');
   assert.equal(surge(await read(invisible)).invisibility!.ended,'attack');
  }else if(finish==='spell'){
   await turn(invisible);await act(invisible,{ability:'cast-spell',spellId:'fire-bolt'});
   assert.equal(surge(await read(invisible)).invisibility!.ended,'spell');
  }else{
   await act(invisible,{ability:'wild-surge-time',seconds:59,elapsedInGame:true});assert.ok(activeConditions(await read(invisible)).has('invisible'));
   await act(invisible,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});
  }
  assert.ok(!activeConditions(await read(invisible)).has('invisible'));
 }

 for(const roll of [93,94]){
  const growing=await create(3,{race_id:'halfling',_inventory:[{equipment_id:'greatsword',quantity:1}]});
  assert.equal(effectiveCreatureSize(await read(growing)),'Small');
  const attack={ability:'weapon-roll',weaponId:'greatsword',kind:'attack',options:{}};
  await act(growing,attack);assert.equal(combat(await read(growing)).history[0].mode,'disadvantage');
  await act(growing,check(await cast(growing)));const growthId=surge(await read(growing)).records[0].id;
  await act(growing,{ability:'wild-surge-roll',id:growthId,rolls:[roll]});
  await act(growing,{ability:'wild-surge-effect',id:growthId,rolls:[1,1]},400);
  await act(growing,{ability:'wild-surge-effect',id:growthId});
  assert.equal(surge(await read(growing)).growth!.sourceId,growthId);
  assert.equal(effectiveCreatureSize(await read(growing)),'Medium');
  await act(growing,attack);assert.equal(combat(await read(growing)).history[0].mode,'normal');
  await act(growing,{ability:'wild-surge-time',seconds:59,elapsedInGame:true});
  assert.equal(effectiveCreatureSize(await read(growing)),'Medium');
  await act(growing,{ability:'wild-surge-time',seconds:1,elapsedInGame:true});
  assert.equal(effectiveCreatureSize(await read(growing)),'Small');
  await act(growing,attack);assert.equal(combat(await read(growing)).history[0].mode,'disadvantage');
  assert.equal((await read(growing)).derived.snapshot.size,'Small');
 }
 const sized=await create(3);assert.equal((await read(sized)).derived.snapshot.size,'Medium');
 for(const manual of [false,true]){
  const maximum=await create(3,{_spells:['thunderwave','magic-missile'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});await act(maximum,check(await cast(maximum)));const maxId=surge(await read(maximum)).records[0].id;await act(maximum,{ability:'wild-surge-roll',id:maxId,rolls:[33]});await act(maximum,{ability:'wild-surge-effect',id:maxId});await turn(maximum);
  await act(maximum,{ability:'cast-spell',spellId:manual?'magic-missile':'thunderwave',pool:'regular',slotLevel:1});const maxCast=combat(await read(maximum)).classState.spellCasts[0];assert.equal(maxCast.surgeDamageId,maxId);assert.equal(surge(await read(maximum)).nextDamage!.seconds,0);
  if(manual){const entry={ability:'spell-manual-damage',castId:maxCast.id,index:0,effect:'Three darts at maximum',damageTriggered:true,groups:[{type:'force',amount:15}]};await act(maximum,entry,400);await act(maximum,{...entry,surgeMaximumConfirmed:true});assert.equal(combat(await read(maximum)).classState.spellRolls.at(-1)!.instances[0].damage!.total,15);}
  else{await act(maximum,{ability:'spell-roll-damage',castId:maxCast.id,index:0});assert.equal(combat(await read(maximum)).classState.spellRolls.at(-1)!.instances[0].damage!.total,16);}
 }
 const saveSurge=await create(3);await act(saveSurge,check(await cast(saveSurge)));const saveSurgeId=surge(await read(saveSurge)).records[0].id;await act(saveSurge,{ability:'wild-surge-roll',id:saveSurgeId,rolls:[21]});await act(saveSurge,{ability:'wild-surge-effect',id:saveSurgeId});await turn(saveSurge);
 await act(saveSurge,{ability:'cast-spell',spellId:'thunderwave'},400);assert.ok(surge(await read(saveSurge)).nextSave!.seconds>0);
 await act(saveSurge,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,targets:{targets:[{name:'Surge target',metamagic:false}],eligibleTargets:true}});
 const saveCast=combat(await read(saveSurge)).classState.spellCasts[0];assert.equal(saveCast.surgeSaveId,saveSurgeId);assert.equal(surge(await read(saveSurge)).nextSave!.seconds,0);
 await act(saveSurge,{ability:'spell-target-save',castId:saveCast.id,index:0,number:1,saveAbility:'con',result:'roll',rolls:[2,19]});assert.equal(combat(await read(saveSurge)).classState.spellSaves.at(-1)!.targets[0].saves[0].mode,'disadvantage');
 const eye=await create(3);await act(eye,check(await cast(eye)));const eyeId=surge(await read(eye)).records[0].id;await act(eye,{ability:'wild-surge-roll',id:eyeId,rolls:[25]});await act(eye,{ability:'wild-surge-effect',id:eyeId});
 const visualCheck={ability:'roll-ability-check',attribute:'wis',skill:'perception',sightBased:true,rolls:[2,18]};
 await act(eye,visualCheck);const visualRecord=combat(await read(eye)).classState.abilityChecks.at(-1)!;assert.equal(visualRecord.mode,'advantage');assert.equal(visualRecord.surgeEyeId,eyeId);assert.deepEqual(visualRecord.original.dice,[2,18]);
 await act(eye,{...visualCheck,mode:'disadvantage',rolls:[8]});assert.equal(combat(await read(eye)).classState.abilityChecks.at(-1)!.mode,'normal');
 for(const override of [{sightBased:false},{skill:'investigation'},{attribute:'int'}]){await act(eye,{...visualCheck,...override,rolls:[8]});assert.equal(combat(await read(eye)).classState.abilityChecks.at(-1)!.mode,'normal');assert.equal(combat(await read(eye)).classState.abilityChecks.at(-1)!.surgeEyeId,undefined);}
 await act(eye,{...visualCheck,sightBased:false,sightOnly:true});assert.equal(combat(await read(eye)).classState.abilityChecks.at(-1)!.mode,'advantage');
 await act(eye,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await act(eye,{...visualCheck,rolls:[8]});assert.equal(combat(await read(eye)).classState.abilityChecks.at(-1)!.mode,'normal');assert.equal(combat(await read(eye)).classState.abilityChecks.at(-1)!.surgeEyeId,undefined);
 const accelerated=await create(3);await act(accelerated,check(await cast(accelerated)));const accelerationId=surge(await read(accelerated)).records[0].id;await act(accelerated,{ability:'wild-surge-roll',id:accelerationId,rolls:[27]});await act(accelerated,{ability:'wild-surge-effect',id:accelerationId});await turn(accelerated);
 const acceleratedCast=await act(accelerated,{ability:'cast-spell',spellId:'fire-bolt'});assert.equal(combat(acceleratedCast.after).classState.spellCasts[0].effective.castingTime,'1 bonus action');assert.equal(combat(acceleratedCast.after).classState.spellTiming.bonus,true);
 await act(accelerated,{ability:'cast-spell',spellId:'fire-bolt'},400);await act(accelerated,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2},400);
 await turn(accelerated);await act(accelerated,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});assert.equal(combat(await read(accelerated)).classState.spellCasts[0].effective.castingTime,'1 bonus action');
 await act(accelerated,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await turn(accelerated);await act(accelerated,{ability:'cast-spell',spellId:'fire-bolt'});assert.equal(combat(await read(accelerated)).classState.spellCasts[0].effective.castingTime,'1 action');
 const mute=await create(3,{_features:['font-of-magic','metamagic-1','metamagic-subtle-spell','wild-magic--wild-magic-surge--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3,option_type:'class_feature',option_id:'metamagic-subtle-spell'}],_spells:['thunderwave','fire-bolt','minor-illusion'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});
 await act(mute,check(await cast(mute)));const muteId=surge(await read(mute)).records[0].id;await act(mute,{ability:'wild-surge-roll',id:muteId,rolls:[49]});await act(mute,{ability:'wild-surge-effect',id:muteId});await turn(mute);
 await act(mute,{ability:'cast-spell',spellId:'fire-bolt'},400);await act(mute,{ability:'cast-spell',spellId:'fire-bolt',metamagic:'subtle'});assert.equal(JSON.parse((await read(mute)).feature_resources_json)['rule:sorcerer:font-of-magic'].used,1);
 await turn(mute);await act(mute,{ability:'cast-spell',spellId:'minor-illusion'});await act(mute,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await turn(mute);await act(mute,{ability:'cast-spell',spellId:'fire-bolt'});
 for(const ritualClass of ['wizard','artificer']){
  const ritualist=await create(4,{_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},{class_id:ritualClass,level:1}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1',ritualClass==='wizard'?'spellcasting-wizard':'artificer--spellcasting--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:[{spell_id:'thunderwave',spellcasting_source:'sorcerer'},{spell_id:'detect-magic',spellcasting_source:ritualClass,is_prepared:1}],_inventory:[{equipment_id:'thieves-tools',quantity:1}]});
  await act(ritualist,check(await cast(ritualist)));const pending=surge(await read(ritualist)).records[0].id;await act(ritualist,{ability:'wild-surge-roll',id:pending,rolls:[50]});await turn(ritualist);
  const focus={itemKey:(await read(ritualist)).inventory[0].instance_id,held:true};
  await act(ritualist,{ability:`start-${ritualClass}-ritual`,spellId:'detect-magic',...(ritualClass==='artificer'?{focus,componentsReady:true}:{bookAndComponents:true})});
  await act(ritualist,{ability:'wild-surge-effect',id:pending});
  const state=combat(await read(ritualist)),ritual=ritualClass==='wizard'?state.classState.wizardRituals[0]:state.classState.artificer.rituals[0];
  assert.equal(ritual.status,'interrupted');assert.equal(ritual.reason,'verbal-components-unavailable');assert.equal(state.concentration,'');
  await act(ritualist,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});const expired=combat(await read(ritualist));assert.equal((ritualClass==='wizard'?expired.classState.wizardRituals[0]:expired.classState.artificer.rituals[0]).status,'interrupted');
 }
 const shield=await create(3);const original=await read(shield),baseAc=bardCombatStats(original,combat(original)).armorClass!;await act(shield,check(await cast(shield)));const shieldId=surge(await read(shield)).records[0].id;await act(shield,{ability:'wild-surge-roll',id:shieldId,rolls:[51]});await act(shield,{ability:'wild-surge-effect',id:shieldId});let shielded=await read(shield);assert.equal(bardCombatStats(shielded,combat(shielded)).armorClass,baseAc+2);
 await act(shield,{ability:'receive-damage',amount:11,damageType:'fire',magicMissile:true},400);await act(shield,{ability:'receive-damage',amount:11,damageType:'force',magicMissile:true});assert.equal((await read(shield)).current_hp,100);
 await act(shield,{ability:'receive-damage',amount:11,damageType:'force'});assert.equal((await read(shield)).current_hp,89);
 await act(shield,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});shielded=await read(shield);assert.equal(bardCombatStats(shielded,combat(shielded)).armorClass,baseAc);await act(shield,{ability:'receive-damage',amount:11,damageType:'force',magicMissile:true});assert.equal((await read(shield)).current_hp,78);
 const resist=await create(3,{max_hp:1000,current_hp:1000});await act(resist,check(await cast(resist)));const resistId=surge(await read(resist)).records[0].id;await act(resist,{ability:'wild-surge-roll',id:resistId,rolls:[71]});await act(resist,{ability:'wild-surge-effect',id:resistId});
 let hp=1000;for(const damageType of ['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder']){await act(resist,{ability:'receive-damage',amount:11,damageType});hp-=5;assert.equal((await read(resist)).current_hp,hp,damageType);}
 await act(resist,{ability:'receive-damage',amount:11,damageType:'force',resistant:true});hp-=5;assert.equal((await read(resist)).current_hp,hp,'Resistance does not stack');
 await act(resist,{ability:'receive-damage',amount:11,damageType:'radiant',vulnerable:true});hp-=10;assert.equal((await read(resist)).current_hp,hp);
 await act(resist,{ability:'receive-damage',amount:11,damageType:'fire',immune:true});assert.equal((await read(resist)).current_hp,hp);
 await act(resist,{ability:'receive-damage',amount:11});hp-=11;assert.equal((await read(resist)).current_hp,hp,'Already resolved damage is not reduced again');
 const resistanceCopy=await(await req(`/characters/${resist}/copy`,'POST')).json();ids.push(resistanceCopy.id);assert.deepEqual(surge(resistanceCopy).resistance,surge(await read(resist)).resistance);
 await turn(resist);assert.equal(surge(await read(resist)).resistance!.seconds,54);await act(resist,{ability:'wild-surge-time',seconds:54,elapsedInGame:true});await act(resist,{ability:'receive-damage',amount:11,damageType:'force'});assert.equal((await read(resist)).current_hp,hp-11);
 const regen=await create(3,{current_hp:20});await act(regen,check(await cast(regen)));const regenId=surge(await read(regen)).records[0].id;await act(regen,{ability:'wild-surge-roll',id:regenId,rolls:[15]});await act(regen,{ability:'wild-surge-effect',id:regenId});assert.equal((await read(regen)).current_hp,20);
 await act(regen,{ability:'start-own-turn'},400);
 for(let i=1;i<=10;i++){await turn(regen);assert.equal((await read(regen)).current_hp,20+i*5);assert.equal(surge(await read(regen)).regeneration!.seconds,60-i*6);}
 await turn(regen);assert.equal((await read(regen)).current_hp,70);
 const timed=await create(3,{current_hp:20});await act(timed,check(await cast(timed)));const timedId=surge(await read(timed)).records[0].id;await act(timed,{ability:'wild-surge-roll',id:timedId,rolls:[16]});await act(timed,{ability:'wild-surge-effect',id:timedId});await act(timed,{ability:'wild-surge-time',seconds:59,elapsedInGame:true});await turn(timed);assert.equal((await read(timed)).current_hp,20);
 for(const [warlockLevel,spendRegular] of [[1,true],[3,true],[3,false]] as const){
  const mixed=await create(3+warlockLevel,{_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},{class_id:'warlock',level:warlockLevel}]});
  if(spendRegular){await cast(mixed);await turn(mixed);}
  await act(mixed,{ability:'cast-spell',spellId:'thunderwave',pool:'pact',slotLevel:warlockLevel===1?1:2,castingClass:'sorcerer'});
  await act(mixed,check(surge(await read(mixed)).window!.castId));const pending=surge(await read(mixed)).records[0].id;await act(mixed,{ability:'wild-surge-roll',id:pending,rolls:[60]});
  const before=await read(mixed);assert.equal(before.pact_slots_used,1);
  if(warlockLevel===1)await act(mixed,{ability:'wild-surge-effect',id:pending},400);
  if(warlockLevel===3&&spendRegular)await act(mixed,{ability:'wild-surge-effect',id:pending,pool:'pact'},400);
  const restorePact=warlockLevel===1||!spendRegular;
  const result=await act(mixed,{ability:'wild-surge-effect',id:pending,pool:restorePact?'pact':'regular'});
  assert.equal(result.after.pact_slots_used,restorePact?0:1);
  if(restorePact)assert.equal(result.after.spell_slots_used_json,before.spell_slots_used_json);
  else assert.equal(JSON.parse(result.after.spell_slots_used_json)[0],0);
  assert.equal((await req(`/characters/${mixed}/actions`,'POST',result.command)).status,200);
  await act(mixed,{ability:'wild-surge-effect',id:pending,pool:restorePact?'pact':'regular'},400);
 }
 const slotOwner=await create(3);await act(slotOwner,{ability:'create-spell-slot',level:1,bonusAvailable:true});await act(slotOwner,{ability:'cast-spell',spellId:'thunderwave',pool:'created',slotLevel:1});await turn(slotOwner);
 await act(slotOwner,check(await cast(slotOwner)));const slotId=surge(await read(slotOwner)).records[0].id;await act(slotOwner,{ability:'wild-surge-roll',id:slotId,rolls:[59]});
 await act(slotOwner,{ability:'wild-surge-effect',id:slotId},400);await act(slotOwner,{ability:'wild-surge-effect',id:slotId,pool:'pact'},400);
 const slotsBefore=await read(slotOwner);const slotResult=await act(slotOwner,{ability:'wild-surge-effect',id:slotId,pool:'created'});assert.equal(combat(slotResult.after).classState.sorcerer.createdSlots[0].used,0);assert.equal(slotResult.after.spell_slots_used_json,slotsBefore.spell_slots_used_json);await act(slotOwner,{ability:'wild-surge-effect',id:slotId,pool:'regular'},400);
 const rested=await create(3);await act(rested,check(await cast(rested)));const restId=surge(await read(rested)).records[0].id;await act(rested,{ability:'wild-surge-roll',id:restId,rolls:[59]});
 const rest=await req(`/characters/${rested}/actions`,'POST',{type:'longRest',requestId:crypto.randomUUID(),expectedRevision:(await read(rested)).revision});assert.equal(rest.status,200,await rest.clone().text());
 await act(rested,{ability:'wild-surge-effect',id:restId,pool:'regular'},400);const restBefore=await read(rested);const noSlot=await act(rested,{ability:'wild-surge-effect',id:restId});assert.equal(noSlot.after.spell_slots_used_json,restBefore.spell_slots_used_json);assert.ok(surge(noSlot.after).records[0].applied);assert.match(surge(noSlot.after).records[0].note,/no expended spell slot/);
 const healed=await create(3,{current_hp:90});const healCast=await cast(healed);await act(healed,check(healCast));const healId=surge(await read(healed)).records[0].id;
 await act(healed,{ability:'wild-surge-effect',id:healId},400);await act(healed,{ability:'wild-surge-roll',id:healId,rolls:[39]});
 await act(healed,{ability:'wild-surge-effect',id:healId,rolls:[11,1]},400);
 const heal=await act(healed,{ability:'wild-surge-effect',id:healId,rolls:[9,7]});assert.equal(heal.after.current_hp,100);assert.match(surge(heal.after).records[0].note,/9\+7/);
 assert.equal((await req(`/characters/${healed}/actions`,'POST',heal.command)).status,200);await act(healed,{ability:'wild-surge-effect',id:healId},400);
 for(const dead of [false,true]){
  const fallen=await create(3);await act(fallen,check(await cast(fallen)));const pending=surge(await read(fallen)).records[0].id;await act(fallen,{ability:'wild-surge-roll',id:pending,rolls:[40]});
  const before=await read(fallen);const damage=await req(`/characters/${fallen}/actions`,'POST',{type:'takeDamage',amount:dead?200:100,requestId:crypto.randomUUID(),expectedRevision:before.revision});assert.equal(damage.status,200,await damage.clone().text());assert.equal((await read(fallen)).current_hp,0);
  const result=await act(fallen,{ability:'wild-surge-effect',id:pending,rolls:[1,2]},dead?400:200);assert.equal(result.after.current_hp,dead?0:3);
 }
 const restored=await create(3);await act(restored,{ability:'create-spell-slot',level:1,bonusAvailable:true});const restoreCast=await cast(restored);await act(restored,check(restoreCast));const restoreId=surge(await read(restored)).records[0].id;await act(restored,{ability:'wild-surge-roll',id:restoreId,rolls:[100]});
 await act(restored,{ability:'wild-surge-effect',id:restoreId,rolls:[1,1]},400);
 const restoredResult=await act(restored,{ability:'wild-surge-effect',id:restoreId});assert.equal(JSON.parse(restoredResult.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,0);await act(restored,{ability:'wild-surge-effect',id:restoreId},400);
 const id=await create(3);await act(id,check(crypto.randomUUID()),400);const cid=await cast(id);await act(id,check(cid,{dmRequires:false}),400);
 const first=await act(id,check(cid));const rid=surge(first.after).records[0].id;assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);await act(id,check(cid),400);await act(id,{ability:'wild-surge-roll',id:rid,rolls:[20,30]},400);await act(id,{ability:'wild-surge-roll',id:rid,rolls:[100]});assert.equal(surge(await read(id)).records[0].choice,0);await act(id,{ability:'wild-surge-roll',id:rid,rolls:[50]},400);await act(id,{ability:'wild-surge-applied',id:rid,note:'Resolved entry 99–100 at table',resolvedAtTable:true});
 await turn(id);const c2=await cast(id);await act(id,check(c2,{roll:12}));assert.ok(surge(await read(id)).records[0].applied);assert.equal(surge(await read(id)).records[0].rolls.length,0);
 const high=await create(14);await act(high,{ability:'tides-of-chaos',kind:'check'});await act(high,{ability:'roll-ability-check',attribute:'str',rolls:[3,18]});const hc=await cast(high);
 await act(high,check(hc,{reason:'tides',roll:undefined}));let record=surge(await read(high)).records[0];assert.ok(combat(await read(high)).classState.sorcerer.tides!.used);await act(high,{ability:'wild-surge-roll',id:record.id,rolls:[7]},400);await act(high,{ability:'wild-surge-roll',id:record.id,rolls:[7,99]});assert.equal(combat(await read(high)).classState.sorcerer.tides!.used,false);record=surge(await read(high)).records[0];assert.equal(record.choice,null);await act(high,{ability:'wild-surge-applied',id:record.id,note:'Too early',resolvedAtTable:true},400);await act(high,{ability:'wild-surge-choose',id:record.id,index:1});await act(high,{ability:'wild-surge-choose',id:record.id,index:0},400);assert.equal(surge(await read(high)).records[0].choice,1);
 const copy=await (await req(`/characters/${high}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(surge(copy),surge(await read(high)));const doc=await (await req(`/characters/${high}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(surge(imp),surge(await read(high)));
 const edit=combat(await read(high));edit.classState.sorcerer.surge={records:[]};await req(`/characters/${high}`,'PUT',{combat_state_json:JSON.stringify(edit)});assert.equal(surge(await read(high)).records[0].choice,1);
 const stale=await create(3);const sc=await cast(stale);await act(stale,{ability:'roll-ability-check',attribute:'str',rolls:[10]});await act(stale,check(sc),400);
 const cantrip=await create(3);await act(cantrip,{ability:'cast-spell',spellId:'fire-bolt'});assert.equal(surge(await read(cantrip)).window,undefined);
 const bad=await create(3,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:3}]});await act(bad,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});await act(bad,check(combat(await read(bad)).classState.spellCasts[0].id),400);
 console.log('PASS Wild Surge: cast/DM/turn gates, d20 miss/hit, percentile dice, Controlled Chaos frozen choice, Tides recharge after roll, replay, expiry and portability');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
