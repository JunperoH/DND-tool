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
  const response=await req('/characters','POST',{name:'Guardian API',race_id:'human',class_id:'artificer',level:17,max_hp:80,current_hp:80,
    ability_scores_json:'{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes:[{class_id:'artificer',subclass_id:'armorer',level:15},{class_id:'paladin',level:2}],
    _features:['armorer--arcane-armor--lvl3','armorer--tools-of-the-trade--lvl3','armorer--armor-model--lvl3','armorer--perfected-armor--lvl15','divine-smite'].map(feature_id=>({feature_id,name:feature_id})),
    _inventory:[{equipment_id:'plate-armor',quantity:1,is_equipped:1},{equipment_id:'smiths-tools',quantity:1}]});
  assert.equal(response.status,201,await response.clone().text());let c=await response.json();const id=c.id;ids.push(id);
  c=(await action(id,{ability:'arcane-armor',itemKey:c.inventory[0].instance_id,toolKey:c.inventory[1].instance_id,toolsHeld:true,wearingArmor:true})).record;
  const armorId=state(c).classState.artificer.arcaneArmor.current!.id;
  c=(await action(id,{ability:'armor-model',armorId,model:'guardian',toolKey:c.inventory[1].instance_id,toolsHeld:true})).record;
  const guardian=()=>state(c).classState.artificer.arcaneArmor.guardian!;
  const input={ability:'perfected-guardian',armorId,target:'Ogre',size:'Huge',distance:30,visible:true,targetTurnEnded:true,saveModifier:0,rolls:[1]};
  for(const bad of [{distance:31},{size:'Gargantuan'},{visible:false},{targetTurnEnded:false},{rolls:[1,20]}]) await action(id,{...input,...bad},400);
  const first=await action(id,input);c=first.record; const pullId=guardian().records[0].id;
  assert.equal(guardian().used,1);assert.equal(guardian().records[0].dc,18);assert.equal(guardian().records[0].limit,6);assert.ok(state(c).classState.reactionUsed);
  assert.equal((await command(id,first.body)).revision,c.revision);await command(id,{...first.body,requestId:randomUUID()},409);await action(id,input,400);
  const pull={ability:'guardian-pull',pullId,distance:25,remaining:5,destination:'Beside me',straightUnoccupied:true,appliedInScene:true};
  await action(id,{...pull,distance:26},400);await action(id,{...pull,distance:5},400);c=(await action(id,pull)).record;
  const weapon={ability:'weapon-roll',weaponId:'armorer:thunder-gauntlets',kind:'attack',options:{},context:{attackTarget:{target:'Ogre',creature:true}},armorWeapon:{handFree:true},manual:[30]};
  const strike={ability:'guardian-strike',pullId,kind:'attack',weapon};
  await action(id,{...strike,weapon:{...weapon,context:{attackTarget:{target:'Goblin',creature:true}}}},400);
  const hit=await action(id,strike);c=hit.record;assert.equal(guardian().records[0].attackId,hit.body.requestId);await action(id,strike,400);
  assert.deepEqual(state(c).history[0].weaponSequence, {id:pullId, source:'guardian', index:0});
  assert.equal((await command(id,hit.body)).revision,c.revision);
  const damage={...strike,kind:'damage',weapon:{...weapon,kind:'damage',hit:true,options:{critical:true,smite:{pool:'regular',level:1,undeadOrFiend:false}},manual:[12,20]}};
  await action(id,{...damage,weapon:{...damage.weapon,manual:[12]}},400);
  await action(id,{...damage.weapon,attackId:hit.body.requestId},400);
  c=(await action(id,damage)).record;assert.equal(guardian().used,1);assert.equal(guardian().records[0].status,'finished');assert.equal(state(c).history[0].total,32);assert.equal(JSON.parse(c.spell_slots_used_json)[0],1);
  assert.equal(state(c).history[0].weaponDamageOf,hit.body.requestId);
  assert.equal(state(c).classState.artificer.arcaneArmor.thunder[0].target,'Ogre');await action(id,damage,400);
  const forged=state(c);forged.classState.artificer.arcaneArmor.guardian!.used=0;forged.classState.artificer.arcaneArmor.guardian!.records=[];forged.classState.reactionUsed=false;
  c=await patch(id,{combat_state_json:JSON.stringify(forged)});assert.equal(guardian().used,1);assert.equal(guardian().records.length,1);assert.ok(state(c).classState.reactionUsed);
  c=await command(id,{type:'shortRest'});assert.equal(guardian().used,1);assert.equal(state(c).classState.reactionUsed,false);
  // Use all six PB-based reactions, including successful saves. A short rest resets reactions, not uses.
  for(let n=1;n<6;n++){c=(await action(id,{...input,rolls:[20]})).record;assert.equal(guardian().used,n+1);c=await command(id,{type:'shortRest'});}
  await action(id,input,400);c=await command(id,{type:'longRest'});assert.equal(guardian().used,0);
  c=(await action(id,input)).record;const pending=guardian().records[0].id;
  const exported=await req('/characters/import','POST',await(await req(`/characters/${id}/export`)).json());assert.equal(exported.status,201,await exported.clone().text());const copy=(await exported.json()).id;ids.push(copy);assert.deepEqual(state(await read(copy)).classState.artificer.arcaneArmor.guardian,guardian());
  await action(copy,{ability:'close-guardian',pullId:pending,declinedOrInterrupted:true});await command(copy,{type:'shortRest'});
  await action(copy,{ability:'roll-initiative',newCombat:true,surprised:true,rolls:[10]});await action(copy,input,400);
  await action(copy,{ability:'start-own-turn'});await action(copy,input,400);await action(copy,{ability:'next-turn'});
  const afterSurprise=(await action(copy,input)).record;assert.equal(state(afterSurprise).classState.artificer.arcaneArmor.guardian!.used,2);
  c=(await action(id,{ability:'wear-arcane-armor',armorId,wear:false,voluntarily:true})).record;assert.equal(guardian().records[0].status,'closed');await action(id,{...pull,pullId:pending},400);
  c=(await action(id,{ability:'wear-arcane-armor',armorId,wear:true,voluntarily:true})).record;assert.equal(guardian().used,1);
  c=await command(id,{type:'shortRest'}); c=(await action(id,input)).record; c=(await action(id,{ability:'close-guardian',pullId:guardian().records[0].id,declinedOrInterrupted:true})).record;assert.equal(guardian().used,2);
  // Level downgrade retains spent uses, but cannot start another reaction by borrowing total levels.
  c=await patch(id,{_classes:[{class_id:'artificer',subclass_id:'armorer',level:14},{class_id:'paladin',level:3}]});c=await command(id,{type:'shortRest'});await action(id,input,400);assert.equal(guardian().used,2);
  c=await patch(id,{_classes:[{class_id:'artificer',subclass_id:'armorer',level:15},{class_id:'paladin',level:2}]});assert.equal(guardian().used,2);
  c=(await action(id,input)).record;const dying=guardian().records[0].id;c=await command(id,{type:'takeDamage',amount:200});assert.equal(c.life_status,'dead');assert.equal(guardian().records[0].status,'closed');await action(id,{...pull,pullId:dying},400);assert.equal(guardian().used,3);
  console.log('PASS Guardian API: source/multiclass gate, trigger/save validation, reaction+PB exhaustion/rest, confirmed geometry, one same-target melee attack and smite damage, duplicate/stale/rollback, ordinary-route and forged-state protection, reload/import, doff/level loss and death');
} finally {for(const id of ids)await req(`/characters/${id}`,'DELETE');}
