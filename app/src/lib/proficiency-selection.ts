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
  );

  return {
    conflicts,
    requiredCount,
    candidateIds,
    validSelectedIds,
    complete: validSelectedIds.length === requiredCount,
  };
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
