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
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}

const choice:FoeSlayerChoice={source:'enemy',enemy:{target:'Dragon',type:'dragon',confirmed:true},beforeEffects:true};
const weapon=(kind:'attack'|'damage',extra={}):ClassCombatSelection=>({ability:'weapon-roll',weaponId:'rapier',kind,options:{},hit:true,context:{attackTarget:{target:'Dragon',creature:true}},...extra});
async function next(id:number){await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});}
async function put(id:number,patch:unknown){const before=await read(id),res=await req(`/characters/${id}`,'PUT',patch,before.revision);assert.equal(res.status,200,await res.clone().text());return read(id);}
try{
 const created=await req('/characters','POST',{name:'Foe Slayer API acceptance',race_id:'human',class_id:'ranger',level:20,max_hp:100,current_hp:100,ability_scores_json:'{"str":18,"dex":14,"con":14,"int":12,"wis":18,"cha":12}',_classes:[{class_id:'ranger',level:20}],_features:[...FEATURES,FS].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'rapier',quantity:1}]});assert.equal(created.status,201,await created.clone().text());const id=(await created.json()).id;ids.push(id);
 await action(id,{ability:'configure-favored-enemy',level:1,choice:{kind:'type',type:'dragon'},speaks:false});
 const first=await action(id,weapon('attack',{manual:[18]})),root=first.command.requestId;
 const boost=await action(id,{ability:'foe-slayer-after',rollId:root,choice});const adjusted=combat(boost.record).history[0];assert.equal(adjusted.total,22);assert.equal(adjusted.foeSlayer!.originalTotal,18);assert.equal(combat(boost.record).history.find(row=>row.id===root)!.total,18);
 assert.equal((await req(`/characters/${id}/actions`,'POST',boost.command)).status,200);assert.equal((await read(id)).revision,boost.record.revision);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{...boost.command,requestId:crypto.randomUUID()})).status,409);await action(id,{ability:'foe-slayer-after',rollId:root,choice},400);
 await action(id,weapon('damage',{attackId:root,foeSlayer:choice,manual:[12]}),400);await action(id,weapon('damage',{attackId:root,manual:[8]}));
 const edited=combat(await read(id));edited.classState.usedThisTurn=[];edited.classState.foeSlayerWindows[0].closed=false;edited.classState.foeSlayerWindows[0].adjustmentId=null;edited.classState.foeSlayerWindows[0].roll.total=999;edited.history.find(row=>row.id===adjusted.id)!.foeSlayer!.bonus=100;edited.history.find(row=>row.id===root)!.total=999;edited.history.find(row=>row.id===adjusted.id)!.total=888;
 const preserved=combat(await put(id,{combat_state_json:JSON.stringify(edited)}));assert.ok(preserved.classState.usedThisTurn.includes(FS));assert.equal(preserved.classState.foeSlayerWindows[0].roll.total,18);assert.equal(preserved.history.find(row=>row.id===adjusted.id)!.foeSlayer!.bonus,4);assert.equal(preserved.history.find(row=>row.id===root)!.total,18);assert.equal(preserved.history.find(row=>row.id===adjusted.id)!.total,22);
 await next(id);const damage=await action(id,weapon('damage',{manual:[8]}));
 const exported=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201,await imported.clone().text());const copy=(await imported.json()).id;ids.push(copy);
 const applied=await action(copy,{ability:'foe-slayer-after',rollId:damage.command.requestId,choice});assert.equal(combat(applied.record).history[0].total,12);assert.equal(combat(applied.record).history[0].rows[0].damageType,'piercing');
 await action(copy,weapon('attack',{foeSlayer:choice,manual:[18]}),400);
 const rest=await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(rest.status,200,await rest.clone().text());await action(id,{ability:'foe-slayer-after',rollId:damage.command.requestId,choice},400);
 await next(id);const beforeLongRest=await action(id,weapon('damage',{manual:[8]}));const longRest=await req(`/characters/${id}/actions`,'POST',{type:'longRest'});assert.equal(longRest.status,200);await action(id,{ability:'foe-slayer-after',rollId:beforeLongRest.command.requestId,choice},400);
 await next(id);const pre=await action(id,weapon('damage',{foeSlayer:choice,manual:[12],options:{critical:true}}));assert.equal(combat(pre.record).history[0].total,12);assert.equal(combat(pre.record).history[0].foeSlayer!.bonus,4);assert.equal(combat(pre.record).history[0].critical,true);
 await next(id);const pending=await action(id,weapon('damage',{manual:[8]}));await put(id,{_features:FEATURES.map(feature_id=>({feature_id,name:feature_id}))});await put(id,{_features:[...FEATURES,FS].map(feature_id=>({feature_id,name:feature_id}))});await action(id,{ability:'foe-slayer-after',rollId:pending.command.requestId,choice},400);
 await next(id);const close=await action(id,weapon('damage',{manual:[8]}));await action(id,{ability:'close-foe-slayer-roll',rollId:close.command.requestId,effectsApplied:true});await action(id,{ability:'foe-slayer-after',rollId:close.command.requestId,choice},400);
 console.log('PASS Foe Slayer weapon API: immutable before/after totals, turn cost, atomic failures, repeat/conflict, preserved sheet evidence, pending import/reload, rest/source closure and applied effects');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
