import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { SORCERER_FEATURES as F } from '../shared/sorcerer-combat.js';
import { castMetamagicProfiles as M } from '../shared/spell-metamagic.js';
import type { CastMetamagic } from '../shared/spell-cast-state.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
const options: CastMetamagic[] = ['twinned'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...options.map((option) => M[option].feature)];
const picks = options.map((option, i) => { const level = i < 2 ? 3 : i === 2 ? 10 : 17; return { choice_id: `choice--core--metamagic--${level}`, option_type: 'class_feature', option_id: M[option].feature, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`, class_id: 'sorcerer', level }; });
const session = (record: { combat_state_json: string }) => combat(record).classState.spellRolls.at(-1)!;
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): Extract<ClassCombatSelection, { ability: 'cast-spell' }> => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'temp_hp', 'feature_resources_json', 'spell_slots_used_json']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}
async function runtime(id: number, body: unknown) {
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, 200, await response.clone().text()); return response.json();
}
async function update(id: number, body: unknown) {
  const before = await read(id), response = await req(`/characters/${id}`, 'PUT', body, before.revision);
  assert.equal(response.status, 200, await response.clone().text()); return read(id);
}
async function create(level = 20, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Sorcerer API acceptance', race_id: 'human', class_id: 'sorcerer', level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
    _classes: [{ class_id: 'sorcerer', level }], _rule_choices: picks, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'contact-other-plane', 'tenser-transformation', 'fireball', 'hold-person', 'web', 'hypnotic-pattern', 'thunderwave', 'healing-word', 'fire-bolt', 'mage-hand', 'mage-armor', 'haste', 'invisibility', 'counterspell', 'shield', 'cure-wounds', 'chromatic-orb', 'ray-of-frost', 'mind-spike', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer', is_prepared: 1 })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }], ...extra,
  });
  assert.equal(response.status, 201, await response.clone().text()); const record = await response.json(); ids.push(record.id); return record.id as number;
}
async function portable(id: number) {
  const copied = await (await req(`/characters/${id}/copy`, 'POST')).json(); assert.ok(copied.id); ids.push(copied.id);
  const document = await (await req(`/characters/${id}/export`)).json();
  const response = await req('/characters/import', 'POST', document); assert.equal(response.status, 201, await response.clone().text());
  const imported = await response.json(); ids.push(imported.id); return [copied.id, imported.id] as number[];
}

const twin={targets:['Alpha','Beta'] as [string,string],eligibleCreatures:true as const};
const twinCast=(spell:string,level:number,pool:'regular'|'pact'|'created'='regular')=>({...cast(spell,'twinned',level,pool),twin});
const points=(record:{feature_resources_json:string})=>JSON.parse(record.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
try {
  const id=await create();
  const paid=await action(id,twinCast('haste',5)); const castId=combat(paid.record).classState.spellTwins[0].cast.id;
  assert.equal(points(paid.record),5); assert.equal(JSON.parse(paid.record.spell_slots_used_json)[4],1); assert.equal(combat(paid.record).concentration,'haste');
  const replay=await req(`/characters/${id}/actions`,'POST',paid.command); assert.equal(replay.status,200); assert.equal(points(await replay.json()),5);
  assert.equal((await req(`/characters/${id}/actions`,'POST',{...paid.command,requestId:crypto.randomUUID()})).status,409);
  const effect=await action(id,{ability:'spell-twin-effect',castId,index:0,note:'Alpha: +2 AC and doubled speed',appliedOnTarget:true});
  await action(id,effect.command.selection,400); assert.equal(points(await read(id)),5);
  for (const copy of await portable(id)) assert.deepEqual(combat(await read(copy)).classState.spellTwins,combat(effect.record).classState.spellTwins);
  await runtime(id,{type:'longRest'}); assert.deepEqual(combat(await read(id)).classState.spellTwins,combat(effect.record).classState.spellTwins);
  await update(id,{_spells:[],_features:[],current_hp:0});
  await action(id,{ability:'spell-twin-effect',castId,index:1,note:'Beta: declined the spell',appliedOnTarget:true});
  await action(id,{ability:'close-spell-twin',castId,resolvedOrCancelled:true}); assert.equal(combat(await read(id)).classState.spellTwins.length,0);

  const attacks=await create(5); const attackCast=(await action(attacks,twinCast('ray-of-frost',0))).record, rayId=session(attackCast).cast.id;
  assert.equal(points(attackCast),1); assert.equal(session(attackCast).instances.length,2);
  await action(attacks,{ability:'spell-roll-attack',castId:rayId,index:0,target:'Third',rolls:[20]},400);
  for (const index of [0,1]) {
    await action(attacks,{ability:'spell-roll-attack',castId:rayId,index,target:twin.targets[index],rolls:[20]});
    const result=await action(attacks,{ability:'spell-roll-damage',castId:rayId,index,rolls:[Array(4).fill(index+1)]});
    assert.equal(session(result.record).instances[index].damage!.total,4*(index+1));
  }
  assert.equal(points(await read(attacks)),1);
  await action(attacks,twinCast('hold-person',3),400);
  await action(attacks,{...twinCast('hold-person',2),twin:{...twin,targets:['Alpha','alpha']}},400);
  await action(attacks,twinCast('fire-bolt',0),400); await action(attacks,twinCast('eldritch-blast',0),400);
  await action(attacks,twinCast('dragon-breath',2),400); await action(attacks,twinCast('disintegrate',6),400);
  await action(attacks,{ability:'next-turn'});await action(attacks,{ability:'start-own-turn'});
  const held=(await action(attacks,twinCast('hold-person',2))).record, holdId=combat(held).classState.spellCasts[0].id;
  assert.equal(combat(held).classState.spellSaves.at(-1)!.targets.length,2); assert.equal(points(held),3);
  await action(attacks,{ability:'spell-save-add-target',castId:holdId,name:'Third',eligibleTarget:true},400);
  for (const index of [0,1]) await action(attacks,{ability:'spell-target-save',castId:holdId,index,number:1,saveAbility:'wis',result:index?'failed':'passed',resolvedWithRequiredMode:true});

  const pact=await create(3,{class_id:'sorcerer',level:8,_classes:[{class_id:'sorcerer',level:3},{class_id:'warlock',level:5}]});
  const pactCast=(await action(pact,twinCast('chromatic-orb',3,'pact'))).record;
  assert.equal(pactCast.pact_slots_used,1); assert.equal(points(pactCast),3); assert.equal(session(pactCast).profile.parts[0].count,5);
  const before=await read(pact); await action(pact,twinCast('chromatic-orb',3,'pact'),400); assert.equal((await read(pact)).pact_slots_used,before.pact_slots_used);
  const created=await create(5); await action(created,{ability:'create-spell-slot',level:2,bonusAvailable:true});
  const createdCast=(await action(created,twinCast('hold-person',2,'created'))).record;
  assert.equal(points(createdCast),5); assert.equal(combat(createdCast).classState.sorcerer.createdSlots[1].used,1);

  // Actual current stats and slot pools are authoritative; feature names alone grant no option.
  const legacy=await create(5,{_rule_choices:[]}); await action(legacy,twinCast('haste',3),400);
  console.log('Twinned API: atomic actual-level payments, three pools, replay/conflicts, target binding, eligibility, independent attacks/saves, effect receipts, source removal, rests and portability passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`,'DELETE'); }



