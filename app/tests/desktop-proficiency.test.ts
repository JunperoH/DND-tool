import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { WizardSnapshot } from '../src/stores/character-creation.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-proficiency-'));
const worker = spawn(process.execPath, ['--import', './tests/node-user-shim.mjs', '--import', 'tsx', './server/desktop.ts'], {
  env: { ...process.env, CHARACTERS_DB_PATH: join(directory, 'characters.db'), TSX_TSCONFIG_PATH: 'server/tsconfig.json' },
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
});
const closed = once(worker, 'close');
const responses = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
let serial = 0;

async function call(method: 'GET' | 'POST' | 'PUT', path: string, payload?: unknown, buildRevision?: number) {
  const id = ++serial;
  worker.stdin.write(`${JSON.stringify({id, method, path: `/api${path}`, body: payload, buildRevision})}\n`);
  const reply = await responses.next();
  assert.equal(reply.done, false, path);
  const response = JSON.parse(reply.value);
  assert.equal(response.id, id, path);
  return response;
}

try {
  const ready = await responses.next();
  assert.equal(JSON.parse(ready.value).ready, true);
  const opening = await call('GET', '/desktop/wizard');
  assert.equal(opening.status, 200);
  const ruleIndex = await call('GET', '/rules/reference?directory=1');
  assert.equal(ruleIndex.status, 200);
  const fireball = ruleIndex.body.find((row: {kind:string; id:string}) => row.kind === 'spell' && row.id === 'fireball');
  assert.equal(fireball.name_en,'Fireball');
  assert.match(fireball.sourceNameZh,/玩家手册/);
  assert.match(fireball.sourceNameEn,/Handbook/);
  const draft: WizardSnapshot = { ...opening.body.draft, characterName: '验收角色', raceId: 'human', backgroundId: 'criminal',
    classes: [{classId: 'rogue', level: 1}], baseAbilityScores: {str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13},
  };
  const early = await call('POST', '/desktop/wizard/options', draft);
  assert.equal(early.status, 200);
  const group = early.body.skillGroups.find((row: { classId: string; optionType: string }) => row.classId === 'rogue' && row.optionType === 'skill');
  assert.ok(group);
  draft.featureChoices[group.choiceId] = ['deception','acrobatics','perception','sleight-of-hand'].map(id => ({
    id, choiceId:group.choiceId, ownerType:'class', ownerId:group.ownerId,
    classId:'rogue', level:1, optionType:'skill', name_en:id, name_zh:null, metadata_json:null,
  }));

  const conflict = await call('POST', '/desktop/wizard/options', draft);
  assert.equal(conflict.status, 200);
  const [skill, tool] = conflict.body.proficiencyReplacements;
  assert.equal(skill.requiredCount, 1);
  assert.equal(skill.conflicts[0].id, 'deception');
  assert.equal(tool.requiredCount, 1);
  assert.equal(tool.conflicts[0].id, 'thieves-tools');
  assert.ok(!tool.candidateIds.includes('thieves-tools'));

  const blocked = await call('POST', '/desktop/wizard/payload', {draft});
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.error, /技能熟练替代/);
  const blockedEnglish = await call('POST', '/desktop/wizard/payload', {draft, language:'en'});
  assert.equal(blockedEnglish.status, 400);
  assert.match(blockedEnglish.body.error, /replacement skill proficiencies.*\(0\/1\)/);
  const initialDraft = structuredClone(draft);
  draft.featureChoices[skill.choiceId] = [skill.options.find((row: {id: string}) => row.id === 'athletics')];
  const withSkill = await call('POST','/desktop/wizard/options',draft);
  draft.featureChoices[tool.choiceId] = [tool.options.find((row: {id: string}) => row.id === 'disguise-kit')];
  draft.skillProficiencies = ['athletics','stealth','performance'];
  const withoutExpertise = await call('POST','/desktop/wizard/options',draft);
  assert.equal(withoutExpertise.body.skillStepReady,false);
  const [expertise] = withoutExpertise.body.expertiseGroups;
  assert.equal(expertise.classId,'rogue');
  assert.equal(expertise.maxPicks,2);
  assert.ok(!expertise.options.some((row: {id:string}) => row.id === 'disguise-kit'));
  draft.featureChoices[expertise.choiceId] = ['athletics','thieves-tools'].map(id =>
    expertise.options.find((row: {id:string}) => row.id === id));
  const singleExpertise = await call('POST','/desktop/wizard/options',{
    ...draft,featureChoices:{...draft.featureChoices,[expertise.choiceId]:draft.featureChoices[expertise.choiceId].slice(0,1)},
  });
  const complete = await call('POST','/desktop/wizard/options',draft);
  assert.equal(complete.body.skillStepReady,true);
  const payload = await call('POST', '/desktop/wizard/payload', {draft});
  assert.equal(payload.status, 200, JSON.stringify(payload.body));
  const englishPayload = await call('POST', '/desktop/wizard/payload', {draft, language:'en'});
  assert.equal(englishPayload.status, 200, JSON.stringify(englishPayload.body));
  assert.equal(englishPayload.body.skill_prof_json, payload.body.skill_prof_json);
  assert.deepEqual(englishPayload.body._rule_choices, payload.body._rule_choices);
  const emptySpells = await call('POST', '/desktop/wizard/payload', {
    language:'en', draft:{...draft, classes:[{classId:'wizard',level:1}], featureChoices:{},selectedSpells:[]},
  });
  assert.equal(emptySpells.status,400);
  assert.match(emptySpells.body.error, /Choose 3 cantrips\. You selected 0\./);
  const created = await call('POST', '/characters', payload.body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  const editing = await call('GET', `/desktop/wizard/${id}`);
  assert.equal(editing.status, 200);
  assert.equal(editing.body.draft.featureChoices[skill.choiceId][0].id, 'athletics');
  assert.equal(editing.body.draft.featureChoices[tool.choiceId][0].id, 'disguise-kit');
  assert.deepEqual(editing.body.draft.featureChoices[expertise.choiceId].map((row: {id:string}) => row.id), ['athletics','thieves-tools']);

  const advanced: WizardSnapshot = {...editing.body.draft, classes: [{...editing.body.draft.classes[0], level: 2}]};
  const advancement = await call('POST', '/desktop/wizard/payload', {draft: advanced, id});
  assert.equal(advancement.status, 200, JSON.stringify(advancement.body));
  const advancedRecord = await call('PUT', `/characters/${id}`, advancement.body, editing.body.buildRevision);
  assert.equal(advancedRecord.status, 200, JSON.stringify(advancedRecord.body));
  assert.equal(advancedRecord.body.level, 2);
  const review = await call('GET', `/desktop/wizard/${id}`);
  const afterLevel = await call('POST',`/desktop/wizard/options?id=${id}`,review.body.draft);
  assert.equal(review.body.draft.featureChoices[skill.choiceId][0].id, 'athletics');
  assert.equal(review.body.draft.featureChoices[tool.choiceId][0].id, 'disguise-kit');
  assert.deepEqual(review.body.draft.featureChoices[expertise.choiceId].map((row: {id:string}) => row.id), ['athletics','thieves-tools']);

  const changed: WizardSnapshot = {...review.body.draft, backgroundId: 'sage'};
  const afterOriginChange = await call('POST',`/desktop/wizard/options?id=${id}`,changed);
  assert.equal(afterOriginChange.body.skillStepReady,false);
  assert.equal(afterOriginChange.body.proficiencyChanges[skill.choiceId],null);
  assert.equal(afterOriginChange.body.proficiencyChanges[tool.choiceId],null);
  assert.deepEqual(afterOriginChange.body.proficiencyChanges[expertise.choiceId].map((row: {id:string}) => row.id), ['thieves-tools']);
  assert.ok(!afterOriginChange.body.proficientSkills.some((row: {id:string}) => row.id === 'stealth'));
  const edited = await call('POST', '/desktop/wizard/payload', {draft: changed, id});
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  const updated = await call('PUT', `/characters/${id}`, edited.body, review.body.buildRevision);
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  const level = await call('GET', `/desktop/wizard/${id}`);
  assert.equal(level.body.draft.featureChoices[skill.choiceId], undefined);
  assert.equal(level.body.draft.featureChoices[tool.choiceId], undefined);
  assert.ok(!level.body.draft.skillProficiencies.includes('athletics'));
  assert.deepEqual(level.body.draft.skillProficiencies,['performance']);
  assert.deepEqual(level.body.draft.featureChoices[expertise.choiceId].map((row: {id:string}) => row.id), ['thieves-tools']);
  assert.ok(!JSON.parse(updated.body.skill_prof_json).includes('stealth'));
  const combat = await call('GET', `/desktop/combat/${id}`);
  assert.equal(combat.status, 200, JSON.stringify(combat.body));
  assert.equal(combat.body.classActions.ownTurn, true);
  assert.ok(combat.body.actions.some((row: { classAbility: string; classId: string }) => row.classAbility === 'cunning-action' && row.classId === 'rogue'));
  const toolDraft: WizardSnapshot = {...opening.body.draft, raceId:'dwarf', subraceId:'hill-dwarf',
    backgroundId:'guild-artisan', classes:[{classId:'fighter',level:1}], featureChoices:{}};
  const toolRules = await call('POST','/desktop/wizard/options',toolDraft);
  const backgroundTool = toolRules.body.groups.find((row: {id:string}) => row.id === 'choice--creation--background--guild-artisan--tools');
  const dwarvenTool = toolRules.body.groups.find((row: {owner_id:string;choice_type:string}) => row.owner_id === 'tool-proficiency' && row.choice_type === 'Proficiency');
  assert.ok(backgroundTool && dwarvenTool);
  for (const tool of [backgroundTool,dwarvenTool]) {
    const smith = tool.options.find((row: {option_id:string}) => row.option_id === 'smiths-tools');
    assert.ok(smith);
    toolDraft.featureChoices[tool.id] = [{id:smith.option_id,choiceId:tool.id,ownerType:tool.owner_type,ownerId:tool.owner_id,
      optionType:smith.option_type,level:0,name_en:smith.name_en,name_zh:smith.name_zh,metadata_json:smith.metadata_json}];
  }
  const duplicateSmith = await call('POST','/desktop/wizard/options',toolDraft);
  assert.equal(duplicateSmith.body.proficiencyReplacements[1].conflicts[0].id,'smiths-tools');
  const spare = duplicateSmith.body.proficiencyReplacements[1].options.find((row: {id:string}) => row.id === 'vehicles-land');
  assert.ok(spare);
  toolDraft.featureChoices[tool.choiceId] = [spare];
  const differentBackground = await call('POST','/desktop/wizard/options',{...toolDraft,backgroundId:'sage'});
  assert.equal(differentBackground.body.proficiencyChanges[backgroundTool.id],null);
  assert.equal(differentBackground.body.proficiencyChanges[tool.choiceId],null);
  assert.equal(differentBackground.body.proficiencyReplacements[1].requiredCount,0);
  assert.ok(differentBackground.body.proficientTools.some((row: {id:string}) => row.id === 'smiths-tools'));
  const differentRace = await call('POST','/desktop/wizard/options',{...toolDraft,raceId:'human',subraceId:'',backgroundId:'sage'});
  assert.equal(differentRace.body.proficiencyChanges[dwarvenTool.id],null);
  assert.deepEqual(differentRace.body.proficientTools,[]);

  const beforeDruid = await call('POST','/desktop/wizard/options',{...opening.body.draft,raceId:'human',backgroundId:'hermit',
    classes:[{classId:'fighter',level:1},{classId:'druid',level:1}]});
  assert.equal(beforeDruid.body.proficiencyReplacements[1].requiredCount,0);
  const startsDruid = await call('POST','/desktop/wizard/options',{...opening.body.draft,raceId:'human',backgroundId:'hermit',
    classes:[{classId:'druid',level:1},{classId:'fighter',level:1}]});
  assert.equal(startsDruid.body.proficiencyReplacements[1].conflicts[0].id,'herbalism-kit');
  const shifted = await call('POST','/desktop/wizard/options',{...review.body.draft,
    classes:[{classId:'fighter',level:1},{classId:'rogue',level:2}]});
  assert.equal(shifted.body.proficiencyChanges[group.choiceId].length,1);
  const movedExpertise = shifted.body.expertiseGroups.find((row: {classId:string}) => row.classId === 'rogue');
  assert.notEqual(movedExpertise.choiceId,expertise.choiceId);
  assert.equal(shifted.body.proficiencyChanges[expertise.choiceId],null);
  assert.deepEqual(shifted.body.proficiencyChanges[movedExpertise.choiceId].map((row: {id:string}) => row.id),['athletics','thieves-tools']);

  const toolExpertise = 'artificer--tool-expertise--lvl6';
  const artificer = await call('POST','/characters',{
    name:'工具专精验收', race_id:'human', class_id:'artificer', level:7, max_hp:40, current_hp:40,
    ability_scores_json:JSON.stringify({str:10,dex:14,con:12,int:18,wis:10,cha:10}),
    _classes:[{class_id:'artificer',level:7}],
    _features:[{feature_id:toolExpertise,name:'工具专精'}],
    _inventory:['thieves-tools','lute','dagger'].map(equipment_id=>({equipment_id,quantity:1})),
  });
  assert.equal(artificer.status,201,JSON.stringify(artificer.body));
  const artificerPath = `/characters/${artificer.body.id}`;
  const combatPath = `/desktop/combat/${artificer.body.id}`;
  const checksBefore = await call('GET',combatPath);
  const preview = checksBefore.body.checks.toolCheck;
  assert.equal(preview.expertise,true);
  assert.equal(preview.options.length,2);
  assert.ok(checksBefore.body.actions.some((row: {sourceId:string})=>row.sourceId===toolExpertise));
  const thieves = preview.options.find((row: {itemKey:string})=>row.itemKey===artificer.body.inventory[0].instance_id);
  assert.equal(thieves.attributes.int.bonus,10);
  assert.equal(thieves.attributes.dex.bonus,8);
  assert.deepEqual(thieves.attributes.int.tool.expertiseSources,[toolExpertise]);
  assert.equal(preview.options.find((row: {itemKey:string})=>row.itemKey===artificer.body.inventory[1].instance_id).attributes.int.bonus,4);
  const runTool = (tool: {itemKey:string; usable:boolean}) => call('POST',`${artificerPath}/actions`,{
    type:'resolveClassAction',requestId:randomUUID(),expectedRevision:artificer.body.revision,
    selection:{ability:'roll-ability-check', attribute:'int', mode:'normal', tool, context:'拆除宝箱陷阱', rolls:[12]},
  });
  assert.equal((await runTool({itemKey:thieves.itemKey,usable:false})).status,400);
  assert.equal((await runTool({itemKey:artificer.body.inventory[2].instance_id,usable:true})).status,400);
  const rolledTool = await runTool({itemKey:thieves.itemKey,usable:true});
  assert.equal(rolledTool.status,200,JSON.stringify(rolledTool.body));
  const checksAfter = await call('GET',combatPath);
  const receipt = checksAfter.body.checks.records.at(-1);
  assert.equal(receipt.original.total,22);
  assert.equal(receipt.outcome,'pending');
  assert.deepEqual(receipt.tool,thieves.attributes.int.tool);
  assert.equal(checksAfter.body.history[0].tool.itemKey,thieves.itemKey);
  const removedTools = await call('PUT',artificerPath,{_inventory:[]});
  assert.equal(removedTools.status,200,JSON.stringify(removedTools.body));
  const afterRemoval = await call('GET',combatPath);
  assert.deepEqual(afterRemoval.body.checks.toolCheck.options,[]);
  assert.deepEqual(afterRemoval.body.checks.records.at(-1).tool,receipt.tool);
  if (process.env.DND_FLUTTER_PROFICIENCY_FIXTURE) {
    const toolPayload = await call('POST','/desktop/wizard/payload',{draft:{
      ...toolDraft, characterName:'验收矮人工匠', baseAbilityScores:draft.baseAbilityScores,
    }});
    assert.equal(toolPayload.status,200,JSON.stringify(toolPayload.body));
    writeFileSync(process.env.DND_FLUTTER_PROFICIENCY_FIXTURE, JSON.stringify({
      opening:{draft:initialDraft,catalogue:opening.body.catalogue},
      createPayload:payload.body,
      toolPayload:toolPayload.body, backgroundToolId:backgroundTool.id,
      toolCheck:{before:checksBefore.body.checks, after:checksAfter.body.checks, itemKey:thieves.itemKey},
      editing:review.body, levelOne:editing.body, savedId:id, skillId:skill.choiceId, toolId:tool.choiceId, expertiseId:expertise.choiceId,
      options:{initial:conflict.body, withSkill:withSkill.body, withoutExpertise:withoutExpertise.body,
        singleExpertise:singleExpertise.body, complete:complete.body, advanced:afterLevel.body, edited:afterOriginChange.body},
    }));
  }
  console.log('Desktop proficiency creation and migration, tool expertise preview and rolls, and durable tool evidence passed');
} finally {
  worker.stdin.end();
  await closed;
  rmSync(directory, { recursive: true, force: true });
}
