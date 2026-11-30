import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import { FOE_SLAYER as FS,type FoeSlayerChoice } from '../shared/foe-slayer-state.js';
import { FAVORED_ENEMY_FEATURES as FEATURES } from '../shared/ranger-feature-choice.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  await assertHttpStatus(response, status);
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}

const choice:FoeSlayerChoice={source:'enemy',enemy:{target:'Dragon',type:'dragon',confirmed:true},beforeEffects:true};
const weapon=(kind:'attack'|'damage',extra={}):ClassCombatSelection=>({ability:'weapon-roll',weaponId:'rapier',kind,options:{},hit:true,context:{attackTarget:{target:'Dragon',creature:true}},...extra});
async function next(id:number){await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});}
async function put(id:number,patch:unknown){const before=await read(id),res=await req(`/characters/${id}`,'PUT',patch,before.revision);await assertHttpStatus(res, 200);return read(id);}
try{
 const created=await req('/characters','POST',{name:'Foe Slayer spell API acceptance',race_id:'human',class_id:'ranger',level:20,max_hp:100,current_hp:100,ability_scores_json:'{"str":18,"dex":14,"con":14,"int":12,"wis":18,"cha":12}',_classes:[{class_id:'ranger',level:20}],_features:[...FEATURES,FS,'tcoe2020--fighting-style-druidic-warrior'].map(feature_id=>({feature_id,name:feature_id})),_spells:[{spell_id:'thorn-whip',is_prepared:1,casting_origin:'feature',spellcasting_source:'ranger'}],_inventory:[{equipment_id:'rapier',quantity:1}]});assert.equal(created.status,201);const id=(await created.json()).id;ids.push(id);
 await action(id,{ability:'configure-favored-enemy',level:1,choice:{kind:'type',type:'dragon'},speaks:false});
 const cast=async()=>{const r=await action(id,{ability:'cast-spell',spellId:'thorn-whip'});return combat(r.record).classState.spellRolls.at(-1)!.cast.id;};
 const instance=(record:Parameters<typeof combat>[0],castId:string)=>combat(record).classState.spellRolls.find(s=>s.cast.id===castId)!.instances[0];
 const attack=async(castId:string)=>action(id,{ability:'spell-roll-attack',castId,index:0,target:'Dragon',rolls:[10]});
 const hit=async(castId:string)=>action(id,{ability:'spell-roll-outcome',castId,index:0,attackId:instance(await read(id),castId).attack!.id,outcome:'hit'});
 const damage=async(castId:string)=>action(id,{ability:'spell-roll-damage',castId,index:0,rolls:[[2,2,2,2]]});
 const first=await cast(),a=await attack(first),root=a.command.requestId;const before=await read(id);const boosted=await action(id,{ability:'foe-slayer-after',rollId:root,choice});
 assert.equal(instance(boosted.record,first).attack!.total,24);assert.equal(instance(boosted.record,first).attack!.id,boosted.command.requestId);assert.equal(combat(boosted.record).history.find(r=>r.id===root)!.total,20);
 for(const field of ['spell_slots_used_json','pact_slots_used','feature_resources_json'])assert.equal(boosted.record[field],before[field]);
 assert.equal((await req(`/characters/${id}/actions`,'POST',boosted.command)).status,200);assert.equal((await read(id)).revision,boosted.record.revision);
 await action(id,{ability:'spell-roll-outcome',castId:first,index:0,attackId:root,outcome:'hit'},400);await hit(first);await damage(first);await action(id,weapon('attack',{foeSlayer:choice,manual:[20]}),400);
 await next(id);const second=await cast();await attack(second);await hit(second);const d=await damage(second),damageId=d.command.requestId;
 const exported=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201);const copy=(await imported.json()).id;ids.push(copy);
 const modified=await action(copy,{ability:'foe-slayer-after',rollId:damageId,choice});const value=instance(modified.record,second).damage!;assert.equal(value.total,12);assert.equal(value.foeSlayer!.spell!.castId,second);assert.equal(value.foeSlayer!.spell!.index,0);assert.equal(value.revision,2);assert.equal(value.parts[0].type,'piercing');assert.deepEqual(value.parts[0].dice.map(d=>d.value),[2,2,2,2]);
 await action(copy,{ability:'spell-roll-applied',castId:second,index:0,damageId,expectedDamageRevision:1},400);await action(copy,{ability:'spell-roll-applied',castId:second,index:0,damageId,expectedDamageRevision:2});
 const saved=await read(copy),edited=combat(saved);const forged=edited.classState.spellRolls.find(s=>s.cast.id===second)!.instances[0];forged.damage!.total=900;forged.damage!.revision=1;forged.damage!.applied=false;forged.attack!.total=900;
 const protectedRecord=await put(copy,{combat_state_json:JSON.stringify(edited)});assert.equal(instance(protectedRecord,second).damage!.total,12);assert.equal(instance(protectedRecord,second).damage!.applied,true);assert.equal(instance(protectedRecord,second).damage!.revision,2);assert.equal(instance(protectedRecord,second).attack!.total,20);
 await action(copy,{ability:'close-spell-rolls',castId:second,resolvedOrCancelled:true});const reinserted=await put(copy,{combat_state_json:JSON.stringify(edited)});assert.ok(!combat(reinserted).classState.spellRolls.some(s=>s.cast.id===second));
 const applied=await action(id,{ability:'spell-roll-applied',castId:second,index:0,damageId,expectedDamageRevision:1});await action(id,{ability:'foe-slayer-after',rollId:damageId,choice},400);assert.equal(instance(applied.record,second).damage!.total,8);
 await next(id);const third=await cast();const pending=await attack(third);const rest=await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(rest.status,200);await action(id,{ability:'foe-slayer-after',rollId:pending.command.requestId,choice},400);
 console.log('PASS Foe Slayer spell API: synchronized attack identities and damage versions, no repeated spell costs, shared weapon use, atomic rejection/replay, portable pending damage, sheet tamper/closed cast protection, applied effects and rest');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
