import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { clericFeatures, CHANNEL_RESOURCE, type ClericAbility } from '../shared/cleric-combat.js';
const base=process.env.API_BASE!;
if(!base || /:3001\//.test(base))throw Error('Use the isolated test stack');
const ids:number[]=[];
async function req(path:string,method='GET',body?:unknown,revision?:number) {
  return fetch(base+path,{method,headers:{'Content-Type':'application/json',...(revision?{'If-Match':String(revision)}:{})},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(path, method, body))});
}
async function read(id:number){return (await req(`/characters/${id}`)).json();}
const combat=(record:{combat_state_json:string})=>readCombatState(record.combat_state_json);
const state=(record:{combat_state_json:string})=>combat(record).classState.cleric;
const used=(record:{feature_resources_json:string})=>JSON.parse(record.feature_resources_json)[CHANNEL_RESOURCE]?.used??0;
async function action(id:number,selection:ClassCombatSelection,status=200) {
  const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()};
  const result=await req(`/characters/${id}/actions`,'POST',command);assert.equal(result.status,status,await result.clone().text());
  if(status!==200){const after=await read(id);for(const field of ['revision','combat_state_json','current_hp','feature_resources_json','spell_slots_used_json'])assert.equal(after[field],before[field]);}
  return {record:await result.json(),command};
}
async function runtime(id:number,body:unknown){const r=await req(`/characters/${id}/actions`,'POST',body);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function create(level:number,subclass:string,abilities:ClericAbility[],paladin=0){
  const classes=[{class_id:'cleric',subclass_id:subclass,level},...(paladin?[{class_id:'paladin',subclass_id:'devotion',level:paladin}]:[])];
  const r=await req('/characters','POST',{name:'Cleric API acceptance',race_id:'human',class_id:'cleric',level:level+paladin,max_hp:40,current_hp:10,
    ability_scores_json:'{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',_classes:classes,
    _features:['channel-divinity-1-rest',...abilities.map((key)=>clericFeatures[key]),...(level>=5?['destroy-undead-cr-1-2-or-below']:[])].map((feature_id)=>({feature_id,name:feature_id}))});
  assert.equal(r.status,201,await r.clone().text());const c=await r.json();ids.push(c.id);return c.id as number;
}
try {
  const life=await create(6,'life',['turn-undead','preserve-life'],4);
  const original=await read(life);assert.equal(JSON.parse(original.feature_resources_json)[CHANNEL_RESOURCE].max,2);
  const started=await action(life,{ability:'turn-undead',eligibleTargets:true,targets:[{name:'Skeleton',creature:'undead',cr:0.25},{name:'Unknown',creature:'undead'}]});
  const area=state(started.record).areas[0];assert.equal(used(started.record),1);assert.equal(area.dc,16);
  const repeat=await req(`/characters/${life}/actions`,'POST',started.command);assert.equal(repeat.status,200);assert.equal(used(await repeat.json()),1);
  const copy=await(await req(`/characters/${life}/copy`,'POST')).json();ids.push(copy.id);
  const portable=await(await req(`/characters/${life}/export`)).json(),imported=await(await req('/characters/import','POST',portable)).json();ids.push(imported.id);
  assert.deepEqual(state(copy),state(started.record));assert.deepEqual(state(imported),state(started.record));
  const edited=await req(`/characters/${life}`,'PUT',{ability_scores_json:'{"str":14,"dex":12,"con":14,"int":10,"wis":20,"cha":14}'},started.record.revision);assert.equal(edited.status,200);
  const stale=await req(`/characters/${life}/actions`,'POST',{...started.command,requestId:crypto.randomUUID()});assert.equal(stale.status,409);
  const passed=(await action(life,{ability:'channel-save',effectId:area.id,index:0,result:'roll',bonus:0,rolls:[16]})).record;
  assert.equal(state(passed).areas[0].targets[0].save,'passed','use the save DC from activation, not a later ability edit');
  await action(life,{ability:'channel-save',effectId:area.id,index:0,result:'failed'},400);
  await action(life,{ability:'channel-save',effectId:area.id,index:1,result:'failed'});
  const destroyed=(await action(life,{ability:'channel-target-cr',effectId:area.id,index:1,cr:0.5})).record;assert.equal(state(destroyed).areas[0].targets[1].outcome,'destroyed');
  await action(life,{ability:'preserve-life',eligibleTargets:true,targets:[{name:'Self',self:true,amount:8},{name:'Ally',amount:10,hp:15,maxHp:30}]},400);
  const healed=await action(life,{ability:'preserve-life',eligibleTargets:true,targets:[{name:'Self',self:true,amount:8},{name:'Ally',amount:10,hp:0,maxHp:30}]});
  assert.equal(healed.record.current_hp,18);assert.equal(used(healed.record),2);
  const replay=await req(`/characters/${life}/actions`,'POST',healed.command);assert.equal(replay.status,200);assert.equal((await replay.json()).current_hp,18);
  await action(life,{ability:'preserve-life',eligibleTargets:true,targets:[{name:'Ally',amount:1,hp:0,maxHp:30}]},400);
  const rested=await runtime(life,{type:'shortRest'});assert.equal(used(rested),0);assert.ok(state(rested).healing.some((record)=>record.targets.some((target)=>!target.applied)),'pending external healing remains available after rest');
  await action(life,{ability:'channel-healing-applied',effectId:state(healed.record).healing[0].id,index:1});
  assert.equal(state(await read(life)).healing.length,0);

  const light=await create(2,'light',['radiance-dawn']);
  const dawn=(await action(light,{ability:'radiance-dawn',eligibleTargets:true,targets:[{name:'A'},{name:'B'}],rolls:[10,9]})).record;
  const dawnId=state(dawn).areas[0].id;assert.equal(combat(dawn).history[0].total,21);
  const a=(await action(light,{ability:'channel-save',effectId:dawnId,index:0,result:'passed',damageModifier:'resistant'})).record;assert.equal(state(a).areas[0].targets[0].damage,5);
  await runtime(light,{type:'takeDamage',amount:10});
  const b=(await action(light,{ability:'channel-save',effectId:dawnId,index:1,result:'failed'})).record;assert.equal(state(b).areas[0].targets[1].damage,21);assert.equal(b.current_hp,0);
  await action(light,{ability:'radiance-dawn',eligibleTargets:true,targets:[]},400);
  const order=await create(2,'order',['orders-demand']);
  const demand=(await action(order,{ability:'orders-demand',eligibleTargets:true,targets:[{name:'Guard'}]})).record;
  const effectId=state(demand).areas[0].id;await action(order,{ability:'channel-save',effectId,index:0,result:'failed',dropHeld:true});
  await runtime(order,{type:'takeDamage',amount:10});assert.equal(state(await read(order)).areas[0].targets[0].outcome,'charmed');
  await action(order,{ability:'next-turn'});await action(order,{ability:'start-own-turn'});assert.equal(state(await read(order)).areas[0].targets[0].outcome,'charmed');
  await action(order,{ability:'next-turn'});assert.equal(state(await read(order)).areas[0].targets[0].outcome,'ended');

  const divine=await create(10,'life',['divine-intervention']);
  await action(divine,{ability:'divine-intervention',request:'Aid',roll:0},400);
  const failure=(await action(divine,{ability:'divine-intervention',request:'Aid',roll:100})).record;assert.equal(state(failure).intervention.waitForRest,true);assert.equal(used(failure),0);
  await runtime(divine,{type:'shortRest'});await action(divine,{ability:'divine-intervention',request:'Again',roll:1},400);
  await runtime(divine,{type:'longRest'});
  const success=(await action(divine,{ability:'divine-intervention',request:'Lift the curse',roll:1})).record;assert.equal(state(success).intervention.secondsLeft,604800);
  await action(divine,{ability:'intervention-ruling',attemptId:state(success).intervention.attempt!.id,ruling:'The curse ends'});
  for(let i=0;i<7;i++)await runtime(divine,{type:'longRest'});
  const waiting=await read(divine);assert.equal(state(waiting).intervention.secondsLeft,403200,'seven eight-hour rests do not mean seven days');
  await action(divine,{ability:'divine-intervention',request:'Too soon',roll:1},400);
  const divineCopy=await(await req(`/characters/${divine}/copy`,'POST')).json();ids.push(divineCopy.id);assert.deepEqual(state(divineCopy).intervention,state(waiting).intervention);
  await action(divine,{ability:'cleric-time',minutes:6720});await action(divine,{ability:'divine-intervention',request:'After seven days',roll:1});
  const high=await create(20,'life',['divine-intervention']);const automatic=(await action(high,{ability:'divine-intervention',request:'Aid'})).record;assert.equal(state(automatic).intervention.attempt!.roll,null);assert.equal(state(automatic).intervention.attempt!.success,true);
  console.log('Cleric API: shared multiclass pool, snapshot saves, atomic healing/replay, portable effects, incapacity, correct rest recovery and seven-day intervention cooldown passed');
} finally {for(const id of ids)await req(`/characters/${id}`,'DELETE');}
