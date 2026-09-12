import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readCombatState } from '../shared/combat.js';
import { buildCombatActions } from '../src/lib/combat-presets.js';
import { BLESSING_FEATURES } from '../shared/warlock-blessing.js';
const base = process.env.API_BASE!; assert.ok(base && !base.includes(':3001'));
const ids: number[] = [];
const req = (path: string, method = 'GET', body?: unknown) => fetch(base + path, {method, headers: {'Content-Type':'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const state = (c: {combat_state_json: string}) => readCombatState(c.combat_state_json);
const strip = (c: Awaited<ReturnType<typeof read>>) => { delete c.derived?.snapshot?.generatedAt; return c; };
async function command(id: number, body: unknown, expected = 200) {
  const before = strip(await read(id)), r = await req(`/characters/${id}/actions`, 'POST', body);
  assert.equal(r.status, expected, await r.clone().text());
  if (expected !== 200) assert.deepEqual(strip(await read(id)), before, 'failed transaction preserves all fields');
  return r.json();
}
async function action(id: number, extra = {}, expected = 200) {
  const body = {type:'resolveClassAction',requestId:randomUUID(),expectedRevision:(await read(id)).revision,
    selection:{ability:'dark-ones-blessing',target:'Orc A',reducedHostileCreatureToZero:true,temporaryHp:'replace',...extra}};
  return {record: await command(id,body,expected),body};
}
async function patch(id: number, body: unknown) {const r = await req(`/characters/${id}`,'PUT',body);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function create(fid: string, level = 5) {
  const r = await req('/characters','POST',{name:'Warlock blessing API',race_id:'human',class_id:'warlock',level,max_hp:40,current_hp:12,
    ability_scores_json:'{"str":14,"dex":14,"con":14,"int":14,"wis":14,"cha":16}',custom_ability_scores_json:'{"cha":16}',
    _classes:[{class_id:'warlock',subclass_id:'fiend',level}],_features:[{feature_id:fid,name:fid}]});
  assert.equal(r.status,201,await r.clone().text());const c=await r.json();ids.push(c.id);return c;
}
try {
  for (const fid of BLESSING_FEATURES) {
    let c=await create(fid); const id=c.id;
    const row=buildCombatActions(c).find(a=>a.sourceId===fid)!;
    assert.equal(row.classAbility,'dark-ones-blessing');assert.equal(row.category,'other');
    assert.match(c.features.find((f: {feature_id: string})=>f.feature_id===fid).description_zh,/你将一个敌对生物/);
    await action(id,{reducedHostileCreatureToZero:false},400);await action(id,{target:'  '},400);
    await action(id,{temporaryHp:'stack'},400);
    const resources=c.feature_resources_json, slots=c.pact_slots_used, hp=c.current_hp;
    const first=await action(id);c=first.record;
    assert.equal(c.temp_hp,8);assert.equal(c.current_hp,hp);
    assert.equal(c.feature_resources_json,resources);assert.equal(c.pact_slots_used,slots);
    assert.equal(state(c).classState.reactionUsed,false);assert.deepEqual(state(c).classState.usedThisTurn,[]);
    assert.match(state(c).classState.events[0].summaryEn!,/Orc A.*8 temporary HP.*0 → 8/);
    assert.equal((await command(id,first.body)).revision,c.revision);
    await command(id,{...first.body,requestId:randomUUID()},409);
    // A different qualifying reduction can trigger in the same turn, without stacking.
    c=(await action(id,{target:'Orc B'})).record;assert.equal(c.temp_hp,8);
    await command(id,{type:'gainTempHp',amount:20});
    c=(await action(id,{temporaryHp:'keep'})).record;assert.equal(c.temp_hp,20);
    c=(await action(id)).record;assert.equal(c.temp_hp,8,'explicitly replace a larger pool');
    await patch(id,{level:9,_classes:[{class_id:'warlock',subclass_id:'fiend',level:5},{class_id:'fighter',level:4}]});
    c=(await action(id)).record;assert.equal(c.temp_hp,8,'use warlock level, not total level');
    await patch(id,{level:1,_classes:[{class_id:'warlock',subclass_id:'fiend',level:1}],custom_ability_scores_json:'{"cha":3}'});
    c=(await action(id)).record;assert.equal(c.temp_hp,1,'negative modifier has minimum 1');
    await patch(id,{level:20,_classes:[{class_id:'warlock',subclass_id:'fiend',level:20}],custom_ability_scores_json:'{"cha":20}'});
    c=(await action(id)).record;assert.equal(c.temp_hp,25);
    await patch(id,{_classes:[{class_id:'warlock',subclass_id:'archfey',level:20}]});await action(id,{},400);
    await patch(id,{class_id:'fighter',_classes:[{class_id:'fighter',level:20}]});await action(id,{},400);
    await patch(id,{class_id:'warlock',_classes:[{class_id:'warlock',subclass_id:'fiend',level:20}],_features:[{feature_id:fid,name:fid,is_custom:1}]});await action(id,{},400);
    await patch(id,{_features:[{feature_id:fid,name:fid}]});
    await command(id,{type:'clearTempHp'});await command(id,{type:'takeDamage',amount:hp});
    const dying=await read(id);assert.equal(dying.current_hp,0);assert.equal(dying.life_status,'dying');
    c=(await action(id)).record;assert.equal(c.temp_hp,25);assert.equal(c.current_hp,0);assert.equal(c.life_status,'dying');
    assert.equal(c.death_save_successes,dying.death_save_successes);assert.equal(c.death_save_failures,dying.death_save_failures);
    await command(id,{type:'heal',amount:1});
    c=await command(id,{type:'shortRest'});assert.equal(c.temp_hp,25);
    const event=state(c).classState.events[0];
    c=await command(id,{type:'longRest'});assert.equal(c.temp_hp,0);assert.ok(state(c).classState.events.some(e=>e.id===event.id));
    c=(await action(id)).record;assert.equal(c.temp_hp,25);
    for (const method of ['copy','import']) {
      const r=method==='copy'?await req(`/characters/${id}/copy`,'POST'):await req('/characters/import','POST',await (await req(`/characters/${id}/export`)).json());
      assert.equal(r.status,201,await r.clone().text());const copied=await r.json();ids.push(copied.id);
      const reread=await read(copied.id);assert.equal(reread.temp_hp,25);assert.deepEqual(state(reread).classState.events,state(c).classState.events);
    }
    await patch(id,{_features:[]});await action(id,{},400);
  }
  console.log('PASS warlock blessing API: both rule IDs and corrected Chinese; level 1/5/20, legal multiclass, subclass/custom/removed gates, minimum 1, keep/replace without healing, unlimited triggers, resource/action preservation, dying state, rollback/replay/stale, rest and portable history');
} finally { for (const id of ids) await req(`/characters/${id}`,'DELETE'); }
