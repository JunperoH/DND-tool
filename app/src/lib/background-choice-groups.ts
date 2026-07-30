import type {
  BackgroundSummary,
  RuleChoiceOptionSummary,
} from '@/lib/api'

export interface BackgroundChoiceGroup {
  choiceId: string
  ownerId: string
  name_en: string
  name_zh: string
  maxPicks: number
  options: RuleChoiceOptionSummary[]
}

export function buildBackgroundChoiceGroups(
  background: BackgroundSummary,
  resolvedOptions: ReadonlyMap<string, RuleChoiceOptionSummary[]>,
): BackgroundChoiceGroup[] {
  return (background.choices ?? [])
    .map((choice) => ({
      choiceId: choice.id,
      ownerId: choice.owner_id,
      name_en: choice.name_en,
      name_zh: choice.name_zh ?? choice.name_en,
      maxPicks: choice.choose_count,
      options: (choice.options?.length ?? 0) > 0
        ? choice.options ?? []
        : resolvedOptions.get(choice.id) ?? [],
    }))
    .filter((group) => group.options.length > 0)
}
