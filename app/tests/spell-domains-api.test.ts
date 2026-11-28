import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { newPreset, makePart } from '../shared/combat-rolls.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type':'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const session = (c: {combat_state_json: string}) => state(c).classState.spellRolls.at(-1)!;
const damage = (c: {combat_state_json: string}) => session(c).instances[0].damage!;
const used = (c: {feature_resources_json: string}) => JSON.parse(c.feature_resources_json)['rule:channel-divinity'].used;
const strip = (c: Awaited<ReturnType<typeof read>>) => {delete c.derived?.snapshot?.generatedAt; return c;};
async function command(id: number, body: unknown, expected = 200) {
  const before = strip(await read(id)), r = await req(`/characters/${id}/actions`, 'POST', body);
  const responseBody = await r.text();
  assert.equal(r.status, expected, responseBody);
  if (expected !== 200) assert.deepEqual(strip(await read(id)), before, 'failed transaction preserves all fields');
  return JSON.parse(responseBody);
}
async function action(id: number, selection: unknown, expected = 200) {
  const body = {type:'resolveClassAction',requestId:randomUUID(),expectedRevision:(await read(id)).revision,selection};
  return {record:await command(id, body, expected), body};
}
async function patch(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body); assert.equal(r.status, 200, await r.clone().text()); return r.json();}
async function next(id: number) {await action(id,{ability:'next-turn'}); await action(id,{ability:'start-own-turn'});}
async function create(domain: 'tempest' | 'grave', level = 6) {
  const r = await req('/characters','POST',{name:'Spell domain API',race_id:'human',class_id:'cleric',level:level+3,max_hp:60,current_hp:60,
    ability_scores_json:'{"str":14,"dex":14,"con":14,"int":14,"wis":18,"cha":18}',
    _classes:[{class_id:'cleric',subclass_id:domain,level},{class_id:'sorcerer',level:3}],
    _features:['channel-divinity-1-rest',domain==='tempest'?'tempest--channel-divinity-destructive-wrath--lvl2':'grave--channel-divinity-path-to-the-grave--lvl2','font-of-magic','metamagic-1','metamagic-empowered-spell','tcoe2020--sorcerer-metamagic-transmuted-spell'].map(feature_id=>({feature_id,name:feature_id})),
    _rule_choices:['metamagic-empowered-spell','tcoe2020--sorcerer-metamagic-transmuted-spell'].map(option_id=>({choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',option_type:'class_feature',option_id,level:3})),
    _spells:[{spell_id:'inflict-wounds',spellcasting_source:'cleric',is_prepared:1},...['thunderwave','chromatic-orb','scorching-ray','ice-knife','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer',is_prepared:1}))]});
  assert.equal(r.status,201,await r.clone().text()); const c=await r.json();ids.push(c.id);return c;
}
async function cast(id: number, spellId: string, extra = {}) {
  return (await action(id,{ability:'cast-spell',spellId,castingClass:spellId==='inflict-wounds'?'cleric':'sorcerer',...(spellId==='fire-bolt'?{}:{pool:'regular',slotLevel:1}),...extra})).record;
}
try {
  let c=await create('tempest');const id=c.id;
  c=await cast(id,'thunderwave',{slotLevel:3}); let castId=session(c).cast.id;
  const maximum={ability:'spell-roll-damage',castId,index:0,destructiveWrath:true,rolls:[[]]};
  await action(id,{...maximum,rolls:[[8,8,8,8]]},400);
  const max=await action(id,maximum);c=max.record;assert.equal(damage(c).total,32);assert.equal(used(c),1);assert.ok(damage(c).parts[0].maximized);
  assert.equal((await command(id,max.body)).revision,c.revision);await command(id,{...max.body,requestId:randomUUID()},409);await action(id,maximum,400);
  await action(id,{ability:'spell-empower',castId,index:0,damageId:damage(c).id,expectedDamageRevision:1,dice:[{part:0,die:0}],rolls:[1]},400);
  // The same maximum is the source for target saves: halve on success, then resistance.
  await action(id,{ability:'spell-roll-targets',castId,targets:['Ogre'],eligibleTargets:true});
  c=(await action(id,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'con',result:'passed'})).record;
  const saveId=state(c).classState.spellSaves.at(-1)!.targets[0].saves.at(-1)!.id;
  c=(await action(id,{ability:'spell-save-damage',castId,index:0,saveId,mode:'base',damageUsesThisSave:true,sourceRoll:{id:damage(c).id,revision:1},groups:[{type:'thunder',amount:32,resistant:true}]})).record;
  assert.equal(state(c).classState.spellSaves.at(-1)!.targets[0].saves.at(-1)!.damage!.total,8);
  const forged=state(c);forged.classState.spellRolls=[];forged.history.find(r=>r.spellDomain)!.total=999;
  c=await patch(id,{combat_state_json:JSON.stringify(forged)});assert.equal(damage(c).total,32);assert.equal(state(c).history.find(r=>r.spellDomain)!.total,32);
  await next(id);c=await cast(id,'chromatic-orb');castId=session(c).cast.id;
  c=(await action(id,{ability:'spell-roll-attack',castId,index:0,target:'Ogre',rolls:[20]})).record;
  c=(await action(id,{ability:'spell-roll-damage',castId,index:0,damageType:'lightning',destructiveWrath:true,rolls:[[]]})).record;
  assert.equal(damage(c).total,48);assert.equal(used(c),2);
  await next(id);c=await cast(id,'thunderwave');castId=session(c).cast.id;
  await action(id,{ability:'spell-roll-damage',castId,index:0,destructiveWrath:true,rolls:[[]]},400);
  c=await command(id,{type:'shortRest'});assert.equal(used(c),0);
  c=(await action(id,{ability:'spell-roll-damage',castId,index:0,destructiveWrath:true,rolls:[[]]})).record;assert.equal(damage(c).total,16);
  await next(id);
  // Preset-only lightning qualifies; spell fire dice can be empowered, maximum dice cannot.
  const preset={...newPreset(),name:'Mixed ray',sourceType:'spell' as const,sourceId:'scorching-ray',parts:[makePart({id:'storm',name:'Storm',damageType:'lightning',count:1,die:6}),makePart({id:'heal',name:'Healing',damageType:'healing',count:1,die:4})]};
  const s=state(await read(id));s.presets=[preset];await patch(id,{combat_state_json:JSON.stringify(s)});
  c=await cast(id,'scorching-ray',{slotLevel:2,presetId:preset.id});castId=session(c).cast.id;
  c=(await action(id,{ability:'spell-roll-attack',castId,index:0,target:'Other',rolls:[20]})).record;
  c=(await action(id,{ability:'spell-roll-damage',castId,index:0,destructiveWrath:true,rolls:[[1,2,3,4]],presetRolls:[[],[4]]})).record;
  assert.equal(damage(c).total,22);assert.equal(damage(c).healing![0].total,4);assert.equal(damage(c).healing![0].dice.length,1);
  c=(await action(id,{ability:'spell-empower',castId,index:0,damageId:damage(c).id,expectedDamageRevision:1,dice:[{part:0,die:0}],rolls:[6]})).record;
  assert.equal(damage(c).total,27);assert.ok(damage(c).parts[1].maximized);assert.equal(used(c),2);
  await command(id,{type:'longRest'});assert.equal(used(await read(id)),0);
  c=await cast(id,'scorching-ray',{slotLevel:2,metamagic:'transmuted',damageConversion:{from:'fire',to:'lightning'}});castId=session(c).cast.id;
  await action(id,{ability:'spell-roll-attack',castId,index:0,target:'Ogre',rolls:[20]});
  c=(await action(id,{ability:'spell-roll-damage',castId,index:0,destructiveWrath:true,rolls:[[]]})).record;assert.equal(damage(c).total,24);assert.equal(damage(c).parts[0].type,'lightning');
  await command(id,{type:'longRest'});
  await patch(id,{_classes:[{class_id:'cleric',subclass_id:'tempest',level:1},{class_id:'sorcerer',level:3}],level:4});
  c=await cast(id,'thunderwave');castId=session(c).cast.id;await action(id,{ability:'spell-roll-damage',castId,index:0,destructiveWrath:true},400);
  await patch(id,{_classes:[{class_id:'cleric',subclass_id:'tempest',level:2},{class_id:'sorcerer',level:3}],level:5});
  await action(id,{ability:'spell-roll-damage',castId,index:0,destructiveWrath:true});

  c=await create('grave');const graveCharacter=c.id;
  const curse=await action(graveCharacter,{ability:'path-to-grave',target:'Ogre',visibleWithin30:true});await next(graveCharacter);
  c=await cast(graveCharacter,'inflict-wounds');castId=session(c).cast.id;
  const attack=await action(graveCharacter,{ability:'spell-roll-attack',castId,index:0,target:'Ogre',rolls:[20]});
  const claim={ability:'spell-grave-hit',castId,index:0,attackId:attack.body.requestId,graveId:curse.body.requestId,firstHit:true};
  c=(await action(graveCharacter,claim)).record;await action(graveCharacter,claim,400);
  const boundEdit=state(c);const originalAttack=boundEdit.history.find(r=>r.id===attack.body.requestId)!;const keptTotal=originalAttack.total;
  originalAttack.total=999;originalAttack.rows[0].dice=[1];boundEdit.classState.spellRolls=[];boundEdit.classState.cleric.domains.graves=[];
  c=await patch(graveCharacter,{combat_state_json:JSON.stringify(boundEdit)});
  assert.equal(state(c).history.find(r=>r.id===attack.body.requestId)!.total,keptTotal);
  assert.deepEqual(state(c).history.find(r=>r.id===attack.body.requestId)!.rows[0].dice,[20]);
  await action(graveCharacter,{ability:'cleric-time',minutes:1});
  c=(await action(graveCharacter,{ability:'spell-roll-damage',castId,index:0,rolls:[[1,2,3,4,5,6]]})).record;
  const damageId=damage(c).id;
  c=(await action(graveCharacter,{ability:'spell-empower',castId,index:0,damageId,expectedDamageRevision:1,dice:[{part:0,die:0}],rolls:[10]})).record;assert.equal(damage(c).total,30);
  const final={ability:'spell-grave-damage',castId,index:0,damageId,expectedDamageRevision:2,choice:{graveId:curse.body.requestId,modifiers:[{type:'necrotic',resistant:true}]}};
  await action(graveCharacter,{...final,expectedDamageRevision:1},400);
  const applied=await action(graveCharacter,final);c=applied.record;assert.equal(damage(c).total,30);assert.equal(damage(c).grave!.total,30);assert.ok(damage(c).locked);
  assert.equal(damage(c).grave!.sourceRevision,2);assert.equal(used(c),1);
  assert.equal((await command(graveCharacter,applied.body)).revision,c.revision);await action(graveCharacter,final,400);
  await action(graveCharacter,{ability:'spell-empower',castId,index:0,damageId,expectedDamageRevision:2,dice:[{part:0,die:1}],rolls:[10]},400);
  const corrupted=state(c);corrupted.classState.spellRolls=[];corrupted.classState.cleric.domains.graves=[];
  c=await patch(graveCharacter,{combat_state_json:JSON.stringify(corrupted)});assert.equal(damage(c).grave!.total,30);assert.equal(state(c).classState.cleric.domains.graves[0].status,'resolved');
  for(const path of ['copy','import']) {
    const response=path==='copy'?await req(`/characters/${graveCharacter}/copy`,'POST'):await req('/characters/import','POST',await(await req(`/characters/${graveCharacter}/export`)).json());
    assert.equal(response.status,201,await response.clone().text());const copy=await response.json();ids.push(copy.id);assert.deepEqual(session(await read(copy.id)),session(c));
  }
  c=(await action(graveCharacter,{ability:'spell-roll-applied',castId,index:0,damageId,expectedDamageRevision:2})).record;assert.ok(damage(c).applied);
  c=await command(graveCharacter,{type:'longRest'});assert.equal(used(c),0);assert.equal(damage(c).grave!.total,30);
  c=await create('grave');const multi=c.id;
  const multiCurse=await action(multi,{ability:'path-to-grave',target:'Ogre',visibleWithin30:true});await next(multi);
  c=await cast(multi,'scorching-ray',{slotLevel:2});castId=session(c).cast.id;
  for(const [index,target,raw] of [[0,'Other',10],[1,'Ogre',1],[2,'Ogre',20]] as const) {
    const a=await action(multi,{ability:'spell-roll-attack',castId,index,target,rolls:[raw]});
    await action(multi,{ability:'spell-grave-hit',castId,index,attackId:a.body.requestId,graveId:multiCurse.body.requestId,firstHit:true},index===2?200:400);
  }
  c=(await action(multi,{ability:'spell-roll-damage',castId,index:2,rolls:[[1,1,1,1]]})).record;
  c=(await action(multi,{ability:'spell-grave-damage',castId,index:2,damageId:session(c).instances[2].damage!.id,expectedDamageRevision:1,choice:{graveId:multiCurse.body.requestId,modifiers:[{type:'fire',immune:true}]}})).record;
  assert.equal(session(c).instances[2].damage!.grave!.total,0);assert.equal(state(c).classState.cleric.domains.graves[0].status,'resolved');
  console.log('PASS spell domains API: upcast maximum, automatic save reductions, critical/choice types, preset-only maximum and separate healing, selective Empowered dice, source levels and exhaustion/recovery, bound next-hit across expiry, latest-version Grave resistance, replay/stale/rollback, protected edits and copy/import/reload');
} finally {for(const id of ids)await req(`/characters/${id}`,'DELETE');}
