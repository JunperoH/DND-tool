import {DRAGON_ANCESTORS,DRAGON_ANCESTOR_CHOICE,selectedDragonAncestor} from '../shared/dragon-ancestor.js';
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
async function create(level = 20, extra = {}) {
  const response = await req('/characters', 'POST', { name: 'Sorcerer API acceptance', race_id: 'human', class_id: 'sorcerer', level,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
    _classes: [{ class_id: 'sorcerer', level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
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
const interaction={target:'Ancient silver dragon',dragon:true as const};
const selection:ClassCombatSelection={ability:'roll-ability-check',attribute:'cha',skill:'persuasion',rolls:[10],dragonInteraction:interaction};
try{
 const options=await (await req(`/rule-choices/${DRAGON_ANCESTOR_CHOICE}/options`)).json();assert.equal(options.options.length,10);
 for(const [color,type] of Object.entries(DRAGON_ANCESTORS)){
  const optionId=`draconic--option--${color}-dragon`;
  assert.ok(options.options.some((o:{option_id:string})=>o.option_id===optionId));
  const choice={choice_id:DRAGON_ANCESTOR_CHOICE,option_type:'class_feature',option_id:optionId,owner_type:'class_feature',owner_id:'dragon-ancestor',class_id:'sorcerer',level:1};
  const chosen=await create(1,{subclass_id:'draconic',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:1}],_features:[{feature_id:'dragon-ancestor',name:'Dragon Ancestor'}],_rule_choices:[choice]});
  const record=await read(chosen);assert.deepEqual(selectedDragonAncestor(record),{id:optionId,color,type});
  assert.equal(selectedDragonAncestor({...record,ruleChoices:[]}),undefined);
  assert.equal(selectedDragonAncestor({...record,ruleChoices:[choice,{...choice,option_id:'draconic--option--white-dragon'}]}),undefined);
  for(const field of ['owner_id','class_id','option_type'])assert.equal(selectedDragonAncestor({...record,ruleChoices:[{...choice,[field]:'wrong'}]}),undefined);
  assert.equal(selectedDragonAncestor({...record,ruleChoices:[{...choice,option_id:`dragon-ancestor-${color}---${type}-damage`} ]})?.type,type);
  for(const copy of await portable(chosen))assert.deepEqual(selectedDragonAncestor(await read(copy)),selectedDragonAncestor(record));
 }
 const id=await create(5,{subclass_id:'draconic',skill_prof_json:'["persuasion"]',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:5}],_features:[...features,'dragon-ancestor'].map(feature_id=>({feature_id,name:feature_id}))});
 const before=await read(id);assert.ok(before.derived.snapshot.languages.includes('draconic'));
 const first=await action(id,selection);const check=latest(first.record);
 assert.equal(check.bonus,11);assert.equal(check.original.total,21);assert.deepEqual(check.dragonInteraction,{...interaction,bonus:3,proficient:true,alreadyDoubled:false});
 await action(id,{...selection,dragonInteraction:undefined});assert.equal(latest(await read(id)).bonus,8);
 await action(id,{...selection,skill:undefined});assert.equal(latest(await read(id)).bonus,5);
 await action(id,{...selection,skill:'deception'});assert.equal(latest(await read(id)).dragonInteraction!.bonus,0);
 await action(id,{...selection,attribute:'wis'},400);
 await action(id,{...selection,dragonInteraction:{...interaction,target:''}},400);
 for(const copy of await portable(id)){assert.deepEqual(combat(await read(copy)).classState.abilityChecks,combat(await read(id)).classState.abilityChecks);assert.ok((await read(copy)).derived.snapshot.languages.includes('draconic'));}
 await action(id,{...selection,dc:30,rolls:[2]});const failed=latest(await read(id));
 await action(id,{ability:'magical-guidance',checkId:failed.id,resultId:failed.original.id,dieIndex:0,stillResolving:true,roll:1});
 assert.equal(latest(await read(id)).guidance!.total,12);assert.equal(latest(await read(id)).dragonInteraction!.bonus,3);
 const other=await create(5,{subclass_id:'divine-soul',_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:5}],_features:[...features,'dragon-ancestor'].map(feature_id=>({feature_id,name:feature_id}))});
 assert.ok(!(await read(other)).derived.snapshot.languages.includes('draconic'));await action(other,selection,400);
 const expert=await create(8,{subclass_id:'draconic',skill_prof_json:'["persuasion"]',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:7},{class_id:'rogue',level:1}],_features:[...features,'dragon-ancestor','expertise'].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'rogue-expertise',option_type:'skill_expertise',option_id:'persuasion',owner_type:'class_feature',owner_id:'expertise'}]});
 const expertise=await read(expert);assert.ok(expertise.derived.snapshot.skillExpertise.includes('persuasion'));
 await action(expert,selection);assert.equal(latest(await read(expert)).bonus,11);assert.equal(latest(await read(expert)).dragonInteraction!.bonus,0);
 const tools=await create(5,{subclass_id:'draconic',tool_prof_json:'["lute"]',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:5}],_features:[...features,'dragon-ancestor'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'lute',quantity:1}]});
 const toolRecord=await read(tools);await action(tools,{...selection,skill:undefined,tool:{itemKey:toolRecord.inventory[0].instance_id,usable:true}});
 assert.equal(latest(await read(tools)).bonus,11);assert.equal(latest(await read(tools)).dragonInteraction!.bonus,3);
 const toolExpert=await create(11,{subclass_id:'draconic',tool_prof_json:'["lute"]',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:5},{class_id:'artificer',level:6}],_features:[...features,'dragon-ancestor','artificer--tool-expertise--lvl6'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'lute',quantity:1}]});
 const expertTool=await read(toolExpert);await action(toolExpert,{...selection,skill:undefined,tool:{itemKey:expertTool.inventory[0].instance_id,usable:true}});
 assert.equal(latest(await read(toolExpert)).bonus,13);assert.equal(latest(await read(toolExpert)).dragonInteraction!.bonus,0);
 await action(id,{...selection,dragonInteraction:{...interaction,target:'D'.repeat(100)}});const longName=combat(await read(id));assert.ok(longName.history[0].rows.some(row=>row.nameEn?.startsWith('Dragon Ancestor')));assert.equal(longName.history[0].rows.reduce((sum,row)=>sum+row.total,0),longName.history[0].total);
 console.log('PASS Dragon Ancestor: language, proficiency doubling, no untrained bonus, expertise nonstacking, source and CHA gates, rollback, guidance and portable evidence');
}finally{for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
