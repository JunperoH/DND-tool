import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { readCombatState } from '../shared/combat.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { HELM_AWARENESS, WINDING_BOOTS } from '../shared/infusion-attunement.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-infusions-'));
const worker = spawn(process.execPath, ['--import', './tests/node-user-shim.mjs', '--import', 'tsx', './server/desktop.ts'], {
  env: {...process.env, CHARACTERS_DB_PATH: join(directory, 'characters.db'), TSX_TSCONFIG_PATH: 'server/tsconfig.json'},
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
});
const closed = once(worker, 'close');
const lines = createInterface({input: worker.stdout})[Symbol.asyncIterator]();
let serial = 0;

async function call(method: string, path: string, body?: unknown, status = 200) {
  const id = ++serial;
  worker.stdin.write(JSON.stringify({id, method, path: '/api' + path, body: trackedCreationBody(path, method, body)}) + '\n');
  const line = await lines.next();
  assert.equal(line.done, false);
  const response = JSON.parse(line.value!);
  assert.equal(response.id, id);
  assert.equal(response.status, status, path + ' ' + JSON.stringify(response.body));
  return response.body;
}

const read = (id: number) => call('GET', `/characters/${id}`);
const view = (id: number) => call('GET', `/desktop/combat/${id}`);
const state = (row: {combat_state_json: string}) => readCombatState(row.combat_state_json);
const infusions = (row: {combat_state_json: string}) => state(row).classState.artificer.infusions;
const rest = (id: number, type: 'shortRest' | 'longRest') => call('POST', `/characters/${id}/actions`, {type});
async function act(id: number, selection: object, status = 200) {
  const before = await read(id);
  const result = await call('POST', `/characters/${id}/actions`, {
    type:'resolveClassAction', selection, expectedRevision:before.revision, requestId:randomUUID(),
  },status);
  if (status !== 200) {
    const after = await read(id);
    assert.equal(after.revision, before.revision);
    assert.equal(after.combat_state_json, before.combat_state_json);
  }
  return result;
}

function character(level: number, learned: string[], inventory: object[], warlock = false) {
  return {
    name:'注法验收', race_id:'human', class_id:'artificer', level:level + Number(warlock), max_hp:80, current_hp:80,
    ability_scores_json:'{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes:[{class_id:'artificer',level}, ...(warlock ? [{class_id:'warlock',level:1}] : [])],
    _inventory:inventory,
    _features:[INFUSE_ITEM, ...(level >= 10 ? ['artificer--magic-item-adept--lvl10'] : []),
      ...learned.map(infusionFeatureId)].map(feature_id => ({feature_id, name:feature_id})),
    _spells:warlock ? [{spell_id:'hex',spellcasting_source:'warlock'}] : [],
  };
}

try {
  assert.equal(JSON.parse((await lines.next()).value!).ready, true);
  const equipment = await call('POST','/characters',character(10,[WINDING_BOOTS, HELM_AWARENESS],[
    {custom_name:'验收靴',quantity:2,is_equipped:1}, {custom_name:'验收盔',quantity:1,is_equipped:1},
  ]),201);
  const id = equipment.id;
  const closedRest = await view(id);
  assert.equal(closedRest.classActions.infusions.canInfuse, false);
  const bootKey = equipment.inventory[0].instance_id;
  const helmKey = equipment.inventory[1].instance_id;
  const rested = await rest(id,'longRest');
  const choose = await view(id);
  const plan = choose.classActions.infusions;
  assert.equal(plan.canInfuse, true);
  assert.equal(plan.capacity, 4);
  assert.equal(plan.attunementCapacity, 4);
  assert.equal(plan.known.find((row: {id: string}) => row.id === WINDING_BOOTS).items.find((row: {key: string}) => row.key === bootKey).quantity, 2);
  const infuse = {ability:'infuse-item', kind:WINDING_BOOTS, itemKey:bootKey, restId:infusions(rested).restId, nonmagical:true, touched:true, attuneNow:false};
  await act(id,infuse,400);
  const infused = await act(id,{...infuse, bootsConfirmed:true});
  const boot = infusions(infused).items[0];
  assert.notEqual(boot.itemKey, bootKey);
  const unattuned = await view(id);
  assert.equal(unattuned.classActions.windingPath.worn.length, 0);
  assert.equal(unattuned.classActions.infusions.bindings[0].restId, undefined);
  await rest(id,'shortRest');
  const shortRest = await view(id);
  const restId = shortRest.classActions.infusions.bindings[0].restId;
  assert.ok(restId);
  const attune = {ability:'attune-infusion', infusionId:boot.id, restId, focusedOnItem:true, otherAttunedItems:['同名戒指','同名戒指']};
  await act(id,{...attune, otherAttunedItems:['甲','乙','丙','丁']},400);
  await act(id,attune);
  const attuned = await view(id);
  assert.equal(attuned.classActions.windingPath.worn[0].id, boot.id);
  assert.equal(attuned.classActions.infusions.trackedAttunements, 1);
  assert.deepEqual(attuned.classActions.infusions.state.attunement.otherItems, attune.otherAttunedItems);
  const release = {ability:'end-infusion-attunement', infusionId:boot.id, reason:'released', confirmed:true};
  await act(id,release,400);
  await rest(id,'shortRest');
  const releaseReady = await view(id);
  const nextRest = releaseReady.classActions.infusions.bindings[0].restId;
  assert.ok(nextRest);
  assert.notEqual(nextRest, restId);
  await act(id,{...release, restId},400);
  await act(id,{...release, restId:nextRest});
  const released = await view(id);
  assert.equal(released.classActions.infusions.bindings[0].attuned, false);
  assert.equal(released.classActions.infusions.state.attunement.events[0].reason, 'released');

  const afterRest = await rest(id,'longRest');
  const helmInput = {...infuse, kind:HELM_AWARENESS, itemKey:helmKey, restId:infusions(afterRest).restId, attuneNow:true, otherAttunedItems:attune.otherAttunedItems};
  await act(id,helmInput,400);
  const helmet = await act(id,{...helmInput, helmetConfirmed:true});
  const helm = await view(id);
  const helmId = helm.initiative.helm.id;
  assert.match(helm.initiative.modes.find((mode: {id: string}) => mode.id === 'normal').normally,/advantage/);
  const helmRow = helmet.inventory.find((row: {instance_id: string}) => row.instance_id === helmKey);
  await call('POST',`/characters/${id}/actions`,{type:'updateInventory',itemId:helmRow.id,isEquipped:false});
  assert.ok(!(await view(id)).initiative.helm);
  await act(id,{...release, infusionId:helmId, reason:'other-creature'});
  assert.equal((await view(id)).classActions.infusions.state.attunement.events[0].reason, 'other-creature');

  const mindActor = await call('POST','/characters',character(2,['mind-sharpener'],[
    {equipment_id:'robes',quantity:1,is_equipped:1},
  ],true),201);
  const mindId = mindActor.id;
  const dawnStart = await rest(mindId,'longRest');
  const mindBound = await act(mindId,{...infuse, kind:'mind-sharpener', itemKey:mindActor.inventory[0].instance_id, restId:infusions(dawnStart).restId});
  const infusionId = infusions(mindBound).items[0].id;
  const hex = await act(mindId,{ability:'cast-spell', spellId:'hex', castingClass:'warlock', pool:'pact', slotLevel:1,
    targetMark:{target:'守卫',eligibleCreature:true,hexAbility:'wis'}});
  const equip = (isEquipped: boolean) => call('POST',`/characters/${mindId}/actions`,{type:'updateInventory',itemId:mindBound.inventory[0].id,isEquipped});
  const hit = async () => {
    const damaged = await act(mindId,{ability:'receive-damage', amount:24});
    const check = state(damaged).classState.concentrationChecks.at(-1)!;
    const rolled = await act(mindId,{ability:'roll-concentration-save', checkId:check.id, rolls:[1]});
    return state(rolled).classState.concentrationChecks.at(-1)!;
  };
  const infusionUseAction = (check: Awaited<ReturnType<typeof hit>>) =>
    ({ability:'mind-sharpener', checkId:check.id, resultId:check.result!.id, infusionId, stillResolving:true});
  const failure = await hit();
  const ready = await view(mindId);
  assert.equal(ready.mindSharpener.items[0].issue, '');
  assert.equal(ready.mindSharpener.check.resultId, failure.result!.id);
  await equip(false);
  const unworn = await view(mindId);
  assert.equal(unworn.mindSharpener.items[0].issue, 'equipment');
  await act(mindId,infusionUseAction(failure),400);
  await equip(true);
  const held = await act(mindId,infusionUseAction(failure));
  const saved = await view(mindId);
  assert.equal(saved.mindSharpener.receipt.chargesRemaining, 3);
  assert.equal(saved.concentrationCheck.status,'passed');
  assert.equal(saved.concentrationCheck.result.total, failure.result!.total);
  assert.deepEqual(saved.concentrationCheck.result.dice,[1]);
  assert.equal(state(held).classState.reactionUsed,true);
  assert.equal(state(held).concentrationCastId,state(hex).concentrationCastId);
  assert.equal(held.pact_slots_used,1);

  const dawnInput = {ability:'infusion-dawn', expectedDawn:saved.mindSharpener.dawn, nextDawn:true};
  await act(mindId,{...dawnInput, rolls:[{infusionId,roll:2}]});
  const dawn = await view(mindId);
  assert.equal(dawn.mindSharpener.items[0].charges,4);
  assert.deepEqual(dawn.mindSharpener.lastDawn.rows[0].dice,[2]);
  await act(mindId,dawnInput,400);
  await act(mindId,{...dawnInput, expectedDawn:dawn.mindSharpener.dawn});
  const fullDawn = await view(mindId);
  assert.deepEqual(fullDawn.mindSharpener.lastDawn.rows,[]);
  assert.notEqual(fullDawn.mindSharpener.lastDawn.id,dawn.mindSharpener.lastDawn.id);

  await act(mindId,{ability:'next-turn'});
  await act(mindId,{ability:'start-own-turn'});
  await equip(false);
  const lateFailure = await hit();
  await equip(true);
  const late = await view(mindId);
  assert.equal(late.mindSharpener.items[0].issue,'timing');
  await act(mindId,infusionUseAction(lateFailure),400);
  if (process.env.DND_FLUTTER_INFUSIONS_FIXTURE) {
    writeFileSync(process.env.DND_FLUTTER_INFUSIONS_FIXTURE,JSON.stringify({
      choose, closedRest, unattuned, shortRest, attuned, releaseReady, released, helm, ready, unworn, saved, dawn, fullDawn, late,
    }));
  }
  console.log('PASS desktop infusions: dedicated equipment plans, rest-bound attunement, initiative, concentration, reaction and per-item dawn');
} finally {
  worker.stdin.end();
  await closed;
  rmSync(directory,{recursive:true,force:true});
}
