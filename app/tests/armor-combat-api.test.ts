import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base=process.env.API_BASE!;if(!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated services');
const ids:number[]=[];
async function req(path:string,method='GET',body?:unknown){return fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});}
async function read(id:number){return (await req(`/characters/${id}`)).json();}
const state=(c:{combat_state_json:string})=>readCombatState(c.combat_state_json);
async function action(id:number,selection:ClassCombatSelection,status=200){
  const before=await read(id),command={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:before.revision,selection};
  const response=await req(`/characters/${id}/actions`,'POST',command);assert.equal(response.status,status,await response.clone().text());
  if(status!==200){const after=await read(id);for(const key of ['revision','combat_state_json','spell_slots_used_json','feature_resources_json','current_hp'])assert.deepEqual(after[key],before[key],key);}
  return {record:await response.json(),command};
}
async function runtime(id:number,body:unknown){const response=await req(`/characters/${id}/actions`,'POST',body);assert.equal(response.status,200,await response.clone().text());return response.json();}
async function create(extra={}){
  const response=await req('/characters','POST',{name:'Armor API',race_id:'human',class_id:'wizard',level:10,max_hp:30,current_hp:30,
    ability_scores_json:'{"str":14,"dex":14,"con":14,"int":18,"wis":12,"cha":12}',_classes:[{class_id:'wizard',level:10}],
    _inventory:[{equipment_id:'padded-armor',quantity:1,is_equipped:1},{equipment_id:'quarterstaff',quantity:1,is_equipped:1}],
    _spells:[{spell_id:'fire-bolt',spellcasting_source:'wizard',is_prepared:1},{spell_id:'magic-missile',spellcasting_source:'wizard',is_prepared:1}],...extra});
  assert.equal(response.status,201,await response.clone().text());const c=await response.json();ids.push(c.id);return c.id as number;
}
try {
  const id=await create(), first=await read(id);assert.equal(first.inventory[0].stealth_disadvantage,1);
  await action(id,{ability:'cast-spell',spellId:'fire-bolt'},400);
  await action(id,{ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:1},400);
  await action(id,{ability:'roll-ability-check',attribute:'dex',skill:'stealth',rolls:[18]},400);
  const check=await action(id,{ability:'roll-ability-check',attribute:'dex',skill:'stealth',rolls:[18,2]});assert.equal(state(check.record).history[0].total,4);
  const saved=await action(id,{ability:'roll-saving-throw',save:'dex',rolls:[18,2],dc:10});assert.equal(state(saved.record).history[0].total,4);assert.equal(state(saved.record).history[0].mode,'disadvantage');
  const replay=await req(`/characters/${id}/actions`,'POST',saved.command);assert.equal(replay.status,200);assert.equal((await replay.json()).revision,saved.record.revision);
  await action(id,{ability:'roll-saving-throw',save:'dex',saveMode:'advantage',rolls:[12]});
  const attack=await action(id,{ability:'weapon-roll',weaponId:'quarterstaff',kind:'attack',options:{}});assert.equal(state(attack.record).history[0].rows[0].dice.length,2);
  await runtime(id,{type:'updateInventory',itemId:first.inventory[0].id,isEquipped:false});
  const cast=await action(id,{ability:'cast-spell',spellId:'fire-bolt'}),castId=state(cast.record).classState.spellRolls.at(-1)!.cast.id;
  await runtime(id,{type:'updateInventory',itemId:first.inventory[0].id,isEquipped:true});
  await action(id,{ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:1},400);
  const hit=await action(id,{ability:'spell-roll-attack',castId,index:0,target:'Enemy',rolls:[14]});
  assert.equal(state(hit.record).classState.spellRolls.at(-1)!.instances[0].attack!.mode,'normal','mental spell attack retains its existing paid cast');
  await action(id,{ability:'spell-roll-outcome',castId,index:0,attackId:state(hit.record).classState.spellRolls.at(-1)!.instances[0].attack!.id,outcome:'hit'});
  await action(id,{ability:'spell-roll-damage',castId,index:0,rolls:[[4,5]]});
  const copyResponse=await req(`/characters/${id}/copy`,'POST');assert.equal(copyResponse.status,201);const copied=await copyResponse.json();ids.push(copied.id);
  const document=await (await req(`/characters/${id}/export`)).json(), importedResponse=await req('/characters/import','POST',document);assert.equal(importedResponse.status,201);const imported=await importedResponse.json();ids.push(imported.id);
  for(const child of [copied.id,imported.id]){await action(child,{ability:'cast-spell',spellId:'fire-bolt'},400);assert.equal(state(await read(child)).classState.spellRolls.at(-1)!.instances[0].damage!.total,9);}

  const fighter=await create({_classes:[{class_id:'wizard',level:1},{class_id:'fighter',level:9}],_features:[{feature_id:'indomitable-1-use',name:'Indomitable'}],_inventory:[{equipment_id:'plate-armor',quantity:1,is_equipped:1}]});
  await action(fighter,{ability:'indomitable',save:'dex',failedSave:true,roll:20},400);
  const reroll=await action(fighter,{ability:'indomitable',save:'dex',failedSave:true,roll:20,retainedRoll:2});assert.equal(state(reroll.record).history[0].total,4);
  const rerun=await req(`/characters/${fighter}/actions`,'POST',reroll.command);assert.equal(rerun.status,200);assert.equal((await rerun.json()).feature_resources_json,reroll.record.feature_resources_json);
  const monk=await create({class_id:'monk',level:14,_classes:[{class_id:'monk',level:14}],_features:[{feature_id:'diamond-soul',name:'Diamond Soul'},{feature_id:'ki',name:'Ki'},{feature_id:'patient-defense',name:'Patient Defense'}]});
  await action(monk,{ability:'diamond-soul',save:'str',failedSave:true,roll:19},400);
  const diamond=await action(monk,{ability:'diamond-soul',save:'str',failedSave:true,roll:19,retainedRoll:3});assert.deepEqual(state(diamond.record).history[0].rows[0].dice,[19,3]);assert.equal(JSON.parse(diamond.record.feature_resources_json)['rule:monk:ki'].used,1);

  await action(monk,{ability:'patient-defense'});
  await action(monk,{ability:'apply-self-effect',name:'Blindness',kind:'spell',conditions:['blinded']});
  const blindSave=await action(monk,{ability:'roll-saving-throw',save:'dex',visibleEffect:false,rolls:[12]});
  assert.equal(state(blindSave.record).history[0].mode,'normal','Unseen Dodge save advantage cancels untrained armor while blinded');
  await runtime(monk,{type:'updateInventory',itemId:(await read(monk)).inventory[0].id,isEquipped:false});
  await action(monk,{ability:'roll-saving-throw',save:'dex',visibleEffect:false,rolls:[18]},400);
  const dodgeSave=await action(monk,{ability:'roll-saving-throw',save:'dex',visibleEffect:false,rolls:[18,3]});
  assert.equal(state(dodgeSave.record).history[0].mode,'advantage');assert.equal(state(dodgeSave.record).history[0].total,25);
  assert.equal(JSON.parse(dodgeSave.record.feature_resources_json)['rule:monk:ki'].used,2,'Save rolls do not spend more ki');
  await action(monk,{ability:'apply-self-effect',name:'Grapple',kind:'other',conditions:['grappled']});
  const lostDodge=await action(monk,{ability:'roll-saving-throw',save:'dex',rolls:[12]});
  assert.equal(state(lostDodge.record).classState.monk.dodge,false);assert.equal(state(lostDodge.record).history[0].mode,'normal');

  const trained=await create({class_id:'fighter',_classes:[{class_id:'fighter',level:10}]});
  await action(trained,{ability:'roll-ability-check',attribute:'dex',skill:'stealth',rolls:[18,2]});
  const normal=await action(trained,{ability:'roll-saving-throw',save:'dex',rolls:[12]});assert.equal(state(normal.record).history[0].mode,'normal');
  console.log('Armor API passed: actual class proficiency and armor metadata, checks/attacks/saves, exact-once rerolls, casting rollback, paid damage after re-equipping and copy/import');
} finally {for(const id of ids.reverse()) await req(`/characters/${id}`,'DELETE');}
