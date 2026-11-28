import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { MOTE, CREATE, ANIMATE, CRESCENDO } from '../shared/bard-creation.js';
import { readCombatState } from '../shared/combat.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001\//.test(base)) throw new Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
async function read(id: number) { return (await req(`/characters/${id}`)).json(); }
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id);
  const command = { type: 'resolveClassAction', selection, requestId: crypto.randomUUID(), expectedRevision: before.revision };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp', 'temp_hp', 'spell_slots_used_json']) assert.equal(after[field], before[field]);
  }
  return { record: await response.json(), command };
}
async function create(classId: string, level: number, features: string[]) {
  const response = await req('/characters', 'POST', { name: 'Effect acceptance', race_id: 'human', class_id: classId, level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":18}',
    spell_slots_total_json: '[4,3,3]', spell_slots_used_json: '[0,0,0]',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['light', 'mage-armor', 'bless', 'healing-word', 'shield'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }] });
  assert.equal(response.status, 201, await response.clone().text());
  const character = await response.json(); ids.push(character.id); return character.id as number;
}

const bardState = (record: { combat_state_json: string }) => JSON.parse(record.combat_state_json).classState.bard;
const used = (record: { feature_resources_json: string }, key: string) => JSON.parse(record.feature_resources_json)[`rule:bard:${key}`].used;
const creation = (record: { combat_state_json: string }) => bardState(record).creation;
async function runtime(id: number, body: unknown, status = 200) {
  const before = await read(id);
  const response = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) { const after = await read(id); for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp', 'temp_hp', 'spell_slots_used_json']) assert.equal(after[field], before[field]); }
  return response.json();
}

const features = ['bardic-inspiration-d6', MOTE, CREATE, ANIMATE, CRESCENDO];
const make = (name: string, size: 'tiny' | 'small' | 'medium' | 'large' | 'huge' = 'small', value=1) => ({ name, size, value });
try {
  const id = await create('bard',14,features);
  const creationCommand: ClassCombatSelection = {ability:'performance-of-creation',items:[make('Stage','huge',1000000),make('Gem','tiny',5000)],supportedSpaceWithin10:true,payment:{pool:'free'}};
  const made=await action(id,creationCommand); assert.equal(used(made.record,'performance-of-creation'),1);
  const replay=await req(`/characters/${id}/actions`,'POST',made.command);assert.equal(replay.status,200);assert.equal((await replay.json()).revision,made.record.revision);
  const initial=creation(made.record).items;
  await action(id,{...creationCommand,payment:{pool:'regular',level:1}},400);
  await action(id,{...creationCommand,payment:{pool:'regular',level:2}},400);
  const replaced=await action(id,{...creationCommand,items:[make('New stage','large'),make('Rope')],removeIds:[initial[0].id],payment:{pool:'regular',level:2}});
  assert.equal(creation(replaced.record).items.length,3);assert.equal(JSON.parse(replaced.record.spell_slots_used_json)[1],1);
  const copied=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(creation(copied),creation(replaced.record));
  const exported=await (await req(`/characters/${id}/export`)).json(), imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);assert.deepEqual(creation(imported),creation(replaced.record));
  const short=await runtime(id,{type:'shortRest'});assert.equal(creation(short).items[0].secondsLeft,14400);assert.equal(used(short,'performance-of-creation'),1);
  await action(id,{...creationCommand,items:[make('Free again')]},400);
  const long=await runtime(id,{type:'longRest'});assert.equal(creation(long).items.length,0);assert.equal(used(long,'performance-of-creation'),0);

  const bard=await create('bard',6,features);
  const object=await action(bard,{ability:'performance-of-creation',items:[make('Chair')],supportedSpaceWithin10:true,payment:{pool:'free'}});
  const source=creation(object.record).items[0];
  await action(bard,{ability:'animating-performance',name:'Chair',size:'small',sourceItemId:source.id,eligibleItemWithin30:true,payment:{pool:'free'}});
  await action(bard,{ability:'dancing-turn',phase:'start'},400);
  const grant=await action(bard,{ability:'bardic-inspiration',target:'Ally',eligibleTarget:true,dancingCommand:{action:'slam'}});
  assert.equal(creation(grant.record).dancing.order.action,'slam');assert.equal(used(grant.record,'bardic-inspiration'),1);
  await action(bard,{ability:'next-turn'});await action(bard,{ability:'dancing-turn',phase:'start'});
  const attack=await action(bard,{ability:'dancing-attack',target:'Ogre',visibleWithin5:true,rolls:[20]});
  const attackCopy=await(await req(`/characters/${bard}/copy`,'POST')).json();ids.push(attackCopy.id);assert.deepEqual(creation(attackCopy),creation(attack.record));
  const damage=await action(bard,{ability:'dancing-damage',attackId:attack.command.requestId,outcome:'critical',rolls:[10,7]});
  assert.equal(readCombatState(damage.record.combat_state_json).history[0].total,20);
  assert.equal((await req(`/characters/${bard}/actions`,'POST',damage.command)).status,200);
  await action(bard,{ability:'dancing-damage',attackId:attack.command.requestId,outcome:'critical',rolls:[10,7]},400);
  const reaction=await action(bard,{ability:'dancing-attack',target:'Escaping ogre',visibleWithin5:true,reaction:true,opportunityConfirmed:true,rolls:[12]});
  const healed=await runtime(bard,{type:'heal',amount:1});
  assert.equal(creation(healed).dancing.attack,null,'other activity closes an unresolved reaction attack');
  await action(bard,{ability:'dancing-damage',attackId:reaction.command.requestId,outcome:'hit',rolls:[4]},400);
  const immune=await action(bard,{ability:'dancing-hp',change:'damage',amount:1000,damageType:'psychic'});assert.equal(creation(immune.record).dancing.hp,40);assert.equal(immune.record.current_hp,100);
  await action(bard,{ability:'dancing-condition',condition:'stunned',active:true});
  await action(bard,{ability:'dancing-speed',target:'Ally',delta:10,startsTurnWithin10:true},400);
  await action(bard,{ability:'dancing-condition',condition:'stunned',active:false});
  const mote=await action(bard,{ability:'use-inspiration',grantId:grant.command.requestId,purpose:'check',base:7,roll:3,moteReroll:true,secondRoll:8,timingConfirmed:true});
  assert.equal(readCombatState(mote.record.combat_state_json).history[0].total,15);
  assert.equal(used(mote.record,'bardic-inspiration'),1);
  const still=(await runtime(bard,{type:'shortRest'}));assert.equal(creation(still).dancing,null);assert.equal(creation(still).items[0].secondsLeft,7200);assert.equal(used(still,'animating-performance'),1);
  await action(bard,{ability:'animating-performance',name:'Table',size:'large',eligibleItemWithin30:true,payment:{pool:'regular',level:2}},400);
  const paid=await action(bard,{ability:'animating-performance',name:'Table',size:'large',eligibleItemWithin30:true,payment:{pool:'regular',level:3}});
  assert.equal(JSON.parse(paid.record.spell_slots_used_json)[2],1);
  const dead=await runtime(bard,{type:'takeDamage',amount:1000});assert.equal(dead.life_status,'dead');assert.equal(creation(dead).dancing,null);

  const pact=await create('bard',6,features);
  assert.equal((await req(`/characters/${pact}`,'PUT',{level:11,_classes:[{class_id:'bard',level:6},{class_id:'warlock',level:5}]})).status,200);
  const pactItem=await action(pact,{ability:'animating-performance',name:'Pact chair',size:'small',eligibleItemWithin30:true,payment:{pool:'pact'}});
  assert.equal(pactItem.record.pact_slots_used,1);assert.equal(creation(pactItem.record).dancing.maxHp,40,'HP uses bard level, not total level');
  assert.equal(used(pactItem.record,'animating-performance'),0,'paid activation does not also spend free use');
  const freshPactCast=await action(pact,{ability:'cast-spell',spellId:'mage-armor',pool:'pact',slotLevel:3});
  assert.equal(freshPactCast.record.pact_slots_used,2,'spell casting uses the same freshly derived pact level and capacity');
  const noPact=await create('bard',6,features);
  await req(`/characters/${noPact}`,'PUT',{level:8,_classes:[{class_id:'bard',level:6},{class_id:'warlock',level:2}]});
  await action(noPact,{ability:'animating-performance',name:'Invalid',size:'small',eligibleItemWithin30:true,payment:{pool:'pact'}},400);
  const thunderBard=await create('bard',3,features);
  const thunderGrant=await action(thunderBard,{ability:'bardic-inspiration',target:'Ally',eligibleTarget:true});
  const thunder=await action(thunderBard,{ability:'use-inspiration',grantId:thunderGrant.command.requestId,purpose:'attack',base:2,roll:6,timingConfirmed:true,moteAttack:{target:'Main',nearby:['Near'],visibleWithin5:true}});
  assert.equal(creation(thunder.record).bursts[0].damage,6);
  await action(thunderBard,{ability:'mote-thunder-save',burstId:thunder.command.requestId,target:'Near',result:'failed'});
  await action(thunderBard,{ability:'mote-thunder-save',burstId:thunder.command.requestId,target:'Near',result:'passed'},400);
  const quiet=await create('bard',3,features);await req(`/characters/${quiet}`,'PUT',{custom_ability_scores_json:'{"cha":6}'});
  const saving=await action(quiet,{ability:'bardic-inspiration',target:'Other',eligibleTarget:true});
  const saved=await action(quiet,{ability:'use-inspiration',grantId:saving.command.requestId,purpose:'save',base:0,roll:1,timingConfirmed:true});
  assert.match(readCombatState(saved.record.combat_state_json).classState.events[0].summaryEn,/1 temporary HP/);assert.equal(saved.record.temp_hp,0);
  console.log('Creation API: atomic slots/free uses, replay/rollback, replacements, copies, independent companion combat, Mote results, rests, death and multiclass pact payments passed');
} finally { for(const id of ids) await req(`/characters/${id}`,'DELETE'); }

