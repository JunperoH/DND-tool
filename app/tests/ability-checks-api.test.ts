import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { MAGICAL_GUIDANCE } from '../shared/ability-checks.js';
const base=process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated stack');
const ids:number[]=[];
const features=['font-of-magic',MAGICAL_GUIDANCE];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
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
    _classes: [{ class_id: 'sorcerer', level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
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


const latest=(r:{combat_state_json:string})=>combat(r).classState.abilityChecks.at(-1)!;
const points=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
const start:ClassCombatSelection={ability:'roll-ability-check',attribute:'cha',rolls:[2],dc:30};
async function guide(id:number,extra={}){const check=latest(await read(id));return {ability:'magical-guidance' as const,checkId:check.id,resultId:(check.guidance??check.original).id,dieIndex:0,stillResolving:true as const,roll:20,...extra};}
try{
 const id=await create(5); const initial=await action(id,start);
 assert.equal(latest(initial.record).original.total,7);assert.equal(points(initial.record),0);
 const retry=await req(`/characters/${id}/actions`,'POST',initial.command);assert.equal(retry.status,200);assert.equal(combat(await retry.json()).classState.abilityChecks.length,1);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{...initial.command,requestId:crypto.randomUUID()})).status,409);
 await update(id,{custom_ability_scores_json:'{"cha":30}'});const paid=await action(id,await guide(id));
 assert.equal(latest(paid.record).guidance!.total,25);assert.equal(latest(paid.record).outcome,'failed');assert.equal(points(paid.record),1);
 const replay=await req(`/characters/${id}/actions`,'POST',paid.command);assert.equal(replay.status,200);assert.equal(points(await replay.json()),1);
 await action(id,await guide(id),400);await action(id,{...start,extraBonus:4},400);
 for(const copy of await portable(id))assert.deepEqual(combat(await read(copy)).classState.abilityChecks,combat(paid.record).classState.abilityChecks);
 await runtime(id,{type:'shortRest'});assert.equal(latest(await read(id)).opportunity,false);assert.deepEqual(latest(await read(id)).guidance,latest(paid.record).guidance);
 const skills=await create(5,{skill_prof_json:'["perception"]'});const prof=(await action(skills,{...start,attribute:'wis',skill:'perception'})).record;
 assert.equal(latest(prof).bonus,prof.derived.snapshot.skillBonuses.perception);
 await action(skills,{...start,attribute:'str',skill:'perception',extraBonus:3,extraReason:'Tool modifier',context:'x'.repeat(200)});
 assert.equal(latest(await read(skills)).context.length,200);
 const spent=await create(5);await runtime(spent,{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:5});await action(spent,start);await action(spent,await guide(spent),400);assert.equal(latest(await read(spent)).guidance,null);
 for(const bad of [await create(4),await create(5,{_features:[{feature_id:'font-of-magic',name:'Font'}]}),await create(5,{_features:[{feature_id:'font-of-magic',name:'Font'},{feature_id:MAGICAL_GUIDANCE,name:'Custom',is_custom:1}]})]){await action(bad,start);await action(bad,await guide(bad),400);}
 const low=await create(5);await action(low,{...start,dc:undefined});const check=latest(await read(low));
 await update(low,{_features:[],current_hp:0});await action(low,{ability:'ability-check-outcome',checkId:check.id,resultId:check.original.id,outcome:'failed',adjudicated:true});await action(low,await guide(low),400);
 await action(low,{ability:'close-ability-check',checkId:check.id,resolvedOrCancelled:true});assert.equal(combat(await read(low)).classState.abilityChecks.length,0);
 const expired=await create(5);await action(expired,start);await runtime(expired,{type:'longRest'});await action(expired,await guide(expired),400);
 const bard=await create(8,{_classes:[{class_id:'sorcerer',level:5},{class_id:'bard',level:3}],_features:[...features,'eloquence--silver-tongue--lvl3'].map(feature_id=>({feature_id,name:feature_id}))});
 await action(bard,{ability:'silver-tongue',skill:'persuasion',rolls:[1]});const silver=latest(await read(bard));assert.equal(silver.floor,10);
 await action(bard,{ability:'ability-check-outcome',checkId:silver.id,resultId:silver.id,outcome:'failed',adjudicated:true});const guided=await action(bard,await guide(bard,{roll:2}));assert.equal(latest(guided.record).guidance!.total,silver.original.total);
 console.log('Ability checks API: derived skills, frozen modifiers, exact-once guidance, stale results, rollback, feature/level gates, portable receipts, rest expiry, zero-HP bookkeeping and Bard integration passed');
}finally{for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
