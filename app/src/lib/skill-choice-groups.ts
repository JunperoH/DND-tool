import type {
  ClassSummary,
  RaceSummary,
  RuleChoiceOptionSummary,
  RuleChoiceSummary,
} from '@/lib/api'

const TRAIT_SKILL_MAP: Record<string, string> = {
  'keen-senses': 'perception',
  menacing: 'intimidation',
}

export interface ClassProficiencyChoiceGroup {
  choiceId: string
  ownerId: string
  classId: string
  className: string
  name_en: string
  name_zh: string
  optionType: 'skill' | 'equipment'
  maxPicks: number
  options: RuleChoiceOptionSummary[]
}

function parseObject(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {}
  } catch {
    return {}
  }
}

function effectivePickCount(
  choice: RuleChoiceSummary,
  classIndex: number,
): number {
  if (classIndex === 0) return choice.choose_count
  const condition = parseObject(choice.condition_json)
  return Math.max(0, Number(condition.multiclass_choose_count ?? 0))
}

export function buildClassProficiencyGroups(
  classData: ClassSummary,
  classIndex: number,
): ClassProficiencyChoiceGroup[] {
  return (classData.choices ?? [])
    .map((choice) => {
      const options = choice.options ?? []
      const optionType: 'skill' | 'equipment' | null = options.every(
        (option) => option.option_type === 'skill',
      )
        ? 'skill'
        : options.every((option) => option.option_type === 'equipment')
          ? 'equipment'
          : null
      return {
        choice,
        options,
        optionType,
        maxPicks: effectivePickCount(choice, classIndex),
      }
    })
    .filter((item) =>
      item.choice.choice_type === 'Proficiency'
      && item.optionType !== null
      && item.maxPicks > 0
      && item.options.length > 0)
    .map((item) => ({
      choiceId: item.choice.id,
      ownerId: item.choice.owner_id,
      classId: classData.id,
      className: classData.name_zh ?? classData.name_en,
      name_en: item.choice.name_en,
      name_zh: item.choice.name_zh ?? item.choice.name_en,
      optionType: item.optionType as 'skill' | 'equipment',
      maxPicks: item.maxPicks,
      options: item.options,
    }))
}

export function fixedRacialSkillIds(
  race: RaceSummary | null,
  subraceId: string,
): string[] {
  if (!race) return []
  const traitIds = new Set<string>()
  try {
    for (const id of JSON.parse(race.traits_json ?? '[]') as string[]) {
      traitIds.add(id)
    }
  } catch {
    // Invalid legacy JSON contributes no fixed skill.
  }
  const subrace = race.subraces.find((item) => item.id === subraceId)
  try {
    for (const id of JSON.parse(subrace?.traits_json ?? '[]') as string[]) {
      traitIds.add(id)
    }
  } catch {
    // Invalid legacy JSON contributes no fixed skill.
  }
  return [...new Set(
    [...traitIds]
      .map((traitId) => TRAIT_SKILL_MAP[traitId])
      .filter((skillId): skillId is string => Boolean(skillId)),
  )]
}
