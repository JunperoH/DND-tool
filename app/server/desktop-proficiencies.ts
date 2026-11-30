import { getDnd5eDb, queryAll, queryOne } from './db.js';
import type { RuleChoiceOptionSummary, RaceSummary } from '../src/lib/api.js';
import { parseJson } from '../src/engine/types.js';
import { calculateProficiencyBonus, calculateTotalLevel } from '../src/engine/proficiency.js';
import { calculateSkillBonus } from '../src/engine/skill-proficiency.js';
import type { FeatureChoice, WizardSnapshot } from '../src/stores/character-creation.js';
import { TOOL_PROFICIENCY_GEAR_IDS, VEHICLE_PROFICIENCIES } from '../src/lib/fixed-proficiencies.js';
import { buildClassExpertiseGroups, buildExpertiseCandidates, buildProficiencyReplacementPlan, isToolProficiencyChoice,
  proficiencyReplacementChoiceIds, replacementFeatureChoice, wizardProficiencySources, wizardSkillProficiencyState } from '../src/lib/proficiency-selection.js';
import { fixedRacialSkillIds, type ClassProficiencyChoiceGroup } from '../src/lib/skill-choice-groups.js';
import { RACE_CHOICE_OWNER_TYPES } from '../src/lib/race-choice-groups.js';
import { selectedOptionIdsByType } from '../src/lib/rule-choice-selections.js';

type RuleGroup = {
  id: string; owner_id: string; owner_type: string; choice_type: string; classId?: string;
  level: number; choose_count: number; options: RuleChoiceOptionSummary[];
};
type Label = {id:string; name_zh:string | null; name_en:string};
const labelFor = (row: Record<string, unknown>): Label => ({
  id:String(row.id), name_zh:row.name_zh == null ? null : String(row.name_zh), name_en:String(row.name_en ?? row.id),
});
const isProficiency = (choice: FeatureChoice) => choice.optionType === 'skill' || isToolProficiencyChoice(choice);
const isClassExpertise = (key: string) => key.startsWith('choice--class-expertise--');
const replacementKeys = new Set<string>(Object.values(proficiencyReplacementChoiceIds));

// The client can retain old picks while changing ancestry, background or class order.
// Resolve them against the current rule groups before they contribute a proficiency.
function activeProficiencyChoices(draft: WizardSnapshot, groups: RuleGroup[], classGroups: ClassProficiencyChoiceGroup[],
  toolLabels: ReadonlyMap<string,Label>, previous?: WizardSnapshot) {
  const definitions = new Map(groups.map(group => [group.id, group]));
  for (const group of groups) {
    if (group.owner_type === 'class' && group.options.every(option => option.option_type === 'skill' || option.option_type === 'equipment'))
      definitions.delete(group.id);
  }
  for (const group of classGroups) definitions.set(group.choiceId, {
    id:group.choiceId, owner_id:group.ownerId, owner_type:'class', choice_type:'Proficiency', classId:group.classId,
    level:1, choose_count:group.maxPicks, options:group.options,
  });
  const db = getDnd5eDb();
  const kept: Record<string, FeatureChoice[]> = {};
  for (const [id, entries] of Object.entries(draft.featureChoices)) {
    if (replacementKeys.has(id) || isClassExpertise(id)) continue;
    const definition = definitions.get(id);
    const installed = definition ?? queryOne(db,'SELECT choice_type FROM feature_choices WHERE id=?',[id]);
    const imported = !installed ? previous?.featureChoices[id] : undefined;
    const isGrant = (entry: FeatureChoice) => isProficiency(entry) ||
      installed?.choice_type === 'Proficiency' && entry.optionType === 'equipment' && toolLabels.has(entry.id);
    if (entries.every(entry => !isGrant(entry))) { kept[id] = entries; continue; }
    const capacity = Math.max(0, (definition?.choose_count ?? entries.length) - entries.filter(entry => !isGrant(entry)).length);
    const picked = new Set<string>();
    const next = entries.flatMap(entry => {
      if (!isGrant(entry)) return [entry];
      if (picked.size >= capacity || picked.has(entry.id)) return [];
      if (!definition) {
        if (!imported?.some(row => row.id === entry.id && row.optionType === entry.optionType)) return [];
        picked.add(entry.id);
        return [entry];
      }
      const option = definition.options.find(option => option.option_id === entry.id && option.option_type === entry.optionType);
      if (!option) return [];
      picked.add(entry.id);
      return [{
        id:option.option_id, choiceId:definition.id, ownerType:definition.owner_type, ownerId:definition.owner_id,
        classId:definition.classId, optionType:option.option_type, level:definition.level,
        name_zh:option.name_zh, name_en:option.name_en ?? option.option_id, metadata_json:option.metadata_json,
      }];
    });
    if (next.length) kept[id] = next;
  }
  return kept;
}

export function desktopProficiencyOptions(draft: WizardSnapshot, race: RaceSummary | null, background: Record<string, unknown> | null,
  classGroups: ClassProficiencyChoiceGroup[], groups: RuleGroup[], className: (classId: string) => string, previous?: WizardSnapshot,
  previousFixedSkills: string[] = []) {
  const db = getDnd5eDb();
  const skillRows = queryAll(db, 'SELECT id, name_zh, name_en, ability_id FROM skills ORDER BY name_en');
  const labels = {
    skill: new Map(skillRows.map(row => [String(row.id),labelFor(row)])),
    tool: new Map(queryAll(db,`SELECT id, name_zh, name_en FROM equipment WHERE category='tools'
      OR id IN (${TOOL_PROFICIENCY_GEAR_IDS.map(() => '?').join(', ')}) ORDER BY name_en`,[...TOOL_PROFICIENCY_GEAR_IDS])
      .map(row => [String(row.id),labelFor(row)])),
  };
  for (const vehicle of VEHICLE_PROFICIENCIES) labels.tool.set(vehicle.id,vehicle);
  const describe = (kind:'skill'|'tool', id:string) => labels[kind].get(id) ?? {id,name_zh:null,name_en:id};
  const selected = activeProficiencyChoices(draft,groups,classGroups,labels.tool,previous);
  const backgroundData = draft.backgroundId === 'custom' ? draft.customBackground : undefined;
  const fixedSkills = backgroundData?.skillProficiencies ?? parseJson<string[]>(background?.skill_prof_json as string, []);
  const ancestrySkills = fixedRacialSkillIds(race,draft.subraceId);
  const modeled = new Set([
    ...fixedSkills,...ancestrySkills,...previousFixedSkills,
    ...selectedOptionIdsByType(draft.featureChoices,'skill'),
    ...selectedOptionIdsByType(previous?.featureChoices ?? {},'skill'),
  ]);
  const skillProficiencies = [...new Set(draft.skillProficiencies)].filter(id => !modeled.has(id) && labels.skill.has(id));
  const sources = wizardProficiencySources({
    raceId:draft.raceId, backgroundId:draft.backgroundId, classIds:draft.classes.map(cls => cls.classId), classGroups, choices:selected,
    customBackgroundTools:backgroundData?.toolProficiencies,
    backgroundSkills:[...fixedSkills,...selectedOptionIdsByType(selected,'skill',['background'])],
    racialSkills:[...ancestrySkills,...selectedOptionIdsByType(selected,'skill',RACE_CHOICE_OWNER_TYPES)],
  });
  // A legacy grant can have a surviving selection without a current UI group.
  const retained = Object.values(selected).flat().filter(choice => choice.ownerId !== 'phantom--whispers-of-the-dead--lvl3');
  for (const kind of ['skill','tool'] as const) {
    const represented = new Set(sources[kind].flatMap(source => source.proficiencyIds));
    const ids = retained.filter(choice => kind === 'skill' ? choice.optionType === 'skill' : isToolProficiencyChoice(choice)).map(choice => choice.id);
    if (kind === 'skill') ids.push(...skillProficiencies);
    const legacy = [...new Set(ids)].filter(id => !represented.has(id));
    if (legacy.length) sources[kind].push({sourceId:`legacy:${kind}`,proficiencyIds:legacy});
  }
  const replacements = (['skill','tool'] as const).map(kind => {
    const choiceId = proficiencyReplacementChoiceIds[kind];
    const plan = buildProficiencyReplacementPlan([...labels[kind].keys()],sources[kind],(draft.featureChoices[choiceId] ?? []).map(row => row.id));
    const options = plan.candidateIds.map(id => replacementFeatureChoice(kind,describe(kind,id)));
    if (plan.validSelectedIds.length) selected[choiceId] = plan.validSelectedIds.map(id => replacementFeatureChoice(kind,describe(kind,id)));
    return {...plan,kind,choiceId,options,conflicts:plan.conflicts.map(conflict => ({...describe(kind,conflict.id),...conflict}))};
  });
  const active = (kind: 'skill'|'tool') => [...new Set([
    ...sources[kind].flatMap(source => source.proficiencyIds), ...(selected[proficiencyReplacementChoiceIds[kind]] ?? []).map(choice => choice.id),
  ])];
  const proficientSkills = active('skill'), proficientTools = active('tool');
  const usedExpertise = new Set<string>();
  const expertiseChoices = Object.entries(draft.featureChoices).filter(([id]) => isClassExpertise(id)).flatMap(([,options]) => options);
  const expertiseGroups = buildClassExpertiseGroups(draft.classes,className).map(group => {
    const options = buildExpertiseCandidates(group.classId,proficientSkills,proficientTools).map(({kind,id}): FeatureChoice => ({
      ...describe(kind,id), choiceId:group.choiceId, ownerType:'class_feature', ownerId:'expertise', classId:group.classId,
      level:group.level, optionType:kind === 'skill' ? 'skill_expertise' : 'tool_expertise', metadata_json:null,
    }));
    const picks: FeatureChoice[] = [];
    for (const choice of expertiseChoices) {
      if (choice.classId !== group.classId || choice.level !== group.level || picks.length >= group.maxPicks || usedExpertise.has(choice.id)) continue;
      const option = options.find(option => option.id === choice.id && option.optionType === choice.optionType);
      if (!option) continue;
      usedExpertise.add(option.id);
      picks.push(option);
    }
    if (picks.length) selected[group.choiceId] = picks;
    return {...group, options, selectedCount:picks.length};
  });
  const skillSet = new Set(proficientSkills);
  const skillReplacements = new Set(selected[proficiencyReplacementChoiceIds.skill]?.map(choice => choice.id));
  const skillExpertise = new Map(Object.values(selected).flat().filter(choice =>
    choice.ownerType === 'class_feature' && choice.optionType === 'skill_expertise').map(choice => [choice.id, choice]));
  const bonus = calculateProficiencyBonus(Math.max(1, calculateTotalLevel(draft.classes)));
  const skillOverview = { bonus, rows: skillRows.map(row => {
    const id = String(row.id);
    const training = skillExpertise.get(id);
    const state = wizardSkillProficiencyState(id, draft.classes, skillSet.has(id), Boolean(training));
    const grants = sources.skill.filter(source => source.proficiencyIds.includes(id)).map(source => source.sourceId);
    const automatic = grants.some(id => id.startsWith('background:') || id.startsWith('race:'));
    if (skillReplacements.has(id)) grants.push('replacement:skill');
    if (training?.classId) grants.push(`expertise:${training.classId}:${training.level}`);
    if (state === 'half-up') grants.push('half:remarkable-athlete');
    if (state === 'half-down') grants.push('half:jack-of-all-trades');
    return { ...labelFor(row), abilityId: String(row.ability_id), state, automatic, sourceIds: grants,
      contribution: calculateSkillBonus(0, bonus, state) };
  }) };
  const changes = Object.fromEntries([...new Set([...Object.keys(draft.featureChoices),...Object.keys(selected)])]
    .filter(key => JSON.stringify(draft.featureChoices[key]) !== JSON.stringify(selected[key]))
    .map(key => [key, selected[key] ?? null]));
  const baseComplete = classGroups.every(group => (selected[group.choiceId]?.length ?? 0) === group.maxPicks);
  const expertiseComplete = expertiseGroups.every(group => group.selectedCount === group.maxPicks);
  const ready = replacements.every(plan => plan.complete) && baseComplete && expertiseComplete;
  return {replacements, expertiseGroups, changes, skillProficiencies, ready, sources, skillOverview,
    proficientSkills:proficientSkills.map(id => describe('skill',id)), proficientTools:proficientTools.map(id => describe('tool',id))};
}
