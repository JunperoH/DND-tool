import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { readCombatState } from '../shared/combat.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-rest-'));
const worker = spawn(process.execPath, ['--import', './tests/node-user-shim.mjs', '--import', 'tsx', './server/desktop.ts'], {
  env: {...process.env, CHARACTERS_DB_PATH: join(directory, 'characters.db'), TSX_TSCONFIG_PATH: 'server/tsconfig.json'},
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide:true,
});
const closed = once(worker, 'close');
const lines = createInterface({input:worker.stdout})[Symbol.asyncIterator]();
let serial = 0;
async function call(method: string, path: string, body?: unknown, status = 200) {
  const id = ++serial;
  worker.stdin.write(JSON.stringify({id, method, path:'/api' + path, body}) + '\n');
  const line = await lines.next();
  assert.equal(line.done,false);
  const response = JSON.parse(line.value!);
  assert.equal(response.id,id);
  assert.equal(response.status,status,path + ' ' + JSON.stringify(response.body));
  return response.body;
}
const read = (id: number) => call('GET',`/characters/${id}`);
const rest = async (id: number) => (await call('GET',`/desktop/combat/${id}`)).rest;
const send = (id: number, action: object, status = 200) => call('POST',`/characters/${id}/actions`,action,status);
async function versioned(id: number, action: object) {
  return {...action, expectedRevision:(await read(id)).revision, requestId:randomUUID()};
}
const combat = (record: {combat_state_json: string}) => readCombatState(record.combat_state_json);
const poolUsed = (plan: {current: {pools: {id: string; used: number}[]}}, id: string) =>
  plan.current.pools.find(row => row.id === id)!.used;

try {
  assert.equal(JSON.parse((await lines.next()).value!).ready,true);
  const bardWizard = {
    name:'休息验收',race_id:'human',class_id:'bard',level:6,max_hp:50,current_hp:23,
    ability_scores_json:'{"str":10,"dex":12,"con":14,"int":16,"wis":12,"cha":16}',
    combat_state_json:JSON.stringify({...readCombatState(undefined),turnMode:'tracked'}),
    _classes:[{class_id:'bard',level:3},{class_id:'wizard',level:3}],
    _features:['song-of-rest-d6','arcane-recovery'].map(feature_id => ({feature_id,name:feature_id})),
  };
  const first = await call('POST','/characters',bardWizard,201);
  const id = first.id;
  const starting = await rest(id);
  assert.equal(starting.revision,first.revision);
  assert.equal(starting.con,2);
  assert.equal(starting.song.die,6);
  assert.equal(starting.song.eligible,false);
  assert.equal(starting.arcane.budget,2);
  assert.equal(starting.budget,3);

  const die = await versioned(id,{type:'spendHitDie',classId:'bard',roll:4});
  const healed = await send(id,die);
  assert.equal(healed.current_hp,29);
  assert.equal((await send(id,die)).revision,healed.revision);
  const other = await versioned(id,{type:'spendHitDie',classId:'wizard',roll:1});
  await send(id,other);
  await send(id,{type:'spendSpellSlot',pool:'regular',level:1});
  await send(id,{type:'spendSpellSlot',pool:'regular',level:2});
  const short = await rest(id);
  assert.equal(short.song.eligible,false,'other activity closes the healing window');
  const lastDie = await versioned(id,{type:'spendHitDie',classId:'bard',roll:2});
  await send(id,lastDie);
  const shortReady = await rest(id);
  assert.equal(shortReady.song.eligible,true);
  assert.equal(shortReady.slots.find((slot: {id:string}) => slot.id === 'regular:2').labelEn, 'Regular');
  assert.equal(poolUsed(shortReady,'bard'),2);
  assert.equal(poolUsed(shortReady,'wizard'),1);
  const recover = await versioned(id,{type:'shortRest',songOfRest:{},arcaneRecovery:{
    studiedSpellbook:true,slots:[{pool:'regular',level:2,count:1}],
  }});
  const invalid = {...recover,requestId:randomUUID(),arcaneRecovery:{
    studiedSpellbook:true,slots:[{pool:'regular',level:1,count:1},{pool:'regular',level:2,count:1}],
  }};
  await send(id,invalid,400);
  assert.equal((await read(id)).revision,shortReady.revision);
  const rested = await send(id,recover);
  assert.equal((await send(id,recover)).revision,rested.revision);
  assert.equal(JSON.parse(rested.spell_slots_used_json)[1],0);
  assert.equal(JSON.parse(rested.spell_slots_used_json)[0],1);
  const song = combat(rested).history.find(row => row.nameEn.startsWith('Song of Rest'));
  assert.ok(song && song.total >= 1 && song.total <= 6);
  assert.equal(rested.current_hp,shortReady.hp + song.total);
  const shortDone = await rest(id);
  assert.equal(shortDone.song.eligible,false);
  assert.equal(shortDone.arcane.available,false);
  const reviewed = await call('GET', '/desktop/combat/' + id);
  assert.deepEqual(reviewed.classActions.wizardDay.recoveries[0].slots, [{pool:'regular',level:2,count:1}]);
  assert.match(shortDone.latestSong.summary,/休憩曲/);
  const saved = await send(id,await versioned(id,{type:'longRest',endConcentration:true,recoverHitDice:{bard:0,wizard:1}}));
  const longDone = await rest(id);
  assert.equal(saved.current_hp,50);
  assert.equal(poolUsed(longDone,'bard'),2);
  assert.equal(poolUsed(longDone,'wizard'),0);
  assert.equal(longDone.current.remaining,4);
  assert.equal(longDone.arcane.available,false);
  const newDay = await send(id, await versioned(id, {type:'resolveClassAction', selection:{
    ability:'wizard-new-day', expectedDay:reviewed.classActions.wizardDay.day, newDayStarted:true,
  }}));
  const nextDay = await rest(id);
  assert.equal(nextDay.arcane.available,true);
  assert.equal(nextDay.arcane.day,shortReady.arcane.day + 1);
  assert.equal(newDay.current_hp,saved.current_hp);
  assert.equal(newDay.spell_slots_used_json,saved.spell_slots_used_json);

  const old = await call('POST','/characters',{
    ...bardWizard,name:'旧档验收',hit_dice_used:3,
    hit_dice_pools_json:JSON.stringify({bard:{die:8,total:3,used:1},wizard:{die:6,total:3,used:0}}),
  },201);
  const legacy = await rest(old.id);
  assert.equal(legacy.current.unallocated,true);
  assert.equal(legacy.recovery.unallocated,true);
  await send(old.id,{type:'allocateHitDice',used:{bard:0,wizard:3}},400);
  await send(old.id,{type:'allocateHitDice',used:{bard:1,wizard:2}});
  const assigned = await rest(old.id);
  assert.equal(assigned.current.unallocated,false);
  assert.equal(assigned.current.used,3);
  assert.equal(poolUsed(assigned,'wizard'),2);
  if (process.env.DND_FLUTTER_REST_FIXTURE) {
    writeFileSync(process.env.DND_FLUTTER_REST_FIXTURE,JSON.stringify({
      starting, shortReady, shortDone, longDone, legacy, assigned,
    }));
  }
  console.log('PASS desktop rest: slot-level choices and Song of Rest commit together, replay protects dice and recovery, multiclass legacy allocation preserves spending');
} finally {
  worker.stdin.end();
  await closed;
  rmSync(directory,{recursive:true,force:true});
}
