import { artificerFocusOptions } from '../shared/artificer-focus.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { SORCERER_FEATURES as F } from '../shared/sorcerer-combat.js';
import { castMetamagicProfiles as M } from '../shared/spell-metamagic.js';
import type { CastMetamagic } from '../shared/spell-cast-state.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
const options: CastMetamagic[] = ['transmuted'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...options.map((option) => M[option].feature)];
const picks = options.map((option, i) => { const level = i < 2 ? 3 : i === 2 ? 10 : 17; return { choice_id: `choice--core--metamagic--${level}`, option_type: 'class_feature', option_id: M[option].feature, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`, class_id: 'sorcerer', level }; });
const session = (record: { combat_state_json: string }) => combat(record).classState.spellRolls.at(-1)!;
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): Extract<ClassCombatSelection, { ability: 'cast-spell' }> => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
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
    _classes: [{ class_id: 'sorcerer', level }], _rule_choices: picks, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'contact-other-plane', 'tenser-transformation', 'fireball', 'hold-person', 'web', 'hypnotic-pattern', 'thunderwave', 'healing-word', 'fire-bolt', 'mage-hand', 'mage-armor', 'haste', 'invisibility', 'counterspell', 'shield', 'cure-wounds', 'chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, spellcasting_source: 'sorcerer', is_prepared: 1 })),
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



const role = (cls: string, level: number, spells: string[]) => ({ class_id: cls, _classes: [{ class_id: cls, level }], _features: [], _rule_choices: [],
  _spells: spells.map(spell_id => ({ spell_id, spellcasting_source: cls, is_prepared: 1 })) });
try {
  const id = await create(5,role('warlock',5,['arms-of-hadar','hunger-of-hadar']));
  const casting = await action(id,cast('arms-of-hadar',undefined,3,'pact'));
  assert.equal(casting.record.pact_slots_used,1); const castId = session(casting.record).cast.id;
  const dmg = await action(id,{ ability: 'spell-roll-damage',castId,index:0,rolls:[[2,3,4,5]] });
  assert.equal(session(dmg.record).instances[0].damage!.total,14); assert.equal(session(dmg.record).profile.savingThrow!.success,'half');
  const replay = await req(`/characters/${id}/actions`,'POST',dmg.command); assert.equal(replay.status,200);
  assert.equal(session(await replay.json()).instances[0].damage!.total,14);
  const stale = await req(`/characters/${id}/actions`,'POST',{...dmg.command,requestId:crypto.randomUUID()}); assert.equal(stale.status,409);
  const dc=session(dmg.record).profile.savingThrow!.dc; await update(id,{custom_ability_scores_json:'{"cha":30}'});
  await action(id,{ability:'spell-roll-targets',castId,targets:['Enemy','enemy'],eligibleTargets:true},400);
  const opened=(await action(id,{ability:'spell-roll-targets',castId,targets:['A','B'],eligibleTargets:true})).record;
  assert.equal(combat(opened).classState.spellSaves[0].profile.dc,dc);
  for (const index of [0,1]) {
    const r=(await action(id,{ability:'spell-target-save',castId,index,number:1,saveAbility:'str',result:index?'failed':'passed',resolvedWithRequiredMode:true})).record;
    const saveId=combat(r).classState.spellSaves[0].targets[index].saves[0].id, damage=session(r).instances[0].damage!;
    const reduced=(await action(id,{ability:'spell-save-damage',castId,index,saveId,mode:'base',damageUsesThisSave:true,sourceRoll:{id:damage.id,revision:1},groups:[{type:'necrotic',amount:14}]})).record;
    assert.equal(combat(reduced).classState.spellSaves[0].targets[index].saves[0].damage!.total,index?14:7);
  }
  const finished=await read(id); assert.equal(finished.pact_slots_used,1); assert.equal(finished.current_hp,100);
  for (const copy of await portable(id)) assert.deepEqual(combat(await read(copy)).classState.spellRolls,combat(finished).classState.spellRolls);
  await runtime(id,{type:'shortRest'}); assert.deepEqual(session(await read(id)),session(finished));

  // A paid conditional spell can record different phases without additional slots or invented dice.
  await action(id,cast('hunger-of-hadar',undefined,3,'pact')); const manual=session(await read(id));
  const longEffect='触发效果'.repeat(50);
  const first=await action(id,{ability:'spell-manual-damage',castId:manual.cast.id,index:0,effect:longEffect,damageTriggered:true,groups:[{type:'cold',amount:9}]});
  assert.equal(session(first.record).instances[0].damage!.effect,longEffect);
  await action(id,first.command.selection,400); assert.equal(session(first.record).instances[0].damage!.parts[0].dice.length,0);
  await action(id,{ability:'spell-manual-next',castId:manual.cast.id,expectedCount:1});
  await action(id,{ability:'spell-manual-damage',castId:manual.cast.id,index:1,effect:'Enemy ends its turn',damageTriggered:true,groups:[{type:'acid',amount:6}]});
  const two=await read(id); assert.equal(two.pact_slots_used,1); assert.equal(session(two).instances.length,2);
  for (const copy of await portable(id)) assert.deepEqual(session(await read(copy)),session(two));

  // A legacy file has a paid casting receipt but no damage session or old rollsOpened flag.
  const legacyState=combat(casting.record); legacyState.classState.spellRolls=[]; legacyState.classState.spellCasts[0].rollsOpened=false;
  const legacy=await create(5,{...role('warlock',5,['arms-of-hadar']),combat_state_json:JSON.stringify(legacyState),pact_slots_used:1});
  assert.equal(combat(await read(legacy)).classState.spellRolls.length,0);
  const restored=(await action(legacy,{ability:'resume-spell-rolls',castId})).record;
  assert.equal(restored.pact_slots_used,1); assert.equal(session(restored).profile.parts[0].count,4); assert.equal(session(restored).profile.recovered,true);
  await action(legacy,{ability:'resume-spell-rolls',castId},400);
  await action(legacy,{ability:'close-spell-rolls',castId,resolvedOrCancelled:true}); await action(legacy,{ability:'resume-spell-rolls',castId},400);

  // The same cast-and-damage interface works without any sorcerer class or feature.
  for (const [cls,spell,level,count] of [['bard','dissonant-whispers',1,3],['druid','blight',4,8],['artificer','acid-splash',0,2]] as const) {
    const other=await create(7,{...role(cls,7,[spell]), ...(cls === 'artificer' ? { _inventory: [{ equipment_id: 'thieves-tools', quantity: 1 }] } : {})});
    const focus = cls === 'artificer' ? artificerFocusOptions(await read(other))[0] : undefined;
    if (cls === 'artificer') assert.ok(focus, 'a proficient tool is available');
    const r=(await action(other,{...cast(spell,undefined,level), ...(focus ? { artificerFocus: { itemKey: focus.itemKey, held: true as const } } : {})})).record;
    assert.equal(session(r).profile.parts[0].count,count); const resolved=(await action(other,{ability:'spell-roll-damage',castId:session(r).cast.id,index:0,rolls:[Array(count).fill(2)]})).record;
    assert.equal(session(resolved).instances[0].damage!.total,count*2);
  }
  console.log('Spell damage API: class-neutral formulas, pact slot scaling, normal targets/frozen DC/half damage, retry/stale protection, portable manual phases and old paid-cast restoration passed');
} finally { for (const id of ids.reverse()) await req(`/characters/${id}`,'DELETE'); }
