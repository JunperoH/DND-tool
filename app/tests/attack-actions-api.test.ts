import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import { newPreset } from '../src/lib/combat-presets.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { BATTLE_MAGIC, WAR_MAGIC } from '../shared/spell-source.js';
import { BLADESINGER_EXTRA } from '../shared/attack-actions.js';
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
    for (const field of ['revision', 'combat_state_json', 'feature_resources_json', 'current_hp']) assert.equal(after[field], before[field]);
  }
  return { record: await response.json(), command };
}


const state=(record:{combat_state_json:string})=>readCombatState(record.combat_state_json).classState.attacks;
async function create(classes:Array<{class_id:string;level:number;subclass_id?:string}>, features:string[], spells:string[]) {
  const response=await req('/characters','POST',{name:'Attack sequence acceptance',race_id:'human',class_id:classes[0].class_id,level:classes.reduce((n,c)=>n+c.level,0),max_hp:40,current_hp:40,
    ability_scores_json:'{"str":18,"dex":16,"con":14,"int":18,"wis":14,"cha":18}',_classes:classes,
    _features:features.map(feature_id=>({feature_id,name:feature_id})),_spells:spells.map(spell_id=>({spell_id,is_prepared:1})),
    _inventory:[{equipment_id:'rapier',quantity:1,is_equipped:1},{equipment_id:'dagger',quantity:1}]});
  assert.equal(response.status,201,await response.clone().text());const c=await response.json();ids.push(c.id);return c.id as number;
}
async function runtime(id:number, command:unknown){const r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,200,await r.clone().text());return r.json();}
try {
  const f=await create([{class_id:'fighter',level:11}],['extra-attack-1','action-surge-1-use'],[]);
  const started=await action(f,{ability:'start-attack-action',source:'normal',actionAvailable:true});assert.equal(state(started.record).action!.strikes.length,3);
  const replay=await req(`/characters/${f}/actions`,'POST',started.command);assert.equal(replay.status,200);assert.equal(state(await replay.json()).action!.id,started.command.requestId);
  const selection:ClassCombatSelection={ability:'sequence-strike',sequenceId:started.command.requestId,source:'action',index:0,weaponId:'rapier',kind:'attack',options:{},manual:[19]};
  const hit=await action(f,selection);await action(f,selection,400);
  const linked = { ability:'weapon-roll', weaponId:'rapier', kind:'damage', attackId:hit.command.requestId, options:{}, hit:true, manual:[12] } as const;
  assert.deepEqual(readCombatState(hit.record.combat_state_json).history[0].weaponSequence,
    { id:started.command.requestId, source:'action', index:0 });
  await action(f,{...linked,manual:[12]},400);
  const copy=await(await req(`/characters/${f}/copy`,'POST')).json();ids.push(copy.id);
  const exported=await(await req(`/characters/${f}/export`)).json();const imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);
  assert.deepEqual(state(copy),state(hit.record));assert.deepEqual(state(imported),state(hit.record));
  await action(copy.id,selection,400);
  const damage={...selection,kind:'damage' as const,hit:true,manual:[12]};const done=(await action(f,damage)).record;assert.equal(state(done).action!.strikes[0].outcome,'hit');
  assert.equal(readCombatState(done.combat_state_json).history[0].weaponDamageOf,hit.command.requestId);
  await action(f,damage,400);await action(f,{...damage,index:1,weaponId:'longsword'},400);
  await action(f,{...damage,index:1});await action(f,{...selection,index:2,kind:'miss',manual:undefined});assert.equal(state(await read(f)).completedAction,true);
  await action(f,{ability:'action-surge'});const surge=(await action(f,{ability:'start-attack-action',source:'surge',actionAvailable:true})).record;
  assert.equal(state(surge).surgeAvailable,false);assert.equal(JSON.parse(surge.feature_resources_json)['rule:fighter:action-surge'].used,1);
  await runtime(f,{type:'takeDamage',amount:40});const healed=await runtime(f,{type:'heal',amount:10});assert.equal(state(healed).action!.expired,true);
  await action(f,{...damage,sequenceId:state(healed).action!.id,index:0},400);
  const rested=await runtime(f,{type:'shortRest'});assert.equal(state(rested).action,null);
  await action(f,{...linked,manual:[12]},400);
  const standalone = await action(f,{ ability:'weapon-roll', weaponId:'rapier', kind:'attack', options:{}, manual:[18] });
  const standaloneDamage = await action(f,{...linked,attackId:standalone.command.requestId,manual:[12]});
  assert.equal(readCombatState(standaloneDamage.record.combat_state_json).history[0].weaponDamageOf,standalone.command.requestId);
  const bard=await create([{class_id:'bard',subclass_id:'valor',level:14},{class_id:'wizard',subclass_id:'bladesinging',level:6}],[BATTLE_MAGIC,BLADESINGER_EXTRA],['thunderwave','mage-hand']);
  const known=(await read(bard)).spells.find((spell:{spell_id:string})=>spell.spell_id==='thunderwave');assert.ok(known.listed_classes.includes('bard')&&known.listed_classes.includes('wizard'));
  await action(bard,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1},400);
  const cast=(await action(bard,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,castingClass:'wizard'})).record;assert.equal(state(cast).magic,null);
  await action(bard,{ability:'next-turn'});await action(bard,{ability:'start-own-turn'});
  const b=(await action(bard,{ability:'start-attack-action',source:'normal',actionAvailable:true})).record;
  const replace:ClassCombatSelection={ability:'cast-spell',spellId:'mage-hand',castingClass:'bard',attackReplacement:{sequenceId:state(b).action!.id,index:0}};
  const replaced=await action(bard,replace);assert.equal(state(replaced.record).action!.cantripUsed,true);assert.equal(state(replaced.record).magic!.featureId,BATTLE_MAGIC);
  await action(bard,{...replace,attackReplacement:{sequenceId:state(b).action!.id,index:1}},400);
  const magic=state(replaced.record).magic!;
  const bonus:ClassCombatSelection={ability:'sequence-strike',source:'magic',sequenceId:magic.id,index:0,weaponId:'rapier',kind:'damage',options:{},hit:true,bonusAvailable:true,manual:[9]};
  const bonusDone=(await action(bard,bonus)).record;assert.equal(state(bonusDone).bonusUsed,true);await action(bard,bonus,400);
  await action(bard,{...bonus,source:'action',sequenceId:state(b).action!.id,index:1});assert.equal(state(await read(bard)).completedAction,true);
  const knight=await create([{class_id:'fighter',subclass_id:'eldritch-knight',level:7}],[WAR_MAGIC],['fire-bolt']);
  const k=(await action(knight,{ability:'cast-spell',spellId:'fire-bolt'})).record;assert.equal(state(k).magic!.featureId,WAR_MAGIC);
  const magicCopy=await(await req(`/characters/${knight}/copy`,'POST')).json();ids.push(magicCopy.id);assert.deepEqual(state(magicCopy).magic,state(k).magic);
  await runtime(knight,{type:'takeDamage',amount:40});await runtime(knight,{type:'heal',amount:10});assert.equal(state(await read(knight)).magic!.expired,true);
  await action(knight,{...bonus,sequenceId:state(k).magic!.id},400);
  const presetFighter=await create([{class_id:'fighter',level:5}],['extra-attack-1'],[]);
  const saved=readCombatState((await read(presetFighter)).combat_state_json);
  const preset={...newPreset(),name:'Flaming rapier',sourceType:'weapon' as const,sourceId:'rapier',parts:[{...newPreset().parts[0],id:'flame',name:'Flame',count:1,die:6,bonus:0,damageType:'fire' as const}]};
  saved.presets.push(preset);const put=await req(`/characters/${presetFighter}`,'PUT',{combat_state_json:JSON.stringify(saved)});assert.equal(put.status,200);
  const p=(await action(presetFighter,{ability:'start-attack-action',actionAvailable:true})).record;
  const presetStrike:ClassCombatSelection={ability:'sequence-strike',source:'action',sequenceId:state(p).action!.id,index:0,weaponId:'rapier',presetId:preset.id,options:{},kind:'attack',manual:[18]};
  await action(presetFighter,presetStrike);assert.equal(state(await read(presetFighter)).action!.strikes[0].presetId,preset.id);
  await action(presetFighter,{...presetStrike,presetId:undefined,kind:'damage',hit:true,manual:[8]},400);
  const extra=(await action(presetFighter,{...presetStrike,kind:'damage',hit:true,manual:[8,4]})).record;
  assert.equal(readCombatState(extra.combat_state_json).history[0].rows[1].total,4);
  console.log('Attack actions API: real class counts, per-strike replay/rollback, portable pending attacks, Surge/rest/incapacity, spell sources, replacement and bonus attacks passed');
} finally {for(const id of ids)await req(`/characters/${id}`,'DELETE');}
