import { FAVORED_ENEMY_FEATURES as FEATURES,FAVORED_FOE as FF,FAVORED_FOE_CHOICE } from '../shared/ranger-feature-choice.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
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

const config=(level:1|6|14,type:'dragon'|'undead'|'beast'='dragon'):ClassCombatSelection=>({ability:'configure-favored-enemy',level,choice:{kind:'type',type},speaks:false});
const track:ClassCombatSelection={ability:'roll-ability-check',attribute:'wis',skill:'survival',favoredEnemy:{target:'Dragon',type:'dragon',confirmed:true,purpose:'track'},rolls:[3,17],dc:15};
async function put(id:number,patch:unknown){const before=await read(id),res=await req(`/characters/${id}`,'PUT',patch,before.revision);assert.equal(res.status,200,await res.clone().text());return read(id);}
try{
 const response=await req('/characters','POST',{name:'Ranger enemy API acceptance',race_id:'human',background_id:'soldier',class_id:'ranger',level:1,max_hp:60,current_hp:60,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":14,"wis":18,"cha":12}',_classes:[{class_id:'ranger',level:1}],_features:FEATURES.map(feature_id=>({feature_id,name:feature_id}))});
 assert.equal(response.status,201,await response.clone().text());const id=(await response.json()).id;ids.push(id);
 await action(id,config(6),400);const configured=await action(id,config(1)),choiceId=configured.command.requestId;
 assert.equal(combat(configured.record).classState.rangerEnemies.choices[0].id,choiceId);
 assert.match(combat(configured.record).classState.events[0].summaryEn,/no resource spent/);
 assert.equal((await req(`/characters/${id}/actions`,'POST',configured.command)).status,200);assert.equal((await read(id)).revision,configured.record.revision);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{...configured.command,requestId:crypto.randomUUID()})).status,409);
 await action(id,{...track,rolls:[12]},400);const checked=await action(id,track);
 const check=combat(checked.record).classState.abilityChecks.at(-1)!;assert.equal(check.mode,'advantage');assert.equal(check.original.total,21);assert.equal(check.favoredEnemy!.choiceId,choiceId);
 const altered=combat(await read(id));altered.classState.rangerEnemies.choices[0].choice={kind:'type',type:'beast'};altered.classState.abilityChecks.at(-1)!.favoredEnemy!.target.type='beast';altered.history[0].favoredEnemy!.choiceId=crypto.randomUUID();
 const preserved=combat(await put(id,{combat_state_json:JSON.stringify(altered)}));assert.equal(preserved.classState.rangerEnemies.choices[0].choice.kind,'type');assert.deepEqual(preserved.classState.abilityChecks.at(-1)!.favoredEnemy,check.favoredEnemy);assert.equal(preserved.history[0].favoredEnemy!.choiceId,choiceId);
 await put(id,{level:14,_classes:[{class_id:'ranger',level:14}]});await action(id,config(6),400);
 const humanoids:ClassCombatSelection={ability:'configure-favored-enemy',level:6,choice:{kind:'humanoids',races:['Orc','Gnoll']},speaks:true,language:'Orc',languageSpokenByEnemy:true};
 await action(id,humanoids);assert.ok((await read(id)).derived.snapshot.languages.includes('Orc'));
 await action(id,config(14,'undead'));
 const recall:ClassCombatSelection={ability:'roll-ability-check',attribute:'int',skill:'history',favoredEnemy:{target:'Scout',type:'humanoid',race:'Orc',confirmed:true,purpose:'recall'},rolls:[1,16]};
 const recalled=await action(id,recall);assert.equal(combat(recalled.record).classState.abilityChecks.at(-1)!.original.total,18);
 await action(id,{...recall,favoredEnemy:{target:'Goblin',type:'humanoid',race:'Goblin',confirmed:true,purpose:'recall'}},400);
 const portable=await(await req(`/characters/${id}/export`)).json(),imported=await req('/characters/import','POST',portable);assert.equal(imported.status,201,await imported.clone().text());const copy=(await imported.json()).id;ids.push(copy);
 const saved=combat(await read(copy)).classState.rangerEnemies;
 for(const type of ['shortRest','longRest']){const rest=await req(`/characters/${copy}/actions`,'POST',{type});assert.equal(rest.status,200,await rest.clone().text());assert.deepEqual(combat(await read(copy)).classState.rangerEnemies,saved);}
 await action(copy,recall);await put(copy,{level:1,_classes:[{class_id:'ranger',level:1}]});await action(copy,recall,400);assert.ok(!(await read(copy)).derived.snapshot.languages.includes('Orc'));
 await action(copy,track);
 const ffChoice={choice_id:FAVORED_FOE_CHOICE,owner_type:'class_feature',owner_id:FF,option_type:'class_feature',option_id:FF,class_id:'ranger',level:1};
 await put(id,{_features:[...FEATURES,FF].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[ffChoice]});await action(id,track,400);await action(id,config(1),400);assert.ok(!(await read(id)).derived.snapshot.languages.includes('Orc'));
 assert.equal(combat(await read(id)).classState.abilityChecks.find(row=>row.id===check.id)!.original.total,21,'replacement does not rewrite history');
 console.log('PASS ranger enemy API: actual level gates, configure/check atomicity, replay/conflict, language derivation, type/race eligibility, immutable evidence, upgrade/downgrade, import/rest/reload and Favored Foe replacement');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
