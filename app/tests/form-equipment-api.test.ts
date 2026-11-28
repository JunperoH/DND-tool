import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F } from '../shared/wild-shape-forms.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { druidEquipmentMode } from '../shared/druid-equipment.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import type { CharacterRecord } from '../shared/character-document.js';
const base = process.env.API_BASE;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (r: { combat_state_json: string }) => readCombatState(r.combat_state_json);
const moon = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.beastSpells, F.archdruid];
const transform = (formId = 'wolf', timing: 'action' | 'bonus' = 'bonus'): ClassCombatSelection => ({ ability: 'wild-shape', formId, timing, seen: true, mergeEquipment: true });
async function create(level = 20, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Druid runtime acceptance', race_id: 'human', class_id: 'druid', level,
    max_hp: 30, current_hp: 21, ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}', skill_prof_json: '["athletics"]',
    _classes: [{ class_id: 'druid', level }], _features: moon.map(feature_id => ({ feature_id, name: feature_id })),
    _spells: ['primal-savagery', 'thorn-whip', 'produce-flame', 'fire-bolt', 'shatter', 'earthquake'].map(spell_id => ({ spell_id, spellcasting_source: 'druid', is_prepared: 1 })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1, is_equipped: 1 }, { equipment_id: 'quarterstaff', quantity: 1, is_equipped: 0 }, { equipment_id: 'shield', quantity: 1, is_equipped: 1 }, { equipment_id: 'leather-armor', quantity: 1, is_equipped: 1 }], ...extra });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: before.revision };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  const responseBody = await response.text();
  assert.equal(response.status, status, `${selection.ability}: ${responseBody}`);
  if (status !== 200) for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'life_status', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used', 'hit_dice_used', 'inventory']) assert.deepEqual((await read(id))[field], before[field], `rollback ${field}`);
  return { record: JSON.parse(responseBody), command };
}
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id), response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) assert.equal((await read(id)).revision, before.revision);
  return response.json();
}
async function update(id: number, body: unknown, status = 200) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, status, await response.clone().text()); return read(id);
}
async function turn(id: number) { await action(id, { ability: 'next-turn' }); await action(id, { ability: 'start-own-turn' }); }
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); assert.equal(response.status, 201, await response.clone().text());
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}


const keyAt = (record: CharacterRecord, index: number) => inventoryItemKey(record.inventory[index]);
try {
  const id = await create(); const before: CharacterRecord = await read(id);
  const [first, second, shield, leather] = [0,1,2,3].map(index => keyAt(before,index));
  assert.notEqual(first,second);
  const selection: ClassCombatSelection = { ability: 'wild-shape', formId: 'wolf', timing: 'bonus', seen: true, equipmentChoices: [
    { itemKey: first, mode: 'retained', fitConfirmed: true }, { itemKey: second, mode: 'dropped' }, { itemKey: shield, mode: 'retained', fitConfirmed: true },
  ] };
  await action(id, { ...selection, equipmentChoices: [{ itemKey:first,mode:'retained' }] }, 400);
  await action(id, { ...selection, equipmentChoices: [{ itemKey:first,mode:'merged' },{ itemKey:first,mode:'dropped' }] }, 400);
  await action(id, { ...selection, equipmentChoices: [{ itemKey:'missing',mode:'merged' }] }, 400);
  const transformed=await action(id,selection);
  assert.equal((await req(`/characters/${id}/actions`,'POST',transformed.command)).status,200);
  assert.equal((await read(id)).revision,transformed.record.revision);
  assert.equal(projectDruidCharacter(await read(id)).inventory[1].quantity,0);
  await runtime(id,{type:'updateInventory',itemId:before.inventory[1].id,isEquipped:true},400);
  await runtime(id,{type:'updateInventory',itemId:before.inventory[3].id,isEquipped:true},400);
  await action(id,{ability:'weapon-roll',weaponId:'quarterstaff',kind:'attack',options:{},manual:[17],context:{formTarget:{target:'Guard'}}});
  const hit=state(await read(id)).classState.druid.weaponHits[0];
  await action(id,{ability:'weapon-roll',weaponId:'quarterstaff',kind:'damage',options:{},hit:true,manual:[6],context:{formAttackId:hit.id}});
  assert.equal(state(await read(id)).history[0].total,6);
  const dropped=await action(id,{ability:'drop-form-equipment',itemKey:first,shapeId:state(await read(id)).classState.druid.shape!.id,interactionConfirmed:true});
  assert.equal(dropped.record.inventory[0].is_equipped,0);
  assert.equal((await req(`/characters/${id}/actions`,'POST',dropped.command)).status,200);
  await action(id,dropped.command.selection,400);
  await action(id,{ability:'weapon-roll',weaponId:'quarterstaff',kind:'attack',options:{},context:{formTarget:{target:'Guard'}}},400);

  for (const child of await portable(id)) {
    const copy:CharacterRecord=await read(child);
    assert.notEqual(copy.inventory[0].id,before.inventory[0].id); assert.equal(keyAt(copy,0),first); assert.equal(keyAt(copy,1),second);
    assert.deepEqual(state(copy).classState.druid.droppedEquipment,[second,first]);
    await update(child,{_inventory:copy.inventory.map((item,index)=>({...item,custom_name:index===0?'Named staff':item.custom_name}))});
    assert.equal(druidEquipmentMode(await read(child),first),'dropped');
    await runtime(child,{type:'shortRest'}); assert.equal(druidEquipmentMode(await read(child),first),'dropped');
    await turn(child); await action(child,{ability:'end-wild-shape'});
    await runtime(child,{type:'longRest'}); assert.equal(druidEquipmentMode(await read(child),first),'dropped');
    const restored=await action(child,{ability:'recover-form-equipment',itemKey:first,shapeId:null,interactionConfirmed:true});
    assert.equal(restored.record.inventory[0].is_equipped,0); assert.equal(druidEquipmentMode(restored.record,second),'dropped');
    assert.equal(projectDruidCharacter(restored.record).inventory[0].quantity,1);
    assert.equal(projectDruidCharacter(restored.record).inventory[1].quantity,0);
    assert.equal((await req(`/characters/${child}/actions`,'POST',restored.command)).status,200);
    await action(child,restored.command.selection,400);
    await runtime(child,{type:'updateInventory',itemId:restored.record.inventory[0].id,isEquipped:true});
    assert.equal((await read(child)).inventory[0].is_equipped,1);
    await runtime(child,{type:'removeInventory',itemId:restored.record.inventory[1].id});
    assert.ok(!state(await read(child)).classState.druid.droppedEquipment.includes(second));
  }
  const added=await runtime(id,{type:'addInventory',equipmentId:'dagger',quantity:1});
  const dagger=added.inventory.at(-1), daggerKey=inventoryItemKey(dagger), shapeId=state(added).classState.druid.shape!.id;
  assert.equal(druidEquipmentMode(added,daggerKey),'unconfirmed');
  await runtime(id,{type:'updateInventory',itemId:dagger.id,isEquipped:true},400);
  await action(id,{ability:'recover-form-equipment',itemKey:daggerKey,shapeId,interactionConfirmed:true},400);
  await action(id,{ability:'recover-form-equipment',itemKey:daggerKey,shapeId:crypto.randomUUID(),interactionConfirmed:true,fitConfirmed:true},400);
  await action(id,{ability:'recover-form-equipment',itemKey:daggerKey,shapeId,interactionConfirmed:true,fitConfirmed:true});
  assert.equal(druidEquipmentMode(await read(id),daggerKey),'retained');
  await action(id,{ability:'recover-form-equipment',itemKey:leather,shapeId,interactionConfirmed:true,fitConfirmed:true},400);
  await update(id,{current_hp:0,life_status:'dead',_features:[]});
  assert.equal(druidEquipmentMode(await read(id),first),'dropped');
  await action(id,{ability:'recover-form-equipment',itemKey:first,shapeId:state(await read(id)).classState.druid.shape?.id??null,interactionConfirmed:true,fitConfirmed:true},400);

  const legacy=await create(); await action(legacy,transform());
  assert.ok(state(await read(legacy)).classState.druid.shape!.equipmentChoices?.every(choice=>choice.mode==='merged'));
  console.log('Form equipment API passed: atomic choices/unequipping, duplicate and stale guards, same-name portable stacks, edit/rest/reversion persistence, explicit retrieval, new-item gating and source/death isolation');
} finally { for(const id of ids.reverse()) await req(`/characters/${id}`,'DELETE'); }
