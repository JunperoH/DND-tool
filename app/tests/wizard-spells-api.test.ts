import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import { newPreset } from '../shared/combat-rolls.js';
import { calculateMulticlassSpellSlots } from '../src/engine/spell-slots.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}

const state=(r:{combat_state_json:string})=>combat(r).classState.wizardSpells;
const selectedSpells=['magic-missile','shield','scorching-ray','misty-step','web','fireball','counterspell','fly','cure-wounds'];
const configure=(mode:'mastery'|'signature',spells:[string,string],studiedEightHours?:true):ClassCombatSelection=>({ability:'configure-wizard-spells',mode,spells,inSpellbook:true,studiedEightHours});
const cast=(spellId:string,wizardCasting:'mastery'|'signature',slotLevel:number):ClassCombatSelection=>({ability:'cast-spell',spellId,wizardCasting,slotLevel,castingClass:'wizard'});
async function runtime(id:number,input:unknown){const response=await req(`/characters/${id}/actions`,'POST',input);await assertHttpStatus(response, 200);return response.json();}
async function put(id:number,patch:unknown){const before=await read(id),response=await req(`/characters/${id}`,'PUT',patch,before.revision);await assertHttpStatus(response, 200);return read(id);}
async function create(level=20,classes=[{class_id:'wizard',level}],custom=false){const response=await req('/characters','POST',{name:'Wizard spell talents API acceptance',race_id:'human',class_id:'wizard',level:classes.reduce((n,c)=>n+c.level,0),max_hp:80,current_hp:60,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}',spell_slots_total_json:JSON.stringify(calculateMulticlassSpellSlots(level)),spell_slots_used_json:'[0,0,0,0,0,0,0,0,0]',_classes:classes,_features:['spell-mastery','signature-spell'].map(feature_id=>({feature_id,name:feature_id,is_custom:custom?1:0})),_spells:selectedSpells.map(spell_id=>({spell_id,spellcasting_source:'wizard',is_prepared:0}))});await assertHttpStatus(response, 201);const id=(await response.json()).id;ids.push(id);return id;}
async function nextActionTurn(id:number){await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});}
try{
 const low=await create(17),high=await create(18),nineteen=await create(19),id=await create();
 await action(low,configure('mastery',['magic-missile','web']),400);await action(high,configure('signature',['fireball','fly']),400);await action(nineteen,configure('signature',['fireball','fly']),400);
 await action(high,configure('mastery',['magic-missile','web']));await action(high,cast('magic-missile','mastery',1),400);
 const prep=await action(high,{ability:'prepare-wizard-spells',spells:['magic-missile','web'],expectedRest:0,studied:true});assert.deepEqual(state(prep.record).prepared,['magic-missile','web']);
 await action(high,{ability:'prepare-wizard-spells',spells:['shield'],expectedRest:0,studied:true},400);
 const preset=newPreset();preset.name='Mastered Magic Missile';preset.sourceType='spell';preset.sourceId='magic-missile';preset.parts=[];const presetState=combat(await read(high));presetState.presets=[preset];await put(high,{combat_state_json:JSON.stringify(presetState)});
 const first=await action(high,{...cast('magic-missile','mastery',1),presetId:preset.id});assert.equal(first.record.spell_slots_used_json,prep.record.spell_slots_used_json);const receipt=combat(first.record).classState.spellCasts[0];assert.equal(receipt.pool,null);assert.equal(receipt.castLevel,1);assert.equal(receipt.wizardCasting?.mode,'mastery');assert.equal(receipt.preset?.id,preset.id);assert.ok(combat(first.record).classState.spellRolls.some(s=>s.cast.id===receipt.id));
 await nextActionTurn(high); await action(high,cast('magic-missile','mastery',1));await action(high,cast('magic-missile','mastery',2),400);await action(high,{...cast('magic-missile','mastery',1),pool:'regular'},400);
 await nextActionTurn(high); await action(high,{ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:2});assert.equal(JSON.parse((await read(high)).spell_slots_used_json)[1],1);
 await nextActionTurn(high); await action(high,cast('web','mastery',2));const studying=await read(high);assert.equal(combat(studying).concentration,'web');
 await action(high,configure('mastery',['shield','scorching-ray']),400);await action(high,configure('mastery',['cure-wounds','web'],true),400);await action(high,configure('mastery',['magic-missile','magic-missile'],true),400);
 const changed=await action(high,configure('mastery',['shield','scorching-ray'],true));assert.equal(combat(changed.record).concentration,'');assert.equal(changed.record.current_hp,studying.current_hp);assert.equal(changed.record.spell_slots_used_json,studying.spell_slots_used_json);assert.equal(state(changed.record).changes[0].studiedHours,8);await action(high,cast('magic-missile','mastery',1),400);
 await action(high,cast('shield','mastery',1),400);await runtime(high,{type:'longRest'});await action(high,{ability:'prepare-wizard-spells',spells:['shield','scorching-ray'],expectedRest:1,studied:true});await action(high,cast('shield','mastery',1));await action(high,cast('shield','mastery',1),400);
 const configured=await action(id,configure('signature',['fireball','fly']));await action(id,configure('signature',['fireball','counterspell']),400);
 await runtime(id,{type:'takeDamage',amount:60});await action(id,cast('fireball','signature',3),400);await runtime(id,{type:'heal',amount:60});
 const fire=await action(id,cast('fireball','signature',3));assert.equal(fire.record.spell_slots_used_json,configured.record.spell_slots_used_json);const fireCast=combat(fire.record).classState.spellCasts[0];assert.equal(fireCast.castLevel,3);
 const damage=await action(id,{ability:'spell-roll-damage',castId:fireCast.id,index:0,rolls:[[1,1,1,1,1,1,1,1]]});assert.equal(combat(damage.record).classState.spellRolls.find(s=>s.cast.id===fireCast.id)!.instances[0].damage!.total,8);
 await action(id,cast('fireball','signature',3),400);await nextActionTurn(id);await action(id,cast('fly','signature',3));assert.equal(combat(await read(id)).concentration,'fly');assert.deepEqual(state(await read(id)).signatureUsed,['fireball','fly']);
 await action(id,cast('fireball','signature',4),400);await nextActionTurn(id);await action(id,{ability:'cast-spell',spellId:'fireball',pool:'regular',slotLevel:4});assert.equal(JSON.parse((await read(id)).spell_slots_used_json)[3],1);
 const beforeEdit=await read(id), forgedCast=combat(beforeEdit), protectedSession=forgedCast.classState.spellRolls.find(session=>session.cast.id===fireCast.id)!;protectedSession.cast.pool='regular';protectedSession.cast.castLevel=9;protectedSession.cast.wizardCasting=undefined;protectedSession.instances[0].damage!.total=999;
 const protectedResult=await put(id,{combat_state_json:JSON.stringify(forgedCast)});assert.deepEqual(combat(protectedResult).classState.spellRolls.find(session=>session.cast.id===fireCast.id),combat(beforeEdit).classState.spellRolls.find(session=>session.cast.id===fireCast.id));
 const beforeDense=await read(id),dense=combat(beforeDense),template=dense.classState.spellRolls.find(session=>session.cast.id===fireCast.id)!;dense.classState.spellRolls=Array.from({length:40},()=>{const entry=structuredClone(template);entry.cast.id=crypto.randomUUID();entry.cast.wizardCasting=undefined;return entry;});
 const merged=await put(id,{combat_state_json:JSON.stringify(dense)});
 const mergedSessions=combat(merged).classState.spellRolls;
 const savedSessions=combat(beforeDense).classState.spellRolls.filter(session=>session.cast.wizardCasting);
 assert.equal(mergedSessions.length,dense.classState.spellRolls.length+savedSessions.length);
 for(const savedSession of savedSessions)assert.deepEqual(mergedSessions.find(session=>session.cast.id===savedSession.cast.id),savedSession);
 assert.equal(merged.spell_slots_used_json,beforeDense.spell_slots_used_json);
 const replayBefore=await read(id);assert.equal((await req(`/characters/${id}/actions`,'POST',fire.command)).status,200);assert.equal((await read(id)).revision,replayBefore.revision);
 const frozen=state(await read(id));const fake=combat(await read(id));fake.classState.wizardSpells.signatureUsed=[];fake.classState.wizardSpells.signature=null;await put(id,{combat_state_json:JSON.stringify(fake)});assert.deepEqual(state(await read(id)),frozen);
 await put(id,{_features:[]});await action(id,cast('fireball','signature',3),400);await put(id,{_features:[{feature_id:'signature-spell',name:'Signature Spells'}]});await action(id,cast('fireball','signature',3),400);
 const exported=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201);const copy=(await imported.json()).id;ids.push(copy);assert.deepEqual(state(await read(copy)),state(await read(id)));await action(copy,cast('fireball','signature',3),400);
 await runtime(copy,{type:'shortRest'});assert.deepEqual(state(await read(copy)).signatureUsed,[]);await action(copy,cast('fireball','signature',3));assert.deepEqual(state(await read(id)).signatureUsed,['fireball','fly']);
 await runtime(id,{type:'longRest'});assert.deepEqual(state(await read(id)).signatureUsed,[]);await action(id,cast('fireball','signature',3));
 await put(id,{level:19,_classes:[{class_id:'wizard',level:19}]});await action(id,cast('fly','signature',3),400);await put(id,{level:20,_classes:[{class_id:'wizard',level:20}]});await action(id,cast('fireball','signature',3),400);
 const fakeId=await create(20,undefined,true);await action(fakeId,configure('mastery',['magic-missile','web']),400);
 const mixed=await create(18,[{class_id:'wizard',level:18},{class_id:'sorcerer',level:2}]);await action(mixed,configure('mastery',['magic-missile','web']));await action(mixed,{ability:'prepare-wizard-spells',spells:['magic-missile','web'],expectedRest:0,studied:true});await action(mixed,cast('magic-missile','mastery',1));
 await put(mixed,{_spells:[{spell_id:'magic-missile',spellcasting_source:'sorcerer',is_prepared:1}]});await action(mixed,{...cast('magic-missile','mastery',1),castingClass:'sorcerer'},400);
 const beforeAmbiguous=await read(mixed);
 const ambiguous=await req(`/characters/${mixed}`,'PUT',{_spells:[{spell_id:'magic-missile',spellcasting_source:null,is_prepared:1},{spell_id:'web',spellcasting_source:'wizard',is_prepared:1}]},beforeAmbiguous.revision);
 await assertHttpStatus(ambiguous, 400);assert.equal((await ambiguous.json()).code,'invalid-sorcerer-learning');
 const afterAmbiguous=await read(mixed);for(const field of ['revision','combat_state_json','spell_slots_used_json'])assert.equal(afterAmbiguous[field],beforeAmbiguous[field]);assert.deepEqual(afterAmbiguous.spells,beforeAmbiguous.spells);
 await put(mixed,{_spells:[{spell_id:'magic-missile',spellcasting_source:'wizard',is_prepared:1},{spell_id:'web',spellcasting_source:'wizard',is_prepared:1}]});await nextActionTurn(mixed);const legacyWizard=await action(mixed,cast('magic-missile','mastery',1));assert.equal(combat(legacyWizard.record).classState.spellCasts[0].castingClass,'wizard');await action(mixed,{...cast('magic-missile','mastery',1),castingClass:'sorcerer'},400);
 assert.equal((await req(`/characters/${high}/actions`,'POST',changed.command)).status,200);const before=await read(high);assert.equal((await req(`/characters/${high}/actions`,'POST',{...changed.command,requestId:crypto.randomUUID()})).status,409);assert.equal((await read(high)).revision,before.revision);
 // A mastered attack preset freezes its formula and keeps the original cast/target through resolution.
 const combo=newPreset();combo.name='Mastered ray combo';combo.sourceType='spell';combo.sourceId='scorching-ray';
 combo.parts=[{id:'cold',name:'Declared cold',count:1,die:6,bonus:1,ability:'int',damageType:'cold',optional:true,enabled:true,critical:true,condition:'This hit qualifies'}];
 const comboState=combat(await read(high));comboState.presets=[combo];await put(high,{combat_state_json:JSON.stringify(comboState)});
 const freeCombo=await action(high,{...cast('scorching-ray','mastery',2),presetId:combo.id}),comboCast=combat(freeCombo.record).classState.spellCasts[0];
 assert.equal(comboCast.preset!.parts[0].resolvedBonus,5);assert.equal(comboCast.pool,null);assert.equal(comboCast.castingClass,'wizard');
 const comboSession=(record:{combat_state_json:string})=>combat(record).classState.spellRolls.find(session=>session.cast.id===comboCast.id)!;
 assert.equal(comboSession(freeCombo.record).instances.length,3);
 await action(high,{ability:'spell-roll-attack',castId:comboCast.id,index:0,target:'Guard',rolls:[20]});
 const originalCombo=comboSession(await read(high));
 const editedCombo=combat(await read(high));editedCombo.presets=[];editedCombo.classState.spellRolls.find(session=>session.cast.id===comboCast.id)!.cast.preset!.parts[0].resolvedBonus=999;
 await put(high,{combat_state_json:JSON.stringify(editedCombo),custom_ability_scores_json:'{"int":8}'});
 assert.deepEqual(comboSession(await read(high)),originalCombo);
 const comboDamage:ClassCombatSelection={ability:'spell-roll-damage',castId:comboCast.id,index:0,rolls:[[1,2,3,4]],presetParts:['cold'],presetConditionsConfirmed:true,presetRolls:[[2,3]]};
 await action(high,{...comboDamage,presetConditionsConfirmed:false},400);await action(high,{...comboDamage,presetRolls:[[2]]},400);
 const resolvedCombo=await action(high,comboDamage),result=comboSession(resolvedCombo.record).instances[0].damage!;
 assert.equal(result.total,20);assert.equal(resolvedCombo.record.spell_slots_used_json,freeCombo.record.spell_slots_used_json);
 const history=combat(resolvedCombo.record).history.find(entry=>entry.id===result.id)!;assert.equal(history.target,'Guard');assert.deepEqual(history.spellPreset,{castId:comboCast.id,id:combo.id,name:'Mastered ray combo'});
 const preReplay=await read(high);assert.equal((await req(`/characters/${high}/actions`,'POST',resolvedCombo.command)).status,200);assert.equal((await read(high)).revision,preReplay.revision);
 const applied=await action(high,{ability:'spell-roll-applied',castId:comboCast.id,index:0,damageId:result.id,expectedDamageRevision:result.revision});assert.equal(comboSession(applied.record).instances[0].damage!.applied,true);
 await action(high,comboDamage,400);await runtime(high,{type:'longRest'});assert.deepEqual(comboSession(await read(high)),comboSession(applied.record));
 await action(high,{...cast('scorching-ray','mastery',2),presetId:combo.id},400);
 // Explicit sources keep unprepared wizard spells separate from known sorcerer spells.
 const support=await create(18,[{class_id:'wizard',level:18},{class_id:'sorcerer',level:2}]);
 await put(support,{_spells:['magic-missile','web','mage-armor','shield','mage-hand'].map(spell_id=>({spell_id,spellcasting_source:'wizard',is_prepared:1}))});
 await action(support,{ability:'prepare-wizard-spells',spells:['magic-missile','web'],expectedRest:0,studied:true});
 for(const spellId of ['mage-armor','shield']){
  await action(support,{ability:'cast-spell',spellId,pool:'regular',slotLevel:1},400);
  await action(support,{ability:'cast-spell',spellId,pool:'regular',slotLevel:1,castingClass:'wizard'},400);
  await action(support,{ability:'cast-spell',spellId,pool:'regular',slotLevel:1,castingClass:'sorcerer'},400);
  const known=(await read(support)).spells;
  await put(support,{_spells:known.map((entry:{spell_id:string;spellcasting_source:string})=>({spell_id:entry.spell_id,spellcasting_source:entry.spell_id===spellId?'sorcerer':entry.spellcasting_source,is_prepared:1}))});
  const paid=await action(support,{ability:'cast-spell',spellId,pool:'regular',slotLevel:1,castingClass:'sorcerer'});
  assert.equal(combat(paid.record).classState.spellCasts[0].castingClass,'sorcerer');
  const beforeReplay=await read(support);assert.equal((await req(`/characters/${support}/actions`,'POST',paid.command)).status,200);assert.equal((await read(support)).revision,beforeReplay.revision);
 }
 await action(support,{ability:'cast-spell',spellId:'mage-hand',castingClass:'sorcerer'},400);
 await nextActionTurn(support);
 const cantrip=await action(support,{ability:'cast-spell',spellId:'mage-hand',castingClass:'wizard'});
 assert.equal(combat(cantrip.record).classState.spellCasts[0].castingClass,'wizard');
 assert.equal(JSON.parse(cantrip.record.spell_slots_used_json)[0],2);
 // Editing level/Intelligence preserves the old list, but cannot bypass its current budget.
 const editedWizard=await create(3);
 await action(editedWizard,{ability:'prepare-wizard-spells',spells:['magic-missile','web'],expectedRest:0,studied:true});
 await put(editedWizard,{level:1,_classes:[{class_id:'wizard',level:1}],ability_scores_json:'{"str":14,"dex":14,"con":14,"int":8,"wis":14,"cha":16}',_spells:[{spell_id:'magic-missile',spellcasting_source:'wizard',is_prepared:1},{spell_id:'web',spellcasting_source:'wizard',is_prepared:1},{spell_id:'shield',spellcasting_source:'wizard',is_prepared:1}]});
 assert.deepEqual(state(await read(editedWizard)).prepared,['magic-missile','web']);
 await action(editedWizard,{ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:1,castingClass:'wizard'},400);
 await action(editedWizard,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1,castingClass:'wizard'},400);
 await action(editedWizard,{ability:'prepare-wizard-spells',spells:['magic-missile'],expectedRest:0,studied:true},400);
 await runtime(editedWizard,{type:'longRest'});
 await action(editedWizard,{ability:'prepare-wizard-spells',spells:['web'],expectedRest:1,studied:true},400);
 await action(editedWizard,{ability:'prepare-wizard-spells',spells:['magic-missile'],expectedRest:1,studied:true});
 const recoveredCast=await action(editedWizard,{ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:1,castingClass:'wizard'});
 assert.equal(JSON.parse(recoveredCast.record.spell_slots_used_json)[0],1);
 assert.deepEqual(state(recoveredCast.record).prepared,['magic-missile']);
 console.log('PASS Wizard spell talents API: level/source/book/preparation gates, at-will lowest-level casts, paid upcasting, independent signature uses, automatic damage/concentration, 8-hour study without rest, atomic failures, replay, portability, rest and downgrade preservation');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
