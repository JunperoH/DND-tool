import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DOMAIN_FEATURES as F } from '../shared/cleric-domain-effects.js';
import { makePart, newPreset } from '../shared/combat-rolls.js';
const CHANNEL_RESOURCE = 'rule:channel-divinity';
const base=process.env.API_BASE!;
if(!base || /:3001\//.test(base))throw Error('Use the isolated test stack');
const ids:number[]=[];
async function req(path:string,method='GET',body?:unknown,revision?:number) {
  return fetch(base+path,{method,headers:{'Content-Type':'application/json',...(revision?{'If-Match':String(revision)}:{})},body:body===undefined?undefined:JSON.stringify(body)});
}
async function read(id:number){return (await req(`/characters/${id}`)).json();}
const combat=(record:{combat_state_json:string})=>readCombatState(record.combat_state_json);
const state=(record:{combat_state_json:string})=>combat(record).classState.cleric.domains;
const used=(record:{feature_resources_json:string})=>JSON.parse(record.feature_resources_json)[CHANNEL_RESOURCE]?.used??0;
async function action(id:number,selection:ClassCombatSelection,status=200) {
  const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()};
  const result=await req(`/characters/${id}/actions`,'POST',command);assert.equal(result.status,status,await result.clone().text());
  if(status!==200){const after=await read(id);for(const field of ['revision','combat_state_json','current_hp','feature_resources_json','spell_slots_used_json'])assert.equal(after[field],before[field]);}
  return {record:await result.json(),command};
}
async function runtime(id:number,body:unknown){const r=await req(`/characters/${id}/actions`,'POST',body);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function create(domain: 'war' | 'tempest' | 'grave', level = 6) {
  const features = domain === 'war' ? [F['guided-strike'], F['war-god-blessing']] : [F[domain === 'tempest' ? 'destructive-wrath' : 'path-to-grave']];
  const result = await req('/characters', 'POST', { name: 'Domain API acceptance', race_id: 'human', class_id: 'cleric', level,
    max_hp: 40, current_hp: 40, ability_scores_json: '{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',
    _classes: [{ class_id: 'cleric', subclass_id: domain, level }],
    _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'rapier', quantity: 1, is_equipped: 1 }],
    _spells: ['thunderwave', 'shatter', 'shocking-grasp', 'inflict-wounds', 'fire-bolt'].map((spell_id) => ({ spell_id, spellcasting_source: 'cleric', is_prepared: 1 })),
  });
  assert.equal(result.status, 201, await result.clone().text()); const record = await result.json(); ids.push(record.id); return record.id as number;
}
try {
  const war = await create('war');
  const rolled = (await action(war, { ability: 'weapon-roll', weaponId: 'rapier', kind: 'attack', options: {}, manual: [15] })).record;
  const attackId = combat(rolled).history[0].id;
  const adjusted = await action(war, { ability: 'guided-strike', sourceId: attackId, beforeOutcome: true });
  assert.equal(combat(adjusted.record).history[0].total, 25);
  assert.equal(combat(adjusted.record).history.find((entry) => entry.id === attackId)!.total, 15);
  assert.equal(used(adjusted.record), 1); assert.equal(combat(adjusted.record).classState.reactionUsed, false);
  const replay = await req(`/characters/${war}/actions`, 'POST', adjusted.command); assert.equal(replay.status, 200); assert.equal(used(await replay.json()), 1);
  await action(war, { ability: 'guided-strike', sourceId: attackId, beforeOutcome: true }, 400);
  const stale = await req(`/characters/${war}/actions`, 'POST', { ...adjusted.command, requestId: crypto.randomUUID() }); assert.equal(stale.status, 409);
  const blessing = (await action(war, { ability: 'war-god-blessing', sourceId: crypto.randomUUID(), self: false, target: 'Ally', total: 7, natural: 1, beforeOutcome: true, within30: true, reactionAvailable: true })).record;
  assert.equal(combat(blessing).history[0].total, 17); assert.equal(used(blessing), 2); assert.equal(combat(blessing).classState.reactionUsed, true);
  const rested = await runtime(war, { type: 'shortRest' }); assert.equal(used(rested), 0);
  await action(war, { ability: 'guided-strike', sourceId: attackId, beforeOutcome: true }, 400);

  const tempest = await create('tempest');
  await action(tempest, { ability: 'destructive-wrath', actionId: 'spell:thunderwave', slotLevel: 3 }, 400);
  const paidMaximum = await action(tempest, {ability:'cast-spell',spellId:'thunderwave',castingClass:'cleric',pool:'regular',slotLevel:3});
  const maximum = await action(tempest, {ability:'spell-roll-damage',castId:combat(paidMaximum.record).classState.spellRolls.at(-1)!.cast.id,index:0,destructiveWrath:true});
  assert.equal(combat(maximum.record).history[0].total, 32); assert.equal(used(maximum.record), 1);
  assert.equal(combat(maximum.record).history[0].rows[0].maximized, true);
  const repeatedMax = await req(`/characters/${tempest}/actions`, 'POST', maximum.command); assert.equal(repeatedMax.status, 200); assert.equal(used(await repeatedMax.json()), 1);
  await action(tempest, { ability: 'destructive-wrath', actionId: 'spell:shatter', slotLevel: 1 }, 400);
  await action(tempest, { ability: 'destructive-wrath', actionId: 'spell:fire-bolt', hit: true }, 400);
  const current = await read(tempest), preset = { ...newPreset(), sourceType: 'weapon' as const, sourceId: 'rapier', name: 'Thunder weapon', parts: [makePart({ damageType: 'thunder', die: 6 })] };
  const saved = await req(`/characters/${tempest}`, 'PUT', { combat_state_json: JSON.stringify({ ...combat(current), presets: [preset] }) }, current.revision); assert.equal(saved.status, 200, await saved.clone().text());
  await action(tempest, { ability: 'weapon-roll', weaponId: 'rapier', presetId: preset.id, kind: 'damage', hit: true, options: {}, cleric: { maximize: true }, manual: [8, 5] }, 400);
  const weaponMax = (await action(tempest, { ability: 'weapon-roll', weaponId: 'rapier', presetId: preset.id, kind: 'damage', hit: true, options: {}, cleric: { maximize: true }, manual: [8, 6] })).record;
  assert.equal(combat(weaponMax).history[0].total, 14); assert.equal(used(weaponMax), 2);

  const grave = await create('grave');
  const cursed = (await action(grave, { ability: 'path-to-grave', target: 'Ogre', visibleWithin30: true })).record;
  const graveId = state(cursed).graves[0].id;
  await action(grave, { ability: 'cleric-domain-damage', actionId: 'spell:thunderwave', hit: true, choice: { graveId, firstHit: true } }, 400);
  const allyHitId = crypto.randomUUID();
  const claimed = (await action(grave, { ability: 'grave-hit', graveId, self: false, attacker: 'Paladin', attackId: allyHitId, firstAlliedHit: true })).record;
  const copy = await (await req(`/characters/${grave}/copy`, 'POST')).json(); ids.push(copy.id); assert.deepEqual(state(copy), state(claimed));
  const portable = await (await req(`/characters/${grave}/export`)).json(), imported = await (await req('/characters/import', 'POST', portable)).json(); ids.push(imported.id); assert.deepEqual(state(imported), state(claimed));
  await runtime(grave, { type: 'shortRest' }); await runtime(grave, { type: 'takeDamage', amount: 40 });
  assert.equal(state(await read(grave)).graves[0].status, 'hit');
  await action(grave, { ability: 'grave-external-damage', graveId, attackId: allyHitId, parts: [{ type: 'slashing', total: 11 }], modifiers: [{ type: 'cold', immune: true }] }, 400);
  const damage = await action(grave, { ability: 'grave-external-damage', graveId, attackId: allyHitId, parts: [{ type: 'slashing', total: 11 }, { type: 'radiant', total: 7 }], modifiers: [{ type: 'slashing', resistant: true }] });
  assert.equal(combat(damage.record).history[0].total, 24); assert.equal(damage.record.current_hp, 0);
  assert.equal(state(damage.record).graves[0].damageTotal, 24);
  const repeatDamage = await req(`/characters/${grave}/actions`, 'POST', damage.command); assert.equal(repeatDamage.status, 200);
  await action(grave, damage.command.selection, 400);
  console.log('Cleric domain API: shared uses, immutable +10, reactions, typed maximum, stale/replayed commands, rollback, copy/import and pending ally-hit damage passed');
} finally { for (const id of ids) await req(`/characters/${id}`, 'DELETE'); }
