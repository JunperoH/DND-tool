import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { ADEPT_CHOICE } from '../shared/metamagic-points.js';
import type { FeatureChoice, WizardSnapshot } from '../src/lib/wizard-snapshot.js';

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
  assert.deepEqual(opening.body.draft.enabledExpansionSources, opening.body.catalogue.sources.map((row: {id:string}) => row.id));
  const scag = opening.body.catalogue.sources.find((row: {id:string}) => row.id === 'scag2015');
  assert.equal(scag.shortName, 'SCAG');
  assert.match(scag.summaryEn, /subraces/);
  assert.ok(opening.body.draft.enabledExpansionSources.includes(scag.id));
  const backgroundLanguages = opening.body.catalogue.backgroundLanguages as Array<{id:string}>;
  assert.ok(backgroundLanguages.some(row => row.id === 'elvish'));
  const equipmentCatalogue = await call('GET', '/desktop/wizard/equipment');
  assert.equal(equipmentCatalogue.status, 200);
  assert.equal(equipmentCatalogue.body.budgetCp, 10000);
  const focus = equipmentCatalogue.body.packageCategories.find((row: {id:string}) => row.id === 'arcane-foci');
  assert.ok(focus.itemIds.includes('crystal'));
  assert.ok(!focus.itemIds.includes('dagger'));
  const armors = equipmentCatalogue.body.shoppingCategories.find((row: {id:string}) => row.id === 'armor');
  assert.ok(armors.itemIds.includes('leather-armor'));
  assert.ok(!armors.itemIds.includes('dagger'));
  const empty = await call('POST', '/desktop/wizard/options', opening.body.draft);
  assert.match(empty.body.stepIssues[1].en, /Choose a race/);
  assert.match(empty.body.stepIssues[2].en, /Choose at least one class/);
  assert.match(empty.body.stepIssues[4].en, /27 point-buy points/);
  const ruleIndex = await call('GET', '/rules/reference?directory=1');
  assert.equal(ruleIndex.status, 200);
  const fireball = ruleIndex.body.find((row: {kind:string; id:string}) => row.kind === 'spell' && row.id === 'fireball');
  assert.equal(fireball.name_en,'Fireball');
  assert.match(fireball.sourceNameZh,/玩家手册/);
  assert.match(fireball.sourceNameEn,/Handbook/);
  const draft: WizardSnapshot = { ...opening.body.draft, equipmentMode: 'free', characterName: '验收角色', raceId: 'human', backgroundId: 'criminal',
    enabledExpansionSources: opening.body.draft.enabledExpansionSources.filter((id: string) => id !== 'scag2015'),
    classes: [{classId: 'rogue', level: 1}], baseAbilityScores: {str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13},
  };
  const early = await call('POST', '/desktop/wizard/options', draft);
  assert.equal(early.status, 200);
  assert.match(early.body.stepIssues[1].en, /\(0\/1\)/);
  assert.match(early.body.stepIssues[3].en, /\(0\/1\)/);
  assert.equal(early.body.stepIssues[2], undefined);
  for (const selected of early.body.groups.filter((row: {wizardStep: number}) => [1, 3].includes(row.wizardStep))) {
    draft.featureChoices[selected.id] = selected.options.slice(0, selected.choose_count).map((option: {option_id: string; option_type: string; name_en: string; name_zh: string | null}) => ({
      id: option.option_id, choiceId: selected.id, ownerType: selected.owner_type, ownerId: selected.owner_id,
      optionType: option.option_type, name_en: option.name_en, name_zh: option.name_zh, level: 0, metadata_json: null,
    }));
  }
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
  const overview = complete.body.skillOverview;
  assert.equal(overview.bonus,2);
  assert.equal(overview.rows.length,18);
  const allSkills = new Map<string,{state:string; abilityId:string; contribution:number; sourceIds:string[]; automatic:boolean}>(
    overview.rows.map((row: {id:string}) => [row.id,row]));
  assert.deepEqual({state:allSkills.get('athletics')?.state,contribution:allSkills.get('athletics')?.contribution},
    {state:'expertise',contribution:4});
  assert.ok(allSkills.get('athletics')?.sourceIds.includes('replacement:skill'));
  assert.ok(allSkills.get('athletics')?.sourceIds.includes('expertise:rogue:1'));
  assert.ok(allSkills.get('deception')?.automatic);
  assert.ok(allSkills.get('deception')?.sourceIds.includes('background:criminal'));
  assert.equal(allSkills.get('deception')?.contribution,2);
  assert.equal(allSkills.get('nature')?.state,'none');
  assert.equal(allSkills.get('nature')?.abilityId,'int');
  assert.deepEqual(complete.body.stepIssues, {});
  const noPackage = await call('POST', '/desktop/wizard/options', {...draft,equipmentMode:'package'});
  assert.match(noPackage.body.stepIssues[9].en, /starting equipment package/);
  const packageDraft = {...draft, equipmentMode:'package', nativeEquipmentChoices:{0:{option:0},1:{option:0},2:{option:0}}};
  const packageOptions = await call('POST', '/desktop/wizard/options', packageDraft);
  assert.equal(packageOptions.body.stepIssues[9], undefined);
  const packagePayload = await call('POST','/desktop/wizard/payload',{draft:packageDraft});
  assert.equal(packagePayload.status, 200, JSON.stringify(packagePayload.body));
  assert.ok(packagePayload.body._inventory.some((row: {equipment_id: string}) => row.equipment_id === 'rapier'));
  assert.equal(packagePayload.body.gold, 15, 'the Criminal background equipment package includes its purse');
  const combinedName = '👩‍💻'.repeat(41);
  const namedPayload = await call('POST', '/desktop/wizard/payload', {draft:{...packageDraft, characterName: combinedName, playerName: combinedName}});
  assert.equal(namedPayload.status, 200, JSON.stringify(namedPayload.body));
  assert.equal(namedPayload.body.name, combinedName);
  assert.equal(namedPayload.body.player_name, combinedName);

  const limitName = '👩‍💻'.repeat(200);
  const limitRecord = await call('POST', '/characters', {...namedPayload.body, name: limitName});
  assert.equal(limitRecord.status, 201);
  const copied = await call('POST', `/characters/${limitRecord.body.id}/copy`, {});
  assert.equal(copied.status, 201);
  assert.equal(copied.body.name, '👩‍💻'.repeat(196) + '（副本）');
  assert.equal(JSON.parse(copied.body.input_json).characterName, copied.body.name);
  const exportedCopy = await call('GET', `/characters/${copied.body.id}/export`);
  assert.equal((await call('POST', '/characters/import', exportedCopy.body)).status, 201);
  const legacyCopy = {...exportedCopy.body, character:{...exportedCopy.body.character, name: limitName + '（副本）'}};
  const restoredCopy = await call('POST', '/characters/import', legacyCopy);
  assert.equal(restoredCopy.status, 201);
  assert.equal(restoredCopy.body.name, copied.body.name);

  const portrait = `data:image/png;base64,${'A'.repeat(1_100_000)}`;
  const notes = '笔'.repeat(375_000);
  const copyRoute = `/characters/${copied.body.id}`;
  assert.equal((await call('PUT', copyRoute, {portrait_data_url: portrait})).status, 200);
  assert.equal((await call('PUT', copyRoute, {notes})).status, 200);
  const fullExport = await call('GET', `${copyRoute}/export`);
  assert.equal(fullExport.status, 200);
  assert.ok(Buffer.byteLength(JSON.stringify(fullExport.body)) > 2 * 1024 * 1024);
  const fullCopy = await call('POST', '/characters/import', fullExport.body);
  assert.equal(fullCopy.status, 201);
  assert.equal(fullCopy.body.notes, notes);
  assert.equal(fullCopy.body.portrait_data_url, portrait);
  const manualLoadout = {...packageDraft, inventory:[
    {equipmentId:'leather-armor',quantity:1,isEquipped:false},
    {equipmentId:'rapier',quantity:1,isEquipped:true},
  ]};
  const manualPayload = await call('POST','/desktop/wizard/payload',{draft:manualLoadout});
  assert.equal(manualPayload.status, 200, JSON.stringify(manualPayload.body));
  for (const [id, equipped] of [['leather-armor',0],['rapier',1]] as const) {
    assert.equal(manualPayload.body._inventory.find((row: {equipment_id:string}) => row.equipment_id === id)?.is_equipped, equipped, id);
  }
  function sameCombatValues(preview: { computed: Record<string, unknown> }, saved: {computed_snapshot_json: string}) {
    assert.deepEqual({...preview.computed, generatedAt:null}, {...JSON.parse(saved.computed_snapshot_json), generatedAt:null});
  }
  assert.equal(complete.body.review, undefined);
  const packageReview = await call('POST','/desktop/wizard/options?review=1', {...packageDraft,characterName:''});
  assert.equal(packageReview.status, 200, JSON.stringify(packageReview.body));
  assert.deepEqual(packageReview.body.stepIssues, {});
  sameCombatValues(packageReview.body.review, packagePayload.body);
  assert.equal(packageReview.body.review.equipmentCount, packagePayload.body._inventory.length);
  assert.deepEqual(packageReview.body.review.currency, {gold:15,silver:0,copper:0});
  assert.ok(packageReview.body.review.computed.weaponAttacks.some((row: {equipmentId:string}) => row.equipmentId === 'rapier'));
  const preparedForReview: WizardSnapshot = {...draft, inventory:[
    {equipmentId:'leather-armor',quantity:1,isEquipped:true},
    {equipmentId:'dagger',quantity:2,isEquipped:true},
  ]};
  const freeReview = await call('POST','/desktop/wizard/options?review=1', preparedForReview);
  assert.equal(freeReview.status, 200, JSON.stringify(freeReview.body));
  const freePayload = await call('POST','/desktop/wizard/payload',{draft:preparedForReview,id:null});
  assert.equal(freePayload.status, 200, JSON.stringify(freePayload.body));
  sameCombatValues(freeReview.body.review, freePayload.body);
  assert.equal(freeReview.body.review.computed.armorClass, 14);
  assert.equal(freeReview.body.review.equipmentQuantity, 3);
  assert.deepEqual(freeReview.body.review.currency, {gold:86,silver:0,copper:0});
  const weapon = freeReview.body.review.computed.weaponAttacks.find((row: {equipmentId:string}) => row.equipmentId === 'dagger');
  assert.equal(weapon.attackBonus, 5);
  assert.equal(weapon.damageDice, '1d4');
  assert.equal(weapon.damageBonus, 3);
  const ancestryChoice = Object.entries(preparedForReview.featureChoices)
    .find(([, picks]) => picks.some(pick => pick.ownerType === 'race'));
  assert.ok(ancestryChoice);
  const [ancestryChoiceId, ancestryPicks] = ancestryChoice;
  const nativeAncestryChoices = {...preparedForReview.featureChoices,
    [ancestryChoiceId]:ancestryPicks.map(pick => ({...pick, classId:null}))};
  const recoveredDrafts = [];
  for (const savedDraft of [
    {...preparedForReview, featureChoices:nativeAncestryChoices},
    {...preparedForReview, classes:preparedForReview.classes.map(cls => ({...cls, subclassId:null}))},
  ]) {
    const nativeOptions = await call('POST', '/desktop/wizard/options?review=1', savedDraft);
    assert.equal(nativeOptions.status, 200, JSON.stringify(nativeOptions.body));
    assert.deepEqual(nativeOptions.body.stepIssues, {});
    const nativePayload = await call('POST', '/desktop/wizard/payload', {draft:savedDraft});
    assert.equal(nativePayload.status, 200, JSON.stringify(nativePayload.body));
    recoveredDrafts.push(await call('POST', '/characters', nativePayload.body));
  }
  assert.deepEqual(recoveredDrafts.map(reply => reply.status), [201, 201], JSON.stringify(
    recoveredDrafts.filter(reply => reply.status !== 201).map(reply => reply.body)));
  const expectedSnapshot = JSON.parse(freePayload.body.input_json) as WizardSnapshot;
  for (const nativeSave of recoveredDrafts) {
    const savedSnapshot = JSON.parse(nativeSave.body.input_json) as WizardSnapshot;
    assert.deepEqual(savedSnapshot.classes, expectedSnapshot.classes);
    assert.deepEqual(savedSnapshot.featureChoices[ancestryChoiceId], expectedSnapshot.featureChoices[ancestryChoiceId]);
  }
  const longName = '👨‍👩‍👧‍👦'.repeat(201);
  for (const [field, message] of [
    ['characterName', 'The character name is too long. Shorten it before saving.'],
    ['playerName', 'The player name is too long. Shorten it before saving.'],
  ] as const) {
    const invalidName = await call('POST', '/desktop/wizard/payload', {
      draft: {...preparedForReview, [field]:longName}, language:'en',
    });
    assert.equal(invalidName.status, 400, field);
    assert.equal(invalidName.body.error, message);
  }
  const unresolvedReviewDraft = {...preparedForReview, classes:[{classId:'wizard',level:1}], selectedSpells:[]};
  const unresolvedReview = await call('POST','/desktop/wizard/options?review=1', unresolvedReviewDraft);
  assert.equal(unresolvedReview.status, 200, JSON.stringify(unresolvedReview.body));
  assert.match(unresolvedReview.body.stepIssues[8].en, /Choose 3 cantrips/);
  assert.ok(unresolvedReview.body.review.computed.maxHp > 0);
  const wizardIssues = await call('POST','/desktop/wizard/options',{...draft,classes:[{classId:'wizard',level:1}],selectedSpells:[]});
  assert.match(wizardIssues.body.stepIssues[8].en, /Choose 3 cantrips\. You selected 0\./);
  const apprentice = await call('POST','/desktop/wizard/options',{...draft,classes:[{classId:'artificer',level:2}],selectedSpells:[]});
  assert.ok(apprentice.body.groups.some((row: {owner_id: string}) => row.owner_id === 'artificer--infuse-item--lvl2'));
  assert.ok(apprentice.body.groups.every((row: {classId?: string;level: number}) => row.classId !== 'artificer' || row.level <= 2));
  const payload = await call('POST', '/desktop/wizard/payload', {draft});
  assert.equal(payload.status, 200, JSON.stringify(payload.body));
  const missingEdit = await call('POST', '/desktop/wizard/payload', {draft, id:999999, language:'zh'});
  assert.equal(missingEdit.status, 400);
  assert.equal(missingEdit.body.error, '找不到角色');
  const englishPayload = await call('POST', '/desktop/wizard/payload', {draft, language:'en'});
  assert.equal(englishPayload.status, 200, JSON.stringify(englishPayload.body));
  assert.equal(englishPayload.body.skill_prof_json, payload.body.skill_prof_json);
  assert.deepEqual(englishPayload.body._rule_choices, payload.body._rule_choices);
  const emptySpells = await call('POST', '/desktop/wizard/payload', {
    language:'en', draft:{...draft, classes:[{classId:'wizard',level:1}], featureChoices:{},selectedSpells:[]},
  });
  assert.equal(emptySpells.status,400);
  assert.match(emptySpells.body.error, /Choose 3 cantrips\. You selected 0\./);
  const created = await call('POST', '/characters', freePayload.body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  const abilityHistory = await call('GET', `/desktop/profile/${id}/ability-history`);
  assert.equal(abilityHistory.status, 200, JSON.stringify(abilityHistory.body));
  assert.equal(abilityHistory.body.initial.dex, 15);
  assert.equal(abilityHistory.body.changes[0].kind, 'ancestry');
  assert.equal(abilityHistory.body.changes[0].amounts.dex, 1);
  assert.equal(abilityHistory.body.calculated.dex, 16);
  const editing = await call('GET', `/desktop/wizard/${id}`);
  assert.equal(editing.status, 200);
  assert.equal(editing.body.draft.featureChoices[skill.choiceId][0].id, 'athletics');
  assert.equal(editing.body.draft.featureChoices[tool.choiceId][0].id, 'disguise-kit');
  assert.deepEqual(editing.body.draft.featureChoices[expertise.choiceId].map((row: {id:string}) => row.id), ['athletics','thieves-tools']);

  const advanced: WizardSnapshot = {...editing.body.draft, classes: [{...editing.body.draft.classes[0], level: 2}]};
  const advancement = await call('POST', '/desktop/wizard/payload', {draft: advanced, id});
  assert.equal(advancement.status, 200, JSON.stringify(advancement.body));
  const beforeAdvanceReview = await call('GET', `/characters/${id}`);
  const advanceReview = await call('POST', `/desktop/wizard/options?id=${id}&review=1`, {...advanced,inventory:[]});
  assert.equal(advanceReview.status, 200, JSON.stringify(advanceReview.body));
  sameCombatValues(advanceReview.body.review, advancement.body);
  assert.equal(advanceReview.body.review.equipmentCount, 2);
  assert.equal(advanceReview.body.review.equipmentCount, advancement.body._inventory.length);
  assert.equal(advanceReview.body.review.computed.armorClass, 14);
  const afterAdvanceReview = await call('GET', `/characters/${id}`);
  assert.equal(afterAdvanceReview.body.revision, beforeAdvanceReview.body.revision);
  assert.equal(afterAdvanceReview.body.build_revision, beforeAdvanceReview.body.build_revision);
  const advancedRecord = await call('PUT', `/characters/${id}`, advancement.body, editing.body.buildRevision);
  assert.equal(advancedRecord.status, 200, JSON.stringify(advancedRecord.body));
  assert.equal(advancedRecord.body.level, 2);

  const largeExport = await call('GET', `/characters/${id}/export`);
  assert.equal(largeExport.status, 200);
  const largeNotes = 'Campaign history.\n'.repeat(125_000);
  largeExport.body.character.notes = largeNotes;
  const largeImport = await call('POST', '/characters/import', largeExport.body);
  assert.equal(largeImport.status, 201);
  assert.ok(largeImport.body.notes === largeNotes);
  const importedId = largeImport.body.id;
  const largeEdit = await call('GET', `/desktop/wizard/${importedId}`);
  assert.equal(largeEdit.status, 200);
  const renamed = await call('POST', '/desktop/wizard/payload', {
    id: importedId, draft: {...largeEdit.body.draft, characterName: 'Large character renamed'},
  });
  assert.equal(renamed.status, 200);
  assert.ok(Buffer.byteLength(JSON.stringify(renamed.body)) > 2 * 1024 * 1024);
  const largeUpdated = await call('PUT', `/characters/${importedId}`, renamed.body, largeEdit.body.buildRevision);
  assert.equal(largeUpdated.status, 200, largeUpdated.body.error);
  assert.equal(largeUpdated.body.name, 'Large character renamed');
  assert.ok(largeUpdated.body.notes === largeNotes);

  const review = await call('GET', `/desktop/wizard/${id}`);
  const afterLevel = await call('POST',`/desktop/wizard/options?id=${id}`,review.body.draft);
  assert.equal(review.body.draft.featureChoices[skill.choiceId][0].id, 'athletics');
  assert.equal(review.body.draft.featureChoices[tool.choiceId][0].id, 'disguise-kit');
  assert.deepEqual(review.body.draft.featureChoices[expertise.choiceId].map((row: {id:string}) => row.id), ['athletics','thieves-tools']);

  const changed: WizardSnapshot = {...review.body.draft, backgroundId: 'sage'};
  const afterOriginChange = await call('POST',`/desktop/wizard/options?id=${id}`,changed);
  const sageLanguages = afterOriginChange.body.groups.find((row: {id:string}) => row.id === 'choice--creation--background--sage--languages');
  assert.ok(sageLanguages);
  const filledBackground = {...changed, featureChoices:{...changed.featureChoices,[sageLanguages.id]:sageLanguages.options.slice(0,2).map((option: {option_id:string; option_type:string; name_en:string; name_zh:string|null}) => ({
    id: option.option_id, choiceId:sageLanguages.id, ownerType:'background', ownerId:'sage', optionType:option.option_type,
    name_en:option.name_en, name_zh:option.name_zh, level:0, metadata_json:null,
  }))}};
  const afterBackgroundChoices = await call('POST',`/desktop/wizard/options?id=${id}`,filledBackground);
  assert.equal(afterBackgroundChoices.body.stepIssues[3], undefined);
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
  async function selectionScenario(changes: Partial<WizardSnapshot>) {
    const draft = { ...opening.body.draft, ...changes };
    const options = await call('POST', '/desktop/wizard/options', draft);
    assert.equal(options.status, 200, JSON.stringify(options.body));
    return { draft, options: options.body };
  }
  const fighterSelection = await selectionScenario({
    raceId:'human', backgroundId:'sailor',
    classes:[{classId:'fighter',level:6,subclassId:'champion'}],
    abilityMode:'manual', baseAbilityScores:{str:11,dex:12,con:19,int:10,wis:10,cha:10},
  });
  const athleteSkills = await selectionScenario({
    ...fighterSelection.draft, backgroundId:'sage',
    classes:[{classId:'fighter',level:7,subclassId:'champion'}],
  });
  const bardSkills = await selectionScenario({
    ...fighterSelection.draft, backgroundId:'sage',
    classes:[{classId:'bard',level:5,subclassId:'lore'}],
  });
  const halfSkill = (scenario: typeof athleteSkills, id:string) =>
    scenario.options.skillOverview.rows.find((row: {id:string}) => row.id === id);
  assert.equal(athleteSkills.options.skillOverview.bonus,3);
  assert.equal(halfSkill(athleteSkills,'athletics').state,'half-up');
  assert.equal(halfSkill(athleteSkills,'athletics').contribution,2);
  assert.equal(halfSkill(athleteSkills,'nature').state,'none');
  assert.equal(bardSkills.options.skillOverview.bonus,3);
  assert.equal(halfSkill(bardSkills,'athletics').state,'half-down');
  assert.equal(halfSkill(bardSkills,'athletics').contribution,1);
  assert.equal(halfSkill(bardSkills,'arcana').state,'proficient');
  assert.equal(halfSkill(bardSkills,'arcana').contribution,3);
  const multiclassFeatures = await selectionScenario({
    ...fighterSelection.draft,
    classes:[{classId:'fighter',level:4,subclassId:'champion'},{classId:'paladin',level:2}],
  });
  const featureSections = multiclassFeatures.options.sections;
  assert.deepEqual(featureSections.map((section: {classId:string}) => section.classId), ['fighter','paladin']);
  const styleGroups = multiclassFeatures.options.groups.filter((group: {name_en:string;wizardStep:number}) =>
    group.wizardStep === 6 && group.name_en === 'Fighting Style');
  assert.equal(styleGroups.length, 2);
  const fighterStyles = styleGroups.find((group: {classId:string}) => group.classId === 'fighter');
  const paladinStyles = styleGroups.find((group: {classId:string}) => group.classId === 'paladin');
  const sharedStyle = 'tcoe2020--fighting-style-blind-fighting';
  assert.ok(fighterStyles.options.some((option: {option_id:string}) => option.option_id === sharedStyle));
  assert.ok(paladinStyles.options.some((option: {option_id:string}) => option.option_id === sharedStyle));
  const archery = fighterStyles.options.find((option: {option_id:string}) => option.option_id === 'fighter-fighting-style-archery');
  assert.match(archery.description_en, /attack rolls/);
  assert.ok(archery.description_zh.trim().length > 0);
  for (const section of featureSections) {
    const optionIds = new Set(styleGroups.filter((group: {classId:string}) => group.classId === section.classId)
      .flatMap((group: {options:Array<{option_id:string}>}) => group.options.map(option => option.option_id)));
    assert.ok(section.grantedFeatureIds.length > 0);
    assert.ok(section.grantedFeatureIds.every((id: string) => !optionIds.has(id)));
    assert.ok(section.features.some((feature: {name_en:string}) => feature.name_en.includes('Ability Score Improvement'))
      === (section.classId === 'fighter'));
    assert.ok(!section.features.some((feature: {id:string;name_en:string}) =>
      section.grantedFeatureIds.includes(feature.id) && feature.name_en.includes('Ability Score Improvement')));
  }
  const affinity = 'choice--class-feature--divine-soul-divine-magic-lvl1--1--1';
  const divineGrant = 'choice--class-feature--divine-soul-option-good--1--1';
  const divine = await selectionScenario({
    ...fighterSelection.draft,
    classes:[{classId:'sorcerer',level:1,subclassId:'divine-soul'}],
    featureChoices:{[affinity]:[{
      id:'divine-soul--option--good', choiceId:affinity, ownerType:'class_feature',
      ownerId:'divine-soul--divine-magic--lvl1', optionType:'class_feature',
      classId:'sorcerer',level:1,name_en:'Good',name_zh:'善良',metadata_json:null,
    }]},
    selectedSpells:['fire-bolt','ray-of-frost','mage-hand','light','magic-missile','shield','cure-wounds'],
    characterName:'神魂赠法验收',
  });
  const divineGroup = divine.options.groups.find((group: {id:string}) => group.id === divineGrant);
  assert.deepEqual(divineGroup.options.map((option: {option_id:string}) => option.option_id), ['cure-wounds']);
  assert.deepEqual(divineGroup.forcedSpellIds, ['cure-wounds']);
  assert.equal(divine.options.spellChoiceChanges[divineGrant][0].id, 'cure-wounds');
  assert.ok(divine.options.automaticSpellIds.includes('cure-wounds'));
  assert.equal(divine.options.stepIssues[8], undefined);
  const divineBuild = await call('POST','/desktop/wizard/payload',{draft:divine.draft});
  assert.equal(divineBuild.status, 200, JSON.stringify(divineBuild.body));
  const persistedGift = divineBuild.body._spells.find((spell: {spell_id:string}) => spell.spell_id === 'cure-wounds');
  assert.equal(persistedGift.casting_origin, 'feature');
  assert.equal(persistedGift.spellcasting_source, 'sorcerer');
  assert.equal(persistedGift.grant_owner_id, 'divine-soul--option--good');
  const divineLevelThree = await selectionScenario({
    ...divine.draft, classes:[{classId:'sorcerer',level:3,subclassId:'divine-soul'}],
  });
  const expandedGrant = divineLevelThree.options.groups.find((group: {id:string}) => group.id === divineGrant);
  assert.equal(expandedGrant.replaceableSpellGrant, true);
  assert.deepEqual(expandedGrant.forcedSpellIds, []);
  assert.ok(expandedGrant.options.some((option: {option_id:string}) => option.option_id === 'aid'));
  assert.ok(!expandedGrant.options.some((option: {option_id:string}) => option.option_id === 'revivify'));
  const divineReplacement = {...divine.options.spellChoiceChanges[divineGrant][0],id:'aid',name_en:'Aid',name_zh:'援助术'};
  const keptReplacement = await selectionScenario({
    ...divineLevelThree.draft,featureChoices:{...divine.draft.featureChoices,[divineGrant]:[divineReplacement]},
  });
  assert.equal(keptReplacement.options.spellChoiceChanges[divineGrant], undefined);
  const clearedReplacement = await selectionScenario({
    ...divineLevelThree.draft,featureChoices:{...divine.draft.featureChoices,[divineGrant]:[]},
  });
  assert.equal(clearedReplacement.options.spellChoiceChanges[divineGrant], undefined);
  const initialFeats = fighterSelection.options.featPrerequisites;
  assert.equal(initialFeats.scores.str, 12);
  assert.equal(initialFeats.scores.con, 20);
  assert.match(initialFeats.blockers.grappler.zh, /需要力量达到 13（当前 12）/);
  assert.match(initialFeats.blockers.grappler.en, /Strength 13 or higher \(currently 12\)/);
  assert.equal(initialFeats.blockers['heavy-armor-master'], undefined);
  assert.match(initialFeats.blockers['war-caster'].en, /at least one spell/);
  const strongerFighter = await selectionScenario({
    ...fighterSelection.draft,
    levelChoices:[{classId:'fighter',level:4,type:'asi',abilityIncreases:{str:1}}],
  });
  assert.equal(strongerFighter.options.featPrerequisites.scores.str, 13);
  assert.equal(strongerFighter.options.featPrerequisites.blockers.grappler, undefined);
  const racialCaster = await selectionScenario({
    ...fighterSelection.draft, raceId:'tiefling',
  });
  assert.equal(racialCaster.options.featPrerequisites.blockers['war-caster'], undefined);
  assert.match(racialCaster.options.featPrerequisites.blockers['metamagic-adept'].en, /Spellcasting or Pact Magic feature/);
  const variantSelection = await selectionScenario({
    ...fighterSelection.draft, subraceId:'variant-human', classes:[{classId:'paladin',level:4,subclassId:'devotion'}],
  });
  assert.deepEqual(variantSelection.options.raceOverview.fixedBonuses, []);
  assert.equal(variantSelection.options.featPrerequisites.blockers['metamagic-adept'], undefined);
  assert.match(variantSelection.options.featPrerequisites.racialBlockers['metamagic-adept'].en, /your first class at level 1/);
  assert.ok(variantSelection.options.groups.some((group: {choice_type:string; owner_id:string}) =>
    group.choice_type === 'Feat' && group.owner_id === 'variant-human'));
  const originalAdeptOptions = ['metamagic-subtle-spell', 'metamagic-empowered-spell'];
  const adept = await call('POST', '/characters', {
    name:'超魔验收', race_id:'human', background_id:'sage', class_id:'wizard', subclass_id:'evocation', level:4,
    max_hp:26, current_hp:26, ability_scores_json:JSON.stringify({str:10,dex:12,con:14,int:16,wis:12,cha:10}),
    _classes:[{class_id:'wizard',subclass_id:'evocation',level:4}],
    _level_choices:[{class_id:'wizard',level:4,choice_type:'feat',feat_id:'metamagic-adept'}],
    _rule_choices:originalAdeptOptions.map(option_id=>({
      choice_id:ADEPT_CHOICE, owner_type:'feat', owner_id:'metamagic-adept',
      option_type:'class_feature', option_id, class_id:'wizard', level:4,
    })),
  });
  assert.equal(adept.status, 201, JSON.stringify(adept.body));
  const restoredAdept = await call('GET', `/desktop/wizard/${adept.body.id}`);
  assert.equal(restoredAdept.status, 200);
  const adeptOptions = (draft: WizardSnapshot) => call('POST', `/desktop/wizard/options?id=${adept.body.id}`, draft);
  const adeptDraft: WizardSnapshot = restoredAdept.body.draft;
  assert.deepEqual((await adeptOptions(adeptDraft)).body.adeptPreview, {available:0, changes:0, valid:true});
  const replaceAdept = (next: string[]): WizardSnapshot => ({
    ...adeptDraft,
    classes:[{ classId:'wizard', subclassId:'evocation', level:8 }],
    levelChoices:[...adeptDraft.levelChoices, { type:'asi', classId:'wizard', level:8, abilityIncreases:{int:2} }],
    featureChoices:{ ...adeptDraft.featureChoices, [ADEPT_CHOICE]:adeptDraft.featureChoices[ADEPT_CHOICE].map((row, index) => ({...row,id:next[index]})) },
  });
  const legalAdeptDraft = replaceAdept(['metamagic-distant-spell', originalAdeptOptions[1]]);
  const legalAdept = await adeptOptions(legalAdeptDraft);
  assert.equal(legalAdept.status, 200);
  assert.deepEqual(legalAdept.body.adeptPreview, {available:1, changes:1, valid:true});
  assert.equal(legalAdept.body.stepIssues[7], undefined);
  const invalidAdeptDraft = replaceAdept(['metamagic-distant-spell','metamagic-careful-spell']);
  const invalidAdept = await adeptOptions(invalidAdeptDraft);
  assert.equal(invalidAdept.status, 200);
  assert.deepEqual(invalidAdept.body.adeptPreview, {available:1, changes:2, valid:false});
  assert.match(invalidAdept.body.stepIssues[7].en, /Retain more original options/);
  const ranger = await selectionScenario({
    raceId:'human', backgroundId:'sage', classes:[{classId:'ranger',level:3,subclassId:'beast-master'}],
    abilityMode:'manual', baseAbilityScores:{str:10,dex:15,con:14,int:12,wis:15,cha:10},
    selectedSpells:['cure-wounds','goodberry','hunters-mark'], characterName:'伙伴验收',
  });
  const companionId = 'choice--class-feature--beast-master-ranger-companion-lvl3--3--1';
  const companionGroup = ranger.options.groups.find((group: {id:string}) => group.id === companionId);
  assert.equal(companionGroup.wizardStep, 6);
  assert.equal(companionGroup.allowCustom, true);
  assert.equal(companionGroup.companionCatalogueMissing, companionGroup.options.length === 0);
  const pickFor = (group: {
    id:string; owner_type:string; owner_id:string; level:number; classId?:string;
  }, option: {
    option_id:string; option_type:string; name_en:string; name_zh:string|null; metadata_json:string|null;
  }): FeatureChoice => ({
    id:option.option_id, choiceId:group.id, ownerType:group.owner_type, ownerId:group.owner_id,
    optionType:option.option_type, classId:group.classId, level:group.level,
    name_en:option.name_en, name_zh:option.name_zh, metadata_json:option.metadata_json,
  });
  const rangerChoices: WizardSnapshot['featureChoices'] = {};
  for (const group of ranger.options.groups) {
    if (group.id === companionId) continue;
    rangerChoices[group.id] = group.options.slice(0, group.choose_count).map((option: Parameters<typeof pickFor>[1]) =>
      pickFor(group, option));
  }
  const missingCompanion = await selectionScenario({ ...ranger.draft, featureChoices:rangerChoices });
  assert.match(missingCompanion.options.stepIssues[6].en, /Companion/);
  assert.equal((await call('POST','/desktop/wizard/payload',{draft:missingCompanion.draft})).status, 400);
  const customChoice = (label: string) => pickFor(companionGroup, {
    option_id:`custom:${companionId}:${encodeURIComponent(label.toLowerCase())}`,
    option_type:'companion', name_zh:label, name_en:label,
    metadata_json:JSON.stringify({custom:true,choice_type:'Companion'}),
  });
  const firstCompanion = customChoice('灰牙 Greyfang');
  const chosenRanger = await selectionScenario({
    ...ranger.draft, featureChoices:{...rangerChoices,[companionId]:[firstCompanion]},
  });
  assert.equal(chosenRanger.options.stepIssues[6], undefined);
  const payloadWithCompanion = await call('POST','/desktop/wizard/payload',{draft:chosenRanger.draft});
  assert.equal(payloadWithCompanion.status, 200, JSON.stringify(payloadWithCompanion.body));
  assert.ok(payloadWithCompanion.body._features.some((feature: {name:string}) => feature.name === firstCompanion.name_zh));
  const savedRanger = await call('POST','/characters',payloadWithCompanion.body);
  assert.equal(savedRanger.status, 201, JSON.stringify(savedRanger.body));
  assert.ok(savedRanger.body.ruleChoices.some((pick: {option_id:string;name:string}) =>
    pick.option_id === firstCompanion.id && pick.name === firstCompanion.name_zh));
  const restoredRanger = await call('GET',`/desktop/wizard/${savedRanger.body.id}`);
  assert.equal(restoredRanger.status, 200);
  assert.deepEqual(restoredRanger.body.draft.featureChoices[companionId], [firstCompanion]);
  const exportedRanger = await call('GET',`/characters/${savedRanger.body.id}/export`);
  assert.equal(exportedRanger.status, 200);
  const importedRanger = await call('POST', '/characters/import', exportedRanger.body);
  assert.equal(importedRanger.status, 201, JSON.stringify(importedRanger.body));
  const importedDraft = await call('GET',`/desktop/wizard/${importedRanger.body.id}`);
  assert.deepEqual(importedDraft.body.draft.featureChoices[companionId], [firstCompanion]);
  const wolf = companionGroup.options.find((option: {option_id:string}) => option.option_id === 'wolf');
  const replacement = wolf ? pickFor(companionGroup, wolf) : customChoice('白影 Whiteshadow');
  const editedRanger = {
    ...restoredRanger.body.draft,
    featureChoices:{...restoredRanger.body.draft.featureChoices,[companionId]:[replacement]},
  };
  const updatedCompanion = await call('POST','/desktop/wizard/payload',{draft:editedRanger,id:savedRanger.body.id});
  assert.equal(updatedCompanion.status, 200, JSON.stringify(updatedCompanion.body));
  const savedEdit = await call('PUT',`/characters/${savedRanger.body.id}`,updatedCompanion.body,restoredRanger.body.buildRevision);
  assert.equal(savedEdit.status, 200, JSON.stringify(savedEdit.body));
  const reopened = await call('GET',`/desktop/wizard/${savedRanger.body.id}`);
  assert.deepEqual(reopened.body.draft.featureChoices[companionId], [replacement]);
  const hunter = await selectionScenario({
    ...chosenRanger.draft, classes:[{classId:'ranger',level:3,subclassId:'hunter'}],
  });
  assert.deepEqual(hunter.options.inactiveCompanionChoices, [companionId]);
  const huntingStyle = hunter.options.groups.find((group: {id:string}) => group.id === 'choice--class-feature--hunter-hunter-prey-lvl3--3--1');
  const hunterReady = await selectionScenario({
    ...hunter.draft,
    featureChoices:{...hunter.draft.featureChoices,[huntingStyle.id]:[pickFor(huntingStyle,huntingStyle.options[0])]},
  });
  assert.equal(hunterReady.options.stepIssues[6], undefined);
  const noCompanionBuild = await call('POST','/desktop/wizard/payload',{draft:hunterReady.draft});
  assert.equal(noCompanionBuild.status, 200, JSON.stringify(noCompanionBuild.body));
  assert.ok(!noCompanionBuild.body._rule_choices.some((pick: {choice_id:string}) => pick.choice_id === companionId));
  assert.ok(!noCompanionBuild.body._features.some((feature: {feature_id:string}) => feature.feature_id === firstCompanion.id));
  const wildfire = await selectionScenario({
    ...ranger.draft, classes:[{classId:'druid',level:2,subclassId:'wildfire'}], selectedSpells:[],
  });
  const spirit = wildfire.options.groups.find((group: {choice_type:string}) => group.choice_type === 'Companion');
  assert.equal(spirit.allowCustom, true);
  assert.equal(spirit.companionCatalogueMissing, true);
  assert.deepEqual(spirit.options, []);
  if (process.env.DND_FLUTTER_PROFICIENCY_FIXTURE) {
    const toolPayload = await call('POST','/desktop/wizard/payload',{draft:{
      ...toolDraft, equipmentMode:'free', characterName:'验收矮人工匠', baseAbilityScores:draft.baseAbilityScores,
    }});
    assert.equal(toolPayload.status,200,JSON.stringify(toolPayload.body));
    const tableFeature = await selectionScenario({
      ...fighterSelection.draft,
      classes:[{classId:'sorcerer',level:1,subclassId:'aberrant-mind'}],
    });
    const tableSection = tableFeature.options.sections[0];
    const psionicFeature = tableSection.features.find((feature: {id:string}) => feature.id.includes('psionic-spells'));
    assert.ok(tableSection.grantedFeatureIds.includes(psionicFeature.id));
    assert.ok(psionicFeature.blocks.zh.some((block: {kind:string}) => block.kind === 'table'));
    assert.ok(psionicFeature.blocks.en.some((block: {kind:string}) => block.kind === 'table'));
    const customBackground = {
      name:'边境抄写员', skillProficiencies:['arcana','history'],
      toolProficiencies:['alchemists-supplies'], languages:['elvish'],
      featureBackgroundId:'sage', equipmentBackgroundId:'sailor',
    };
    const customOrigin = {
      ...packageDraft, backgroundId:'custom', customBackground,
      featureChoices:Object.fromEntries(Object.entries(draft.featureChoices)
        .filter(([id,picks]) => id !== expertise.choiceId && picks.every(pick => pick.ownerType !== 'background' && pick.ownerType !== 'proficiency_replacement'))),
    };
    const customOptions = await selectionScenario(customOrigin);
    assert.equal(customOptions.options.stepIssues[3], undefined);
    assert.deepEqual(customOptions.options.proficiencyReplacements.map((plan: {requiredCount:number}) => plan.requiredCount), [0,0]);
    const customChoices = customOptions.options.expertiseGroups[0];
    const scopedCustom = {...customOrigin, featureChoices:{...customOrigin.featureChoices,
      [customChoices.choiceId]:customChoices.options.filter((row: {id:string}) => ['arcana','thieves-tools'].includes(row.id))}};
    const savedCustom = await call('POST','/desktop/wizard/payload',{draft:scopedCustom});
    assert.equal(savedCustom.status,200,JSON.stringify(savedCustom.body));
    assert.ok(savedCustom.body._inventory.some((row: {equipment_id:string}) => row.equipment_id === 'rope-silk-50-feet'));
    const customMissingName = await selectionScenario({...customOrigin,customBackground:{...customBackground,name:''}});
    const customMissingGear = await selectionScenario({...customOrigin,customBackground:{...customBackground,equipmentBackgroundId:''}});
    assert.match(customMissingName.options.stepIssues[3].en,/Enter a name/);
    assert.match(customMissingGear.options.stepIssues[3].en,/Choose an equipment package/);
    const wizardSelection = await selectionScenario({
      raceId:'elf', subraceId:'high-elf', backgroundId:'sailor',
      classes:[{classId:'wizard',level:1}], selectedSpells:['magic-missile'],
    });
    const baseElf = await selectionScenario({...wizardSelection.draft, subraceId:''});
    assert.equal(baseElf.options.raceNeedsSubrace, true);
    assert.match(baseElf.options.stepIssues[1].en, /Choose a subrace/);
    assert.deepEqual(baseElf.options.raceOverview.fixedBonuses, [{ability:'dex',bonus:2}]);
    assert.deepEqual(wizardSelection.options.raceOverview.fixedBonuses,
      [{ability:'dex',bonus:2},{ability:'int',bonus:1}]);
    assert.equal(opening.body.catalogue.raceTraits.find((row: {id:string}) => row.id === 'darkvision').name_zh, '黑暗视觉');
    const abilityOpening = await selectionScenario(wizardSelection.draft);
    const standardScores = {str:15,dex:14,con:13,int:12,wis:10,cha:8};
    const abilityStandard = await selectionScenario({...wizardSelection.draft,baseAbilityScores:standardScores});
    assert.equal(abilityStandard.options.stepIssues[4],undefined);
    const manual = {...wizardSelection.draft,abilityMode:'manual' as const,baseAbilityScores:{...standardScores,str:31}};
    const abilityManualInvalid = await selectionScenario(manual);
    assert.match(abilityManualInvalid.options.stepIssues[4].en,/Enter a valid value/);
    const classDraft = {...wizardSelection.draft, classes:[{classId:'wizard',level:2}]};
    const classFixed = await selectionScenario(classDraft);
    const classPending = await selectionScenario({...classDraft,
      classes:[{classId:'wizard',level:2,hitPointMethods:['fixed','roll'],hitDieRolls:[0,0]}]});
    const classRolled = await selectionScenario({...classDraft,
      classes:[{classId:'wizard',level:2,hitPointMethods:['fixed','roll'],hitDieRolls:[0,4]}]});
    assert.deepEqual(classFixed.options.sections[0].spellcasting,{type:'full',cantrips:3,highestSlot:1});
    assert.equal(classFixed.options.stepIssues[2],undefined);
    assert.match(classPending.options.stepIssues[2].en,/Roll the d6 Hit Die/);
    assert.equal(classRolled.options.stepIssues[2],undefined);
    const classMulticlass = await selectionScenario({...classDraft,
      classes:[...classDraft.classes,{classId:'fighter',level:1}]});
    const wizardFull = await selectionScenario({
      ...wizardSelection.draft, selectedSpells:['magic-missile','fire-bolt','ray-of-frost','mage-hand'],
    });
    assert.equal(wizardFull.options.casters[0].cantrips, 3);
    const sharedSpell = await selectionScenario({
      ...wizardSelection.draft,
      classes:[{classId:'wizard',level:1},{classId:'sorcerer',level:1},{classId:'paladin',level:1}],
      selectedSpells:['fire-bolt','animal-friendship'],
    });
    assert.deepEqual(sharedSpell.options.casters.map(({classId}: {classId:string}) => classId), ['wizard','sorcerer']);
    assert.ok(sharedSpell.options.casters.every(({spells}: {spells:{id:string}[]}) => spells.some(spell => spell.id === 'fire-bolt')));
    const rolledSet = [15,15,13,12,10,8];
    const rolledDraft = {...draft,abilityMode:'dice' as const,baseAbilityScores:{...standardScores,dex:15},
      nativeAbilityDice:{sets:Array.from({length:5},()=>rolledSet), selected:0, assignments:{str:0,dex:1,con:2,int:3,wis:4,cha:5}}};
    const fullyAssigned = await selectionScenario(rolledDraft);
    assert.equal(fullyAssigned.options.stepIssues[4],undefined);
    const savedRolls = await call('POST','/desktop/wizard/payload',{draft:rolledDraft});
    assert.equal(savedRolls.status,200,JSON.stringify(savedRolls.body));
    const duplicateRoll = {...rolledDraft,nativeAbilityDice:{...rolledDraft.nativeAbilityDice,
      assignments:{...rolledDraft.nativeAbilityDice.assignments,dex:0}}};
    const repeated = await selectionScenario(duplicateRoll);
    assert.match(repeated.options.stepIssues[4].en,/using each roll once/);
    const blockedRolls = await call('POST','/desktop/wizard/payload',{draft:duplicateRoll,language:'en'});
    assert.equal(blockedRolls.status,400);
    assert.match(blockedRolls.body.error,/using each roll once/);
    const noRoll = {...rolledDraft,nativeAbilityDice:{sets:[], selected:-1, assignments:{}}};
    const emptyRolls = await selectionScenario(noRoll);
    assert.match(emptyRolls.options.stepIssues[4].en,/choose one set/);
    const light = await call('GET','/spells/light');
    assert.equal(light.status,200);
    writeFileSync(process.env.DND_FLUTTER_PROFICIENCY_FIXTURE, JSON.stringify({
      selection:{fighter:fighterSelection,athleteSkills,bardSkills,multiclassFeatures,tableFeature:{...tableFeature,feature:psionicFeature},
        strongerFighter,variant:variantSelection,wizard:wizardSelection,wizardFull,sharedSpell,divine,light:light.body,
        adept:{draft:invalidAdeptDraft,options:invalidAdept.body}, companion:missingCompanion, companionRestored:{...restoredRanger.body,options:chosenRanger.options},
        hunter, hunterReady, wildfire, reviewReady:{draft:{...packageDraft,characterName:''},options:packageReview.body},
        reviewBlocked:{draft:unresolvedReviewDraft,options:unresolvedReview.body}},
      abilityScores:{opening:abilityOpening,standard:abilityStandard,manualInvalid:abilityManualInvalid,
        fullyAssigned,repeated,emptyRolls},
      customBackground:{complete:customOptions,missingName:customMissingName,missingGear:customMissingGear},
      classProgression:{fixed:classFixed,pending:classPending,rolled:classRolled,multiclass:classMulticlass},
      ancestry:{opening:baseElf, options:{'elf:':baseElf.options,'elf:high-elf':wizardSelection.options,'human:':complete.body}},
      opening:{draft:initialDraft,catalogue:opening.body.catalogue},
      newWizard:opening.body, emptyOptions:empty.body, equipmentCatalogue:equipmentCatalogue.body,
      createPayload:payload.body,
      toolPayload:toolPayload.body, backgroundToolId:backgroundTool.id,
      toolCheck:{before:checksBefore.body.checks, after:checksAfter.body.checks, itemKey:thieves.itemKey},
      editing:review.body, levelOne:editing.body, savedId:id, skillId:skill.choiceId, toolId:tool.choiceId, expertiseId:expertise.choiceId,
      options:{initial:conflict.body, withSkill:withSkill.body, withoutExpertise:withoutExpertise.body,
        singleExpertise:singleExpertise.body, complete:complete.body, advanced:afterLevel.body, edited:afterOriginChange.body,
        editedBackgroundComplete:afterBackgroundChoices.body},
    }));
  }
  console.log('Desktop wizard proficiencies, feat checks, companion round trips, combat previews and tool rolls passed');
} finally {
  worker.stdin.end();
  await closed;
  rmSync(directory, { recursive: true, force: true });
}
