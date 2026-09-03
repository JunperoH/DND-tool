export type SkillProficiencyState =
  | 'none'
  | 'proficient'
  | 'expertise'
  | 'half-down'
  | 'half-up';

export const SKILL_PROFICIENCY_LABELS: Record<SkillProficiencyState, string> = {
  none: '无熟练',
  proficient: '有熟练',
  expertise: '双倍熟练',
  'half-down': '熟练加值的一半',
  'half-up': '熟练加值的一半',
};

export function calculateSkillBonus(
  abilityModifier: number,
  proficiencyBonus: number,
  state: SkillProficiencyState,
  miscellaneousBonus = 0,
): number {
  const proficiencyContribution = state === 'expertise'
    ? proficiencyBonus * 2
    : state === 'proficient'
      ? proficiencyBonus
      : state === 'half-up'
        ? Math.ceil(proficiencyBonus / 2)
        : state === 'half-down'
          ? Math.floor(proficiencyBonus / 2)
          : 0;
  return abilityModifier + proficiencyContribution + miscellaneousBonus;
}
