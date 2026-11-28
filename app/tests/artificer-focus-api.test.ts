import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body))});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const latest = (c: {combat_state_json: string}) => state(c).classState.spellCasts[0];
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
const features = ['artificer--spellcasting--lvl1', 'artificer--infuse-item--lvl2', 'tcoe2020--artificer-infusion-enhanced-weapon', 'font-of-magic', 'metamagic-1', 'metamagic-subtle-spell'].map(feature_id => ({feature_id, name: feature_id}));
async function create() {
  const response = await req('/characters', 'POST', {name: 'Artificer focus API', race_id: 'human', class_id: 'artificer', level: 8, max_hp: 50, current_hp: 50,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}', _classes: [{class_id: 'artificer', level: 5}, {class_id: 'sorcerer', level: 3}], _features: features,
    _rule_choices: [{choice_id: 'choice--core--metamagic--3', option_type: 'class_feature', option_id: 'metamagic-subtle-spell', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', level: 3}],
    _spells: ['fire-bolt', 'catapult', 'arcane-lock', 'identify', 'web'].map(spell_id => ({spell_id, is_prepared: 1, ...(spell_id === 'fire-bolt' ? {} : {spellcasting_source: 'artificer'})})),
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {equipment_id: 'smiths-tools', quantity: 1}, {equipment_id: 'dagger', quantity: 1},
      {custom_name: '25 gp gold dust bundle', quantity: 2}, {custom_name: '100 gp pearl and owl feather', quantity: 1}]});
  assert.equal(response.status, 201, await response.clone().text()); const c = await response.json(); ids.push(c.id); return c;
}
async function nextActionTurn(id:number){await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});}
try {
  let c = await create(); const id = c.id, tool = c.inventory[0].instance_id, smith = c.inventory[1].instance_id, dagger = c.inventory[2].instance_id, dust = c.inventory[3].instance_id, pearl = c.inventory[4].instance_id;
  const focus = {itemKey: tool, held: true};
  const cast = (spellId: string, extra = {}) => ({ability: 'cast-spell', spellId, castingClass: 'artificer', artificerFocus: focus, ...extra});
  await action(id, {ability: 'cast-spell', spellId: 'fire-bolt', castingClass: 'artificer'}, 400);
  await action(id, cast('fire-bolt', {artificerFocus: {itemKey: tool, held: false}}), 400);
  await action(id, cast('fire-bolt', {artificerFocus: {itemKey: smith, held: true}}), 400);
  await action(id, cast('fire-bolt', {artificerFocus: {itemKey: dagger, held: true}}), 400);
  c = await patch(id, {tool_prof_json: '["smiths-tools"]'});
  const first = await action(id, cast('fire-bolt', {artificerFocus: {itemKey: smith, held: true}, metamagic: 'subtle'})); c = first.record;
  assert.equal(latest(c).artificerFocus!.itemKey, smith); assert.equal(latest(c).effective.components, '["M"]'); assert.equal(latest(c).sorceryPoints, 1);
  assert.equal(latest(c).original.components, '["V", "S"]');
  const session = state(c).classState.spellRolls.find(s => s.cast.id === first.body.requestId)!;
  assert.equal(session.profile.attackBonus, 7); assert.equal(session.profile.parts[0].count, 2);
  assert.equal((await command(id, first.body)).revision, c.revision); await command(id, {...first.body, requestId: randomUUID()}, 409);
  const attack = (await action(id, {ability: 'spell-roll-attack', castId: session.cast.id, index: 0, target: 'Goblin', rolls: [12]})).record;
  const attackRecord = state(attack).classState.spellRolls.find(s => s.cast.id === session.cast.id)!.instances[0].attack!;
  assert.equal(attackRecord.total, 19);
  await action(id, {ability: 'spell-roll-outcome', castId: session.cast.id, index: 0, attackId: attackRecord.id, outcome: 'hit'});
  c = (await action(id, {ability: 'spell-roll-damage', castId: session.cast.id, index: 0, rolls: [[4, 5]]})).record;
  assert.equal(state(c).history[0].total, 9); assert.equal(state(c).history[0].target, 'Goblin');
  await nextActionTurn(id);
  const catapult = (await action(id, cast('catapult', {pool: 'regular', slotLevel: 1, targets: {targets: [{name: 'Bandit', metamagic: false}], eligibleTargets: true}}))).record;
  assert.equal(state(catapult).classState.spellSaves[0].profile.dc, 15); assert.equal(state(catapult).classState.spellSaves[0].profile.castingAbility, 'int');
  await nextActionTurn(id);
  await action(id, {ability: 'cast-spell', spellId: 'fire-bolt', castingClass: 'sorcerer'});
  await action(id, cast('fire-bolt', {castingClass: 'sorcerer'}), 400);
  // Consumed components are paid atomically with the spell slot and receipt, including errors after payment planning.
  await nextActionTurn(id);
  const materials = {requirementsConfirmed: true, items: [{itemKey: dust, quantity: 1}]};
  const locked = cast('arcane-lock', {pool: 'regular', slotLevel: 2, artificerFocus: {...focus, materials}});
  await action(id, cast('arcane-lock', {pool: 'regular', slotLevel: 2}), 400);
  await action(id, {...locked, artificerFocus: {...focus, materials: {requirementsConfirmed: true, items: [{itemKey: dust, quantity: 3}]}}}, 400);
  await action(id, {...locked, artificerFocus: {...focus, materials: {...materials, items: [...materials.items, ...materials.items]}}}, 400);
  await action(id, {...locked, targets: {targets: [{name: 'Not a saving-throw spell', metamagic: false}], eligibleTargets: true}}, 400);
  c = await read(id);
  const secondLevelSlots = (JSON.parse(c.spell_slots_total_json || 'null') ?? c.derived.snapshot.spellSlots)[1];
  for (let i = 0; i < secondLevelSlots; i++) await command(id, {type: 'spendSpellSlot', pool: 'regular', level: 2});
  await action(id, locked, 400);
  await command(id, {type: 'longRest'});
  const consumed = await action(id, locked); c = consumed.record;
  assert.equal(c.inventory.find((i: {instance_id: string}) => i.instance_id === dust).quantity, 1);
  assert.equal(latest(c).artificerFocus!.materials!.consumed, true); assert.match(latest(c).artificerFocus!.materials!.requirementZh, /25 gp/);
  assert.equal((await command(id, consumed.body)).revision, c.revision);
  await nextActionTurn(id);
  c = (await action(id, locked)).record; assert.ok(!c.inventory.some((i: {instance_id: string}) => i.instance_id === dust));
  await action(id, locked, 400);
  c = (await action(id, cast('identify', {pool: 'regular', slotLevel: 1, artificerFocus: {...focus, materials: {requirementsConfirmed: true, items: [{itemKey: pearl, quantity: 1}]}}}))).record;
  assert.equal(c.inventory.find((i: {instance_id: string}) => i.instance_id === pearl).quantity, 1); assert.equal(latest(c).artificerFocus!.materials!.consumed, false);
  const receipts = state(c).classState.spellCasts;
  for (const type of ['shortRest', 'longRest']) {c = await command(id, {type}); assert.deepEqual(state(c).classState.spellCasts, receipts); assert.ok(!c.inventory.some((i: {instance_id: string}) => i.instance_id === dust));}
  const infuse = (await action(id, {ability: 'infuse-item', kind: 'enhanced-weapon', restId: state(c).classState.artificer.infusions.restId, itemKey: dagger, nonmagical: true, touched: true})).record;
  const infusionId = state(infuse).classState.artificer.infusions.items[0].id;
  const infusedCast = (await action(id, cast('web', {pool: 'regular', slotLevel: 2, artificerFocus: {itemKey: dagger, held: true}}))).record;
  assert.equal(latest(infusedCast).artificerFocus!.infusionId, infusionId); assert.equal(state(infusedCast).concentration, 'web');
  c = await patch(id, {_features: features.filter(f => f.feature_id !== 'tcoe2020--artificer-infusion-enhanced-weapon')});
  await action(id, cast('fire-bolt', {artificerFocus: {itemKey: dagger, held: true}}), 400);
  assert.equal(latest(await read(id)).artificerFocus!.infusionId, infusionId);
  c = await patch(id, {tool_prof_json: '[]'}); await action(id, cast('fire-bolt', {artificerFocus: {itemKey: smith, held: true}}), 400);
  c = await patch(id, {level: 4, _classes: [{class_id: 'artificer', level: 1}, {class_id: 'sorcerer', level: 3}]});
  await nextActionTurn(id);
  c = (await action(id, cast('fire-bolt'))).record;
  assert.equal(state(c).classState.spellRolls.find(s => s.cast.id === latest(c).id)!.profile.attackBonus, 6);
  assert.equal(state(c).classState.spellRolls.find(s => s.cast.id === session.cast.id)!.profile.attackBonus, 7);
  c = await patch(id, {class_id: 'sorcerer', level: 4, _classes: [{class_id: 'sorcerer', level: 4}]});
  await action(id, cast('fire-bolt'), 400);
  await action(id, {ability: 'cast-spell', spellId: 'catapult', pool: 'regular', slotLevel: 1}, 400);
  await nextActionTurn(id);
  await action(id, {ability: 'cast-spell', spellId: 'fire-bolt', castingClass: 'sorcerer'});
  c = await patch(id, {class_id: 'artificer', level: 4, _classes: [{class_id: 'artificer', level: 1}, {class_id: 'sorcerer', level: 3}]});
  const toolItem = c.inventory.find((i: {instance_id: string}) => i.instance_id === tool);
  await command(id, {type: 'removeInventory', itemId: toolItem.id}); await action(id, cast('fire-bolt'), 400);
  for (const response of [await req(`/characters/${id}/copy`, 'POST'), await req('/characters/import', 'POST', await (await req(`/characters/${id}/export`)).json())]) {
    assert.equal(response.status, 201, await response.clone().text()); const copy = await response.json(); ids.push(copy.id);
    assert.deepEqual(state(await read(copy.id)).classState.spellCasts, state(await read(id)).classState.spellCasts);
  }
  console.log('PASS artificer focus API: explicit source and held proficient tools, infusion identity, Subtle retains M, INT attack/DC and target damage, atomic material/slot payment, rollback/replay/exhaustion, retained valuables, rest, loss of proficiency/infusion/inventory and portable receipts');
} finally {for (const id of ids) await req(`/characters/${id}`, 'DELETE');}
