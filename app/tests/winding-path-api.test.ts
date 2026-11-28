import { trackedCreationBody } from './tracked-api-fixture.js';
import { WINDING_BOOTS } from '../shared/infusion-attunement.js';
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
  const response = await req('/characters', 'POST', {name: 'Winding Path API', race_id: 'human', class_id: 'artificer', level: 7, max_hp: 40, current_hp: 40,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: 'artificer', level: 6}, {class_id: 'fighter', level: 1}],
    _features: ['artificer--infuse-item--lvl2', 'tcoe2020--artificer-infusion-boots-of-the-winding-path', 'second-wind'].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{custom_name: 'Leather boots', quantity: 2, is_equipped: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); let c = await response.json(); const id = c.id; ids.push(id);
  const original = c.inventory[0].instance_id;
  const infusions = () => state(c).classState.artificer.infusions;
  c = await command(id, {type: 'longRest'});
  const infusion = {ability: 'infuse-item', kind: WINDING_BOOTS, itemKey: original, restId: infusions().restId, bootsConfirmed: true, nonmagical: true, touched: true, attuneNow: true, otherAttunedItems: ['Ring', 'Wand', 'Amulet']};
  await action(id, infusion, 400); await action(id, {...infusion, bootsConfirmed: false}, 400);
  c = (await action(id, {...infusion, attuneNow: false})).record;
  const boots = infusions().items[0].id, physical = infusions().items[0].itemKey;
  assert.notEqual(physical, original); assert.equal(c.inventory.length, 2); assert.equal(infusions().attunement.bonds.length, 0);
  await action(id, {ability: 'record-boots-position', label: 'Door', occupiedNow: true}, 400);
  const attune = () => ({ability: 'attune-infusion', infusionId: boots, restId: infusions().attunement.rest?.id ?? randomUUID(), focusedOnItem: true, otherAttunedItems: ['Ring', 'Amulet']});
  await action(id, attune(), 400); c = await command(id, {type: 'longRest'}); await action(id, attune(), 400);
  c = await command(id, {type: 'shortRest'}); await action(id, {...attune(), otherAttunedItems: ['Ring', 'Wand', 'Amulet']}, 400);
  const bonded = await action(id, attune()); c = bonded.record;
  assert.equal(infusions().attunement.bonds[0].infusionId, boots); assert.equal(infusions().attunement.rest, null);
  assert.equal((await command(id, bonded.body)).revision, c.revision); await command(id, {...bonded.body, requestId: randomUUID()}, 409);
  const record = async (label: string) => {c = (await action(id, {ability: 'record-boots-position', label, occupiedNow: true})).record; return infusions().windingPath.visited.find(p => p.label === label)!.id;};
  const door = await record('Door'), pillar = await record('Pillar');
  const teleport = {ability: 'winding-path', infusionId: boots, positionId: door, distance: 15, visible: true, unoccupied: true};
  for (const invalid of [{distance: 16}, {distance: 0}, {visible: false}, {unoccupied: false}, {positionId: pillar}, {positionId: randomUUID()}]) await action(id, {...teleport, ...invalid}, 400);
  const planarCopy=await (await req(`/characters/${id}/copy`,'POST')).json();const planarId=planarCopy.id;ids.push(planarId);
  await patch(planarId,{level:9,_classes:[{class_id:'artificer',level:6},{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:[...c.features.map((f:{feature_id:string,name:string})=>({feature_id:f.feature_id,name:f.name})),{feature_id:'wild-magic--wild-magic-surge--lvl1',name:'Surge'}],_spells:[{spell_id:'thunderwave',spellcasting_source:'sorcerer'}]});
  await action(planarId,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});const surgeCast=state(await read(planarId)).classState.sorcerer.surge!.window!.castId;await action(planarId,{ability:'wild-magic-surge',castId:surgeCast,reason:'check',dmRequires:true,roll:1});const source=state(await read(planarId)).classState.sorcerer.surge!.records[0].id;await action(planarId,{ability:'wild-surge-roll',id:source,rolls:[31]});await action(planarId,{ability:'wild-surge-effect',id:source,astral:{plane:'Material',location:'Pillar',transportedInScene:true}});
  await action(planarId,teleport,400);await action(planarId,{ability:'record-boots-position',label:'Astral door',occupiedNow:true});const planarDoor=state(await read(planarId)).classState.artificer.infusions.windingPath.visited.find(p=>p.label==='Astral door')!.id;await action(planarId,{ability:'record-boots-position',label:'Astral pillar',occupiedNow:true});await action(planarId,teleport,400);
  const planarMoved=await action(planarId,{...teleport,positionId:planarDoor});const planarState=state(planarMoved.record);assert.equal(planarState.classState.sorcerer.surge!.planarPosition!.location,'Astral door');assert.equal(planarState.classState.artificer.infusions.windingPath.moves[0].plane,'Astral');assert.equal((await command(planarId,planarMoved.body)).revision,planarMoved.record.revision);
  const moved = await action(id, teleport); c = moved.record;
  assert.equal(infusions().windingPath.moves[0].from, 'Pillar'); assert.equal(infusions().windingPath.current, 'Door');
  assert.match(state(c).classState.events[0].summaryEn, /Bonus-action teleport 15 ft/);
  assert.equal((await command(id, moved.body)).revision, c.revision); await command(id, {...moved.body, requestId: randomUUID()}, 409);
  await action(id, {...teleport, positionId: pillar}, 400); await action(id, {ability: 'second-wind'}, 400);
  const forged = state(c); forged.classState.artificer.infusions.attunement.bonds = []; forged.classState.artificer.infusions.windingPath.moves = []; forged.classState.attacks.bonusUsed = false; forged.classState.usedThisTurn = [];
  c = await patch(id, {combat_state_json: JSON.stringify(forged)}); assert.equal(infusions().windingPath.moves.length, 1); assert.equal(infusions().attunement.bonds.length, 1); assert.ok(state(c).classState.attacks.bonusUsed);
  await action(id, {...teleport, positionId: pillar}, 400);
  const exported = await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json()); assert.equal(exported.status, 201, await exported.clone().text()); const copy = (await exported.json()).id; ids.push(copy);
  assert.deepEqual(state(await read(copy)).classState.artificer.infusions.attunement, infusions().attunement);
  c = (await action(id, {ability: 'next-turn'})).record; await action(id, teleport, 400); c = (await action(id, {ability: 'start-own-turn'})).record; await action(id, teleport, 400);
  const nextDoor = await record('Door'); await record('Pillar'); c = (await action(id, {ability: 'second-wind'})).record; await action(id, {...teleport, positionId: nextDoor}, 400);
  c = await command(id, {type: 'shortRest'}); assert.equal(infusions().windingPath.visited.length, 0); assert.equal(infusions().attunement.bonds.length, 1);
  const equipment = c.inventory.find((i: {instance_id: string}) => i.instance_id === physical);
  c = await command(id, {type: 'updateInventory', itemId: equipment.id, isEquipped: false}); await action(id, {ability: 'record-boots-position', label: 'Door', occupiedNow: true}, 400); assert.equal(infusions().attunement.bonds.length, 1);
  c = await command(id, {type: 'updateInventory', itemId: equipment.id, isEquipped: true});
  // A different class level cannot unlock creating this infusion, even if total level is high.
  const beforeLower = strip(await read(id));
  const invalidLevel = await req(`/characters/${id}`, 'PUT', {_classes: [{class_id: 'artificer', level: 5}, {class_id: 'fighter', level: 2}]});
  assert.equal(invalidLevel.status, 400); assert.deepEqual(strip(await read(id)), beforeLower, 'cannot retain knowledge whose prerequisite is no longer met');
  c = await command(id, {type: 'takeDamage', amount: 100}); assert.equal(c.life_status, 'dead'); assert.equal(infusions().attunement.bonds.length, 0); assert.equal(infusions().attunement.otherItems.length, 0);
  c = await command(id, {type: 'revive', hitPoints: 1}); assert.equal(infusions().attunement.bonds.length, 0);
  c = await command(id, {type: 'shortRest'}); c = (await action(id, {...attune(), otherAttunedItems: []})).record;
  await action(id, {ability: 'end-infusion-attunement', infusionId: boots, reason: 'released', confirmed: true}, 400);
  c = await command(id, {type: 'shortRest'}); c = (await action(id, {ability: 'end-infusion-attunement', infusionId: boots, reason: 'released', confirmed: true, restId: infusions().attunement.rest!.id})).record;
  assert.equal(infusions().attunement.events[0].reason, 'released'); assert.equal(infusions().items.length, 1);
  c = await command(id, {type: 'shortRest'}); c = (await action(id, {...attune(), otherAttunedItems: []})).record;
  c = (await action(id, {ability: 'end-infusion-attunement', infusionId: boots, reason: 'distance', confirmed: true})).record; assert.equal(infusions().attunement.bonds.length, 0);
  c = await patch(id, {_classes: [{class_id: 'artificer', level: 5}, {class_id: 'fighter', level: 2}], _features: ['artificer--infuse-item--lvl2', 'second-wind'].map(feature_id => ({feature_id, name: feature_id}))});
  assert.equal(infusions().items.length, 0); assert.equal(infusions().attunement.bonds.length, 0);
  console.log('PASS Winding Path API: custom physical boots/stack, attunement timing/capacity/end/death, multiclass creation gate, real positions/range/turn/bonus conflicts, exact rollback/replay, forged-state protection, rest/reload/import and wear');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
