import { trackedCreationBody } from './tracked-api-fixture.js';
import { HELM_AWARENESS } from '../shared/infusion-attunement.js';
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
  const response = await req('/characters', 'POST', {name:'Initiative API', race_id:'human', class_id:'artificer', level:12, max_hp:80, current_hp:80,
    ability_scores_json:'{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes:[{class_id:'artificer', level:10}, {class_id:'warlock', level:2}],
    _features:['artificer--infuse-item--lvl2','artificer--magic-item-adept--lvl10','artificer--flash-of-genius--lvl7','tcoe2020--artificer-infusion-helm-of-awareness'].map(feature_id=>({feature_id,name:feature_id})),
    _spells:[{spell_id:'hex',spellcasting_source:'warlock'}], _inventory:[{custom_name:'Helmet',quantity:2,is_equipped:1}]});
  assert.equal(response.status,201,await response.clone().text()); let c=await response.json(); const id=c.id; ids.push(id);
  c=await command(id,{type:'longRest'});
  const infuse={ability:'infuse-item',kind:HELM_AWARENESS,itemKey:c.inventory[0].instance_id,restId:state(c).classState.artificer.infusions.restId,helmetConfirmed:true,nonmagical:true,touched:true,attuneNow:true,otherAttunedItems:['Ring','Wand','Amulet']};
  await action(id,{...infuse,helmetConfirmed:false},400); await action(id,{...infuse,otherAttunedItems:['Ring','Wand','Amulet','Staff']},400);
  c=(await action(id,infuse)).record; const helm=state(c).classState.artificer.infusions.items[0]; assert.equal(c.inventory.length,2);
  const input={ability:'roll-initiative',newCombat:true,surprised:true,rolls:[2,19]};
  await action(id,{...input,rolls:[8]},400); await action(id,{...input,extraBonus:2},400);
  const rolled=await action(id,input); c=rolled.record;
  assert.equal(state(c).initiative!.encounters[0].result.total,21); assert.equal(state(c).initiative!.encounters[0].surprise,'prevented');
  assert.equal((await command(id,rolled.body)).revision,c.revision); await command(id,{...rolled.body,requestId:randomUUID()},409); await action(id,input,400);
  c=(await action(id,{ability:'flash-of-genius-after',stillResolving:true,source:{kind:'check',checkId:rolled.body.requestId,resultId:rolled.body.requestId}})).record;
  assert.equal(state(c).initiative!.encounters[0].result.total,25); assert.equal(state(c).initiative!.encounters[0].originalResult!.total,21); assert.equal(state(c).classState.artificer.geniusUsed,1);
  c=(await action(id,{ability:'close-ability-check',checkId:rolled.body.requestId,resolvedOrCancelled:true})).record;
  assert.equal(state(c).initiative!.encounters[0].result.total,25, 'pruning the generic check keeps the settled initiative');
  const equipment=c.inventory.find((i:{instance_id:string})=>i.instance_id===helm.itemKey);
  c=await command(id,{type:'updateInventory',itemId:equipment.id,isEquipped:false}); assert.equal(state(c).initiative!.encounters[0].surprise,'prevented');
  const close=()=>({ability:'close-initiative-encounter',encounterId:state(c).initiative!.active,combatEnded:true});
  await action(id,{...close(),encounterId:randomUUID()},400); c=(await action(id,close())).record;
  // Surprise must not masquerade as incapacitation or end an existing concentration spell.
  c=(await action(id,{ability:'start-own-turn'})).record;
  c=(await action(id,{ability:'cast-spell',spellId:'hex',castingClass:'warlock',pool:'pact',slotLevel:1,targetMark:{target:'Guard',eligibleCreature:true,hexAbility:'wis'}})).record;
  const cast=state(c).concentrationCastId, pact=c.pact_slots_used;
  c=(await action(id,{...input,rolls:[9]})).record;
  assert.equal(state(c).initiative!.encounters[0].surprise,'active'); assert.equal(state(c).concentrationCastId,cast); assert.equal(c.pact_slots_used,pact); assert.ok(state(c).classState.reactionUsed);
  c=await command(id,{type:'updateInventory',itemId:equipment.id,isEquipped:true}); assert.equal(state(c).initiative!.encounters[0].surprise,'active','equipping later cannot erase surprise');
  for(const ability of ['start-attack-action','cast-spell']) await action(id,ability==='cast-spell'?{ability,spellId:'hex',castingClass:'warlock',pool:'pact',slotLevel:1}:{ability},400);
  for (const ability of ['start-wizard-ritual','start-artificer-ritual']) {
    const rejected = await action(id,{ability,spellId:'detect-magic',bookAndComponents:true,componentsReady:true,focus:{itemKey:helm.itemKey,held:true}},400);
    assert.match(rejected.record.error,/Surprised/);
  }
  const forged=state(c); forged.initiative!.active=null; forged.classState.reactionUsed=false;
  c=await patch(id,{combat_state_json:JSON.stringify(forged)}); assert.equal(state(c).initiative!.encounters[0].surprise,'active'); assert.ok(state(c).classState.reactionUsed);
  c=(await action(id,{ability:'receive-damage',amount:4})).record; assert.equal(c.current_hp,76); assert.equal(state(c).concentrationCastId,cast);
  const check=state(c).classState.concentrationChecks[0];
  await action(id,{ability:'roll-concentration-save',checkId:check.id,rolls:[1],genius:true},400);
  c=(await action(id,{ability:'roll-concentration-save',checkId:check.id,rolls:[20]})).record; assert.equal(state(c).concentrationCastId,cast);
  const exported=await req('/characters/import','POST',await(await req(`/characters/${id}/export`)).json()); assert.equal(exported.status,201,await exported.clone().text()); const copy=(await exported.json()).id; ids.push(copy);
  assert.deepEqual(state(await read(copy)).initiative,state(c).initiative);
  c=(await action(id,{ability:'next-turn'})).record; assert.equal(state(c).initiative!.encounters[0].surprise,'active');
  c=(await action(id,{ability:'start-own-turn'})).record; assert.ok(state(c).classState.reactionUsed); await action(id,{ability:'start-attack-action'},400);
  c=(await action(id,{ability:'next-turn'})).record; assert.equal(state(c).initiative!.encounters[0].surprise,'ended'); assert.equal(state(c).classState.reactionUsed,false); assert.match(state(c).classState.events[0].summaryEn,/surprise restrictions lifted/);
  c=await command(id,{type:'shortRest'}); assert.equal(state(c).initiative!.active,null); assert.ok(state(c).initiative!.encounters[0].closedAt);
  c=(await action(id,{ability:'apply-self-effect',name:'Stun',kind:'other',conditions:['stunned']})).record;
  c=(await action(id,input)).record; assert.equal(state(c).initiative!.encounters[0].result.mode,'advantage'); assert.equal(state(c).initiative!.encounters[0].surprise,'active');
  c=await command(id,{type:'takeDamage',amount:200}); assert.equal(c.life_status,'dead'); c=(await action(id,close())).record; assert.equal(state(c).initiative!.active,null);
  // Creation prerequisites use actual artificer levels, not multiclass total level.
  const invalid=await req(`/characters/${id}`,'PUT',{_classes:[{class_id:'artificer',level:9},{class_id:'warlock',level:3}]}); assert.equal(invalid.status,400);
  // Feral Instinct can escape surprise only by entering Rage first on its own first turn.
  const barbarianResponse=await req('/characters','POST',{name:'Feral initiative',race_id:'human',class_id:'barbarian',level:7,max_hp:60,current_hp:60,_classes:[{class_id:'barbarian',level:7}],_features:['rage','feral-instinct'].map(feature_id=>({feature_id,name:feature_id}))});
  assert.equal(barbarianResponse.status,201,await barbarianResponse.clone().text()); const barbarian=(await barbarianResponse.json()).id; ids.push(barbarian);
  await action(barbarian,input); await action(barbarian,{ability:'rage'},400); await action(barbarian,{ability:'start-own-turn'}); await action(barbarian,{ability:'start-attack-action'},400);
  const raging=(await action(barbarian,{ability:'rage'})).record; assert.equal(state(raging).initiative!.encounters[0].surprise,'ended'); assert.ok(state(raging).classState.effects.rage);
  console.log('PASS Initiative API: helmet physical stack/capacity, dice validation and replay/stale rollback, frozen surprise across equipment/forgery/reload/import, concentration and reaction gates, first turn release/rest/death close, multiclass prerequisites, Feral Instinct first-turn Rage');
} finally {for(const id of ids) await req(`/characters/${id}`,'DELETE');}
