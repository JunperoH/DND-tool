import type { SkillProficiencyState } from '../engine/skill-proficiency';
import type { FeatureChoice } from '../stores/character-creation';
import { classToolIds, fixedBackgroundToolIds } from './fixed-proficiencies';
import { RACE_CHOICE_OWNER_TYPES } from './race-choice-groups';
import type { ClassProficiencyChoiceGroup } from './skill-choice-groups';

export const proficiencyReplacementChoiceIds = {
  skill: 'choice--proficiency-replacement--skill',
  tool: 'choice--proficiency-replacement--tool',
} as const;

const remarkableAthleteSkills = new Set(['acrobatics', 'athletics', 'sleight-of-hand', 'stealth']);

export function wizardSkillProficiencyState(
  skillId: string,
  classes: readonly { classId: string; level: number; subclassId?: string }[],
  proficient: boolean,
  expertise: boolean,
): SkillProficiencyState {
  if (expertise) return 'expertise';
  if (proficient) return 'proficient';
  if (remarkableAthleteSkills.has(skillId) &&
      classes.some(cls => cls.classId === 'fighter' && cls.subclassId === 'champion' && cls.level >= 7)) return 'half-up';
  if (classes.some(cls => cls.classId === 'bard' && cls.level >= 2)) return 'half-down';
  return 'none';
}

export interface ProficiencySource {
  sourceId: string;
  proficiencyIds: readonly string[];
}

export interface ProficiencyConflict {
  id: string;
  sourceIds: string[];
  extraCount: number;
}

export interface ProficiencyReplacementPlan {
  conflicts: ProficiencyConflict[];
  requiredCount: number;
  candidateIds: string[];
  validSelectedIds: string[];
  complete: boolean;
}

export interface ExpertiseCandidate {
  id: string;
  kind: 'skill' | 'tool';
}

export function isToolProficiencyChoice(choice: FeatureChoice): boolean {
  if (choice.optionType === 'tool') return true;
  if (choice.optionType !== 'equipment') return false;
  try {
    const metadata = JSON.parse(choice.metadata_json ?? '{}') as { category?: string; matched_support_id?: string };
    return metadata.category === 'tools' || metadata.matched_support_id?.startsWith('ID_PROFICIENCY_TOOL_PROFICIENCY_') === true;
  } catch {
    return false;
  }
}

export function wizardProficiencySources({
  raceId, backgroundId, backgroundSkills, racialSkills, customBackgroundTools, classIds, classGroups, choices,
}: {
  raceId: string;
  backgroundId: string;
  backgroundSkills: readonly string[];
  racialSkills: readonly string[];
  customBackgroundTools?: readonly string[];
  classIds: readonly string[];
  classGroups: readonly ClassProficiencyChoiceGroup[];
  choices: Record<string, FeatureChoice[]>;
}) {
  const explicit = Object.values(choices).flat().filter(choice => choice.ownerType !== 'proficiency_replacement');
  const toolChoices = explicit.filter(isToolProficiencyChoice);
  const byFeature = (type: 'skill' | 'tool') => {
    const grants = type === 'skill' ? explicit.filter(choice => choice.optionType === 'skill') : toolChoices;
    const bySource = new Map<string, string[]>();
    for (const choice of grants) {
      if (!['class_feature', 'feat'].includes(choice.ownerType) || choice.ownerId === 'phantom--whispers-of-the-dead--lvl3') continue;
      const sourceId = `${choice.ownerType}:${choice.ownerId}`;
      if (!bySource.has(sourceId)) bySource.set(sourceId, []);
      bySource.get(sourceId)!.push(choice.id);
    }
    return [...bySource].map(([sourceId,proficiencyIds]) => ({sourceId, proficiencyIds}));
  };
  const skill = [
    { sourceId: `background:${backgroundId}`, proficiencyIds: backgroundSkills },
    { sourceId: `race:${raceId}`, proficiencyIds: racialSkills },
    ...classGroups.filter(group => group.optionType === 'skill').map(group => ({
      sourceId: `class:${group.classId}:${group.choiceId}`,
      proficiencyIds: (choices[group.choiceId] ?? []).filter(choice =>
        choice.optionType === 'skill' && group.options.some(option => option.option_id === choice.id)).slice(0,group.maxPicks).map(choice => choice.id),
    })),
    ...byFeature('skill'),
  ].filter(source => source.proficiencyIds.length > 0);
  const tool = [
    { sourceId: `background:${backgroundId}`, proficiencyIds: [
      ...(customBackgroundTools ?? fixedBackgroundToolIds(backgroundId)),
      ...toolChoices.filter(choice => choice.ownerType === 'background').map(choice => choice.id),
    ] },
    { sourceId: `race:${raceId}`, proficiencyIds: toolChoices
      .filter(choice => RACE_CHOICE_OWNER_TYPES.includes(choice.ownerType)).map(choice => choice.id) },
    ...classIds.map((classId,index) => ({
      sourceId: `class:${classId}`,
      proficiencyIds: classToolIds(classId,index),
    })),
    ...classGroups.filter(group => group.optionType === 'equipment').map(group => ({
      sourceId: `class:${group.classId}:${group.choiceId}`,
      proficiencyIds: (choices[group.choiceId] ?? []).filter(choice =>
        isToolProficiencyChoice(choice) && group.options.some(option => option.option_id === choice.id)).slice(0,group.maxPicks).map(choice => choice.id),
    })),
    ...byFeature('tool'),
  ].filter(source => source.proficiencyIds.length > 0);
  return { skill, tool };
}

export function replacementFeatureChoice(kind: 'skill' | 'tool', option: {
  id: string;
  name_zh: string | null;
  name_en: string;
}): FeatureChoice {
  return {
    ...option,
    choiceId: proficiencyReplacementChoiceIds[kind],
    ownerType: 'proficiency_replacement',
    ownerId: `duplicate-${kind}-proficiency`,
    optionType: kind === 'skill' ? 'skill' : 'equipment',
    level: 0,
    metadata_json: JSON.stringify(kind === 'tool' ? { category: 'tools', replacement: true } : { replacement: true }),
  };
}

export function buildProficiencyReplacementPlan(
  allProficiencyIds: readonly string[],
  sources: readonly ProficiencySource[],
  selectedIds: readonly string[],
): ProficiencyReplacementPlan {
  const sourcesByProficiency = new Map<string, string[]>();
  for (const source of sources) {
    for (const proficiencyId of new Set(source.proficiencyIds)) {
      const sourceIds = sourcesByProficiency.get(proficiencyId) ?? [];
      sourceIds.push(source.sourceId);
      sourcesByProficiency.set(proficiencyId, sourceIds);
    }
  }

  const conflicts = [...sourcesByProficiency.entries()]
    .filter(([, sourceIds]) => sourceIds.length > 1)
    .map(([id, sourceIds]) => ({
      id,
      sourceIds,
      extraCount: sourceIds.length - 1,
    }));
  const requiredCount = conflicts.reduce(
    (sum, conflict) => sum + conflict.extraCount,
    0,
  );
  const grantedIds = new Set(sourcesByProficiency.keys());
  const candidateIds = [...new Set(allProficiencyIds)].filter(
    (id) => !grantedIds.has(id),
  );
  const candidateSet = new Set(candidateIds);
  const validSelectedIds = [...new Set(selectedIds)].filter(
    (id) => candidateSet.has(id),
  ).slice(0, requiredCount);

  return {
    conflicts,
    requiredCount,
    candidateIds,
    validSelectedIds,
    complete: validSelectedIds.length === requiredCount,
  };
}

export function buildClassExpertiseGroups(
  classes: readonly { classId: string; level: number }[],
  className: (classId: string) => string,
) {
  return classes.flatMap(({classId,level},index) => {
    const levels = classId === 'rogue' ? [1,6] : classId === 'bard' ? [3,10] : [];
    return levels.filter(at => at <= level).map(at => ({
      choiceId: `choice--class-expertise--${index}--${at}`, classId, className:className(classId), level:at, maxPicks:2,
    }));
  });
}

export function buildExpertiseCandidates(
  classId: string,
  proficientSkillIds: readonly string[],
  proficientToolIds: readonly string[],
): ExpertiseCandidate[] {
  const skills = [...new Set(proficientSkillIds)].map((id) => ({
    id,
    kind: 'skill' as const,
  }));
  if (classId !== 'rogue' || !proficientToolIds.includes('thieves-tools')) {
    return skills;
  }
  return [...skills, { id: 'thieves-tools', kind: 'tool' }];
}
