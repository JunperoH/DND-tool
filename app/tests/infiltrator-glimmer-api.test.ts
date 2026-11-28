import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const strip = (c: Awaited<ReturnType<typeof read>>) => {delete c.derived?.snapshot?.generatedAt; return c;};
async function command(id: number, body: unknown, expected = 200) {
  const before = strip(await read(id)), response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, expected, await response.clone().text());
  if (expected !== 200) assert.deepEqual(strip(await read(id)), before);
  return response.json();
}
async function action(id: number, selection: unknown, expected = 200) {
  const body = {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: (await read(id)).revision, selection};
  return {record: await command(id, body, expected), body};
}
async function patch(id: number, body: unknown) {const r = await req(`/characters/${id}`, 'PUT', body); assert.equal(r.status, 200, await r.clone().text()); return r.json();}
try {
  const response=await req('/characters','POST',{name:'Infiltrator API',race_id:'human',class_id:'artificer',level:19,max_hp:80,current_hp:80,
    ability_scores_json:'{"str":13,"dex":14,"con":14,"int":18,"wis":14,"cha":13}',
    _classes:[{class_id:'artificer',subclass_id:'armorer',level:15},{class_id:'wizard',level:2},{class_id:'druid',subclass_id:'circle-of-the-moon',level:2}],
    _features:['armorer--arcane-armor--lvl3','armorer--tools-of-the-trade--lvl3','armorer--armor-model--lvl3','armorer--perfected-armor--lvl15','wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--combat-wild-shape--lvl2','moon--circle-forms--lvl2'].map(feature_id=>({feature_id,name:feature_id})),
    _spells:[{spell_id:'fire-bolt',spellcasting_source:'wizard',is_prepared:1}],
    _inventory:[{equipment_id:'plate-armor',quantity:1,is_equipped:1},{equipment_id:'smiths-tools',quantity:1},{equipment_id:'longsword',quantity:1}]});
  assert.equal(response.status,201,await response.clone().text());let c=await response.json();const id=c.id;ids.push(id);
  c=(await action(id,{ability:'arcane-armor',itemKey:c.inventory[0].instance_id,toolKey:c.inventory[1].instance_id,toolsHeld:true,wearingArmor:true})).record;
  const armorId=state(c).classState.artificer.arcaneArmor.current!.id;
  c=(await action(id,{ability:'armor-model',armorId,model:'infiltrator',toolKey:c.inventory[1].instance_id,toolsHeld:true})).record;
  const records=()=>state(c).classState.artificer.arcaneArmor.glimmer!;
  const launcher={ability:'weapon-roll',weaponId:'armorer:lightning-launcher',kind:'attack',options:{},context:{attackTarget:{target:'Ogre',creature:true}},manual:[30]};
  async function shot(actual=8) {
    const a=await action(id,launcher);const d=await action(id,{...launcher,kind:'damage',attackId:a.body.requestId,hit:true,manual:[8]});c=d.record;
    const confirm={ability:'glimmer-actual-damage',effectId:d.body.requestId,actualLightning:actual,appliedInScene:true};
    await action(id,{...confirm,actualLightning:-1},400);await action(id,{...confirm,appliedInScene:false},400);
    c=(await action(id,confirm)).record;return d.body.requestId;
  }
  await shot(0);assert.equal(records()[0].active,false);
  const effectId=await shot();assert.equal(records()[0].active,true);
  const confirm={ability:'glimmer-actual-damage',effectId,actualLightning:8,appliedInScene:true};await action(id,confirm,400);
  const sword={...launcher,weaponId:'longsword',manual:[25]};
  await action(id,{...sword,context:{}},400);
  await action(id,{...sword,kind:'damage',hit:true,manual:[8]},400);
  const swordAttack=await action(id,sword);c=swordAttack.record;
  assert.equal(state(c).history[0].mode,'advantage');assert.equal(records()[0].claim!.attackId,swordAttack.body.requestId);
  assert.equal((await command(id,swordAttack.body)).revision,c.revision);await command(id,{...swordAttack.body,requestId:randomUUID()},409);
  await action(id,{...sword,kind:'damage',attackId:swordAttack.body.requestId,hit:true,manual:[8]},400);
  c=(await action(id,{...sword,kind:'damage',attackId:swordAttack.body.requestId,hit:true,options:{critical:true},manual:[9,7]})).record;
  assert.equal(records()[0].claim!.bonus,7);assert.ok(records()[0].active);assert.equal(state(c).history[0].rows[1].damageType,'lightning');
  c=(await action(id,{ability:'glimmer-bonus-applied',effectId,damageId:records()[0].claim!.damageId,appliedOnTargetSheet:true})).record;
  assert.equal(records()[0].claim!.applied,true);
  await action(id,{ability:'glimmer-bonus-applied',effectId,damageId:records()[0].claim!.damageId,appliedOnTargetSheet:true},400);
  assert.deepEqual(records(),state(await read(id)).classState.artificer.arcaneArmor.glimmer);
  const forged=state(c);forged.classState.artificer.arcaneArmor.glimmer=[];c=await patch(id,{combat_state_json:JSON.stringify(forged)});assert.equal(records()[0].claim!.bonus,7);
  const next=(await action(id,sword)).record;assert.equal(state(next).history[0].mode,'normal');
  c=(await action(id,{ability:'next-turn'})).record;assert.ok(records()[0].active);
  c=(await action(id,{ability:'start-own-turn'})).record;assert.equal(records()[0].active,false);
  const naturalEffect=await shot();
  const naturalCopyResponse=await req(`/characters/${id}/copy`,'POST');assert.equal(naturalCopyResponse.status,201,await naturalCopyResponse.clone().text());const naturalId=(await naturalCopyResponse.json()).id;ids.push(naturalId);
  let nc=(await action(naturalId,{ability:'wild-shape',formId:'wolf',timing:'bonus',seen:true,mergeEquipment:true})).record;
  const shape=state(nc).classState.druid.shape!, bite=shape.form.actions.find(a=>a.nameEn==='Bite')!;
  const na=await action(naturalId,{ability:'wild-shape-roll',shapeId:shape.id,actionId:bite.id,kind:'attack',target:'Ogre',creature:true,source:'normal',rolls:[20,8]});nc=na.record;
  const single=state(nc).classState.druid.singleAttacks.at(-1)!;assert.equal(state(nc).history[0].mode,'advantage');
  nc=(await action(naturalId,{ability:'wild-shape-roll',shapeId:shape.id,actionId:bite.id,kind:'damage',target:'Ogre',creature:true,singleId:single.id,hit:true,critical:true,rolls:[2,2,2,2,3,4]})).record;
  assert.equal(state(nc).classState.artificer.arcaneArmor.glimmer!.find(r=>r.id===naturalEffect)!.claim!.bonus,7);
  c=await command(id,{type:'shortRest'});
  const spellEffect=await shot();c=(await action(id,{ability:'cast-spell',spellId:'fire-bolt',castingClass:'wizard'})).record;
  const session=state(c).classState.spellRolls.at(-1)!;
  const spellAttack={ability:'spell-roll-attack',castId:session.cast.id,index:0,target:'Ogre',rolls:[20,8]};
  const sa=await action(id,spellAttack);c=sa.record;assert.equal(state(c).classState.spellRolls.at(-1)!.instances[0].attack!.mode,'advantage');
  await action(id,{ability:'spell-roll-damage',castId:session.cast.id,index:0,rolls:[[2,2,2,2,2,2,2,2]]},400);
  c=(await action(id,{ability:'spell-roll-damage',castId:session.cast.id,index:0,rolls:[[2,2,2,2,2,2,2,2],[3,4]]})).record;
  const spellDamage=state(c).classState.spellRolls.at(-1)!.instances[0].damage!;assert.equal(spellDamage.parts[1].type,'lightning');assert.equal(spellDamage.total,23);
  assert.equal(records().find(r=>r.id===spellEffect)!.claim!.bonus,7);
  c=await command(id,{type:'shortRest'});assert.ok(records().every(r=>!r.active));
  const externalEffect=await shot();
  const external={ability:'glimmer-external-attack',effectId:externalEffect,attacker:'Ally',modifier:3,rolls:[3,16],nextAttackInScene:true};
  const ea=await action(id,external);c=ea.record;assert.equal(records()[0].claim!.total,19);
  assert.equal((await command(id,ea.body)).revision,c.revision);await action(id,external,400);
  c=(await action(id,{ability:'glimmer-external-result',effectId:externalEffect,attackId:ea.body.requestId,outcome:'miss',rolls:[]})).record;
  assert.equal(records()[0].claim!.bonus,0);assert.ok(records()[0].active);
  c=(await action(id,{ability:'glimmer-incoming',effectId:externalEffect,modifier:3,rolls:[3,16],attackingArmorOwner:true})).record;assert.equal(state(c).history[0].total,6);
  c=(await action(id,{ability:'glimmer-incoming',effectId:externalEffect,modifier:3,otherMode:'advantage',rolls:[10],attackingArmorOwner:true})).record;assert.equal(state(c).history[0].mode,'normal');
  const exported=await req('/characters/import','POST',await(await req(`/characters/${id}/export`)).json());assert.equal(exported.status,201,await exported.clone().text());const copy=(await exported.json()).id;ids.push(copy);assert.deepEqual(state(await read(copy)).classState.artificer.arcaneArmor.glimmer,records());
  c=await command(id,{type:'longRest'});assert.ok(records().every(r=>!r.active));
  await action(id,external,400);
  const pendingAttack=await action(id,launcher);const pendingDamage=await action(id,{...launcher,kind:'damage',hit:true,attackId:pendingAttack.body.requestId,manual:[8]});c=pendingDamage.record;
  await action(id,launcher,400);
  c=await patch(id,{_classes:[{class_id:'artificer',subclass_id:'armorer',level:14},{class_id:'wizard',level:3},{class_id:'druid',subclass_id:'circle-of-the-moon',level:2}]});
  c=(await action(id,{ability:'glimmer-actual-damage',effectId:pendingDamage.body.requestId,actualLightning:8,appliedInScene:true})).record;assert.ok(records()[0].active,'source captured before downgrade');
  c=await command(id,{type:'shortRest'});
  const lowAttack=await action(id,launcher);c=(await action(id,{...launcher,kind:'damage',attackId:lowAttack.body.requestId,hit:true,manual:[8]})).record;
  assert.notEqual(records()[0].id,state(c).history[0].id,'total level does not grant level 15 feature');
  c=await patch(id,{_classes:[{class_id:'artificer',subclass_id:'armorer',level:15},{class_id:'wizard',level:2},{class_id:'druid',level:2}]});
  const declinedEffect=await shot();const declinedAttack=await action(id,sword);
  const decline={ability:'glimmer-decline-bonus',effectId:declinedEffect,attackId:declinedAttack.body.requestId,declinedOrMissed:true};
  c=(await action(id,decline)).record;assert.ok(records()[0].claim!.declined);assert.ok(records()[0].active);await action(id,decline,400);
  c=(await action(id,{...sword,kind:'damage',attackId:declinedAttack.body.requestId,hit:true,manual:[8]})).record;assert.equal(state(c).history[0].rows.length,1,'declined bonus cannot be added later');
  console.log('PASS Infiltrator API: real damage/immunity, ordinary weapon, wolf natural attack and automatic spell critical damage linkage, one next attack, external miss and incoming disadvantage, mode cancellation, duplicate/stale/rollback, edit protection, reload/import, own versus other turn, short/long rest and source snapshot across downgrade');
} finally {for(const id of ids)await req(`/characters/${id}`,'DELETE');}
