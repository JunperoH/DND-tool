import type {
  FeatureSummary,
  RuleChoiceOptionSummary,
  RuleChoiceSummary,
} from '@/lib/api'

export const STRUCTURED_FEATURE_CHOICE_TYPES = new Set([
  'Archetype Feature',
  'Class Feature',
])

export interface FeatureChoiceOptionView {
  id: string
  optionType: string
  name_en: string
  name_zh: string | null
  description_zh: string | null
  metadata_json: string | null
}

export interface StructuredFeatureChoiceGroup {
  choiceId: string
  choiceType: string
  ownerId: string
  classId: string
  className: string
  name_en: string
  name_zh: string | null
  level: number
  maxPicks: number
  minPicks: number
  replaceCount: number
  options: FeatureChoiceOptionView[]
  allowCustom: boolean
}

export interface StructuredFeatureResult {
  passiveFeatures: FeatureSummary[]
  choiceGroups: StructuredFeatureChoiceGroup[]
}

export type ResolvedOptionMap = ReadonlyMap<string, RuleChoiceOptionSummary[]>

export function deriveActiveFeatureIds(
  features: FeatureSummary[],
  selections: Record<string, Array<{ id: string; optionType?: string }>>,
): Set<string> {
  const featureById = new Map(features.map((feature) => [feature.id, feature]))
  const active = new Set(
    features
      .filter((feature) =>
        feature.feature_type !== 'class_option'
        && feature.feature_type !== 'subclass_option')
      .map((feature) => feature.id),
  )
  for (const choices of Object.values(selections)) {
    for (const choice of choices) {
      if (
        featureById.has(choice.id)
        && (choice.optionType === undefined || choice.optionType === 'class_feature')
      ) {
        active.add(choice.id)
      }
    }
  }

  const pending = [...active]
  while (pending.length > 0) {
    const featureId = pending.pop()!
    const feature = featureById.get(featureId)
    for (const grant of feature?.grants ?? []) {
      if (
        grant.granted_type !== 'class_feature'
        || !featureById.has(grant.granted_id)
        || active.has(grant.granted_id)
      ) continue
      active.add(grant.granted_id)
      pending.push(grant.granted_id)
    }
  }
  return active
}

export function isStructuredFeatureChoice(choice: RuleChoiceSummary): boolean {
  if (STRUCTURED_FEATURE_CHOICE_TYPES.has(choice.choice_type)) return true
  return (choice.options ?? []).some(
    (option) => option.option_type === 'class_feature',
  )
}

export function isFeatureStepChoice(choice: RuleChoiceSummary): boolean {
  return choice.choice_type !== 'Spell'
}

function optionsForChoice(
  choice: RuleChoiceSummary,
  resolvedOptions: ResolvedOptionMap,
): RuleChoiceOptionSummary[] {
  const options = (choice.options?.length ?? 0) > 0
    ? choice.options ?? []
    : resolvedOptions.get(choice.id) ?? []
  return isStructuredFeatureChoice(choice)
    ? options.filter((option) => option.option_type === 'class_feature')
    : options.filter((option) => option.option_type !== 'spell')
}

function isOptionalChoice(choice: RuleChoiceSummary): boolean {
  try {
    const condition = JSON.parse(choice.condition_json ?? '{}') as {
      optional?: unknown
    }
    return condition.optional === true || condition.optional === 'true'
  } catch {
    return false
  }
}

function optionMinimumLevel(
  option: RuleChoiceOptionSummary,
  feature: FeatureSummary | undefined,
): number {
  if (option.metadata_json) {
    try {
      const metadata = JSON.parse(option.metadata_json) as {
        min_level?: unknown
      }
      const value = Number(metadata.min_level)
      if (Number.isFinite(value) && value > 0) return value
    } catch {
      // Fall through to the source feature text.
    }
  }
  const prerequisite = feature?.description_en?.match(
    /Prerequisite:\s*(\d+)(?:st|nd|rd|th)\s+level/i,
  )
  return prerequisite ? Number(prerequisite[1]) : feature?.level ?? 0
}

export function buildStructuredFeatureResult(
  features: FeatureSummary[],
  classId: string,
  className: string,
  classLevel: number,
  resolvedOptions: ResolvedOptionMap = new Map(),
  customChoiceIds: ReadonlySet<string> = new Set(),
  activeFeatureIds: ReadonlySet<string> = deriveActiveFeatureIds(features, {}),
): StructuredFeatureResult {
  const featureById = new Map(features.map((feature) => [feature.id, feature]))
  const optionFeatureIds = new Set<string>()
  const choiceGroups: StructuredFeatureChoiceGroup[] = []

  for (const owner of features) {
    if (!activeFeatureIds.has(owner.id)) continue
    for (const choice of owner.choices ?? []) {
      if (!isFeatureStepChoice(choice)) continue
      const options = optionsForChoice(choice, resolvedOptions)
      for (const option of options) {
        if (option.option_type === 'class_feature') {
          optionFeatureIds.add(option.option_id)
        }
      }

      const eligibleOptions = options.filter((option) =>
        optionMinimumLevel(
          option,
          featureById.get(option.option_id),
        ) <= choice.level)
      const allowCustom = customChoiceIds.has(choice.id)
      if (
        choice.level > classLevel
        || (eligibleOptions.length === 0 && !allowCustom)
      ) continue
      choiceGroups.push({
        choiceId: choice.id,
        choiceType: choice.choice_type,
        ownerId: choice.owner_id,
        classId,
        className,
        name_en: choice.name_en,
        name_zh: choice.name_zh ?? owner.name_zh,
        level: choice.level,
        maxPicks: choice.choose_count,
        minPicks: isOptionalChoice(choice) ? 0 : choice.choose_count,
        replaceCount: choice.replace_count,
        allowCustom,
        options: eligibleOptions.map((option) => {
          const feature = featureById.get(option.option_id)
          return {
            id: option.option_id,
            optionType: option.option_type,
            name_en: option.name_en ?? feature?.name_en ?? option.option_id,
            name_zh: option.name_zh ?? feature?.name_zh ?? null,
            description_zh: feature?.description_zh ?? null,
            metadata_json: option.metadata_json,
          }
        }),
      })
    }
  }

  const passiveFeatures = features.filter((feature) =>
    !optionFeatureIds.has(feature.id)
    && feature.feature_type !== 'class_option'
    && feature.feature_type !== 'subclass_option'
    && !feature.name_en.includes('Ability Score Improvement'))

  choiceGroups.sort((left, right) =>
    left.level - right.level || left.choiceId.localeCompare(right.choiceId))

  return { passiveFeatures, choiceGroups }
}

export function selectedOptionIdsOutsideChoice(
  featureChoices: Record<string, { id: string }[]>,
  currentChoiceId: string,
): Set<string> {
  return new Set(
    Object.entries(featureChoices)
      .filter(([choiceId]) => choiceId !== currentChoiceId)
      .flatMap(([, options]) => options.map((option) => option.id)),
  )
}
