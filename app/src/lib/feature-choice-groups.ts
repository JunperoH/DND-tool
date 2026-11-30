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

export function isFeatureStepChoice(choice: Pick<RuleChoiceSummary, 'choice_type' | 'name_en'>): boolean {
  // Subclasses have their own selector; ASIs belong to the Feats step.
  return !['Spell', 'Archetype', 'Ability Score Improvement'].includes(choice.choice_type)
    && choice.name_en !== 'Ability Score Improvement'
}

export function isActiveFeatureChoice(choice: Pick<RuleChoiceSummary, 'owner_id' | 'condition_json'>, activeFeatureIds: ReadonlySet<string>): boolean {
  // Tasha's Infuse Item owns twelve conditional item selectors. Only the
  // selector belonging to an actually learned Replicate Magic Item is active.
  if (choice.owner_id !== 'artificer--infuse-item--lvl2') return true
  const condition = JSON.parse(choice.condition_json ?? '{}') as { requirements?: string }
  const match = condition.requirements?.match(/^ID_WOTC_TCOE_CLASS_FEATURE_ARTIFICER_INFUSION_REPLICATE_MAGIC_ITEM(_\d+)?$/)
  return !match || activeFeatureIds.has(`tcoe2020--artificer-infusion-replicate-magic-item${match[1]?.replace('_', '-') ?? ''}`)
}

export function abilityImprovementOpportunities(features: FeatureSummary[], classLevel: number): Array<{ featureId: string; level: number }> {
  const opportunities = new Map<number, string>()
  for (const feature of features) {
    if (feature.subclass_id || feature.level > classLevel || !feature.name_en.includes('Ability Score Improvement')) continue
    // Some sources repeat feature rows; others put later grants in choices.
    const levels = [feature.level, ...(feature.choices ?? [])
      .filter(choice => choice.choice_type === 'Ability Score Improvement' || choice.name_en === 'Ability Score Improvement')
      .map(choice => choice.level)]
    for (const level of levels) if (level <= classLevel) opportunities.set(level, feature.id)
  }
  return [...opportunities].sort(([left], [right]) => left - right).map(([level, featureId]) => ({ featureId, level }))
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

export function isOptionalChoice(choice: Pick<RuleChoiceSummary, 'condition_json'>): boolean {
  try {
    const condition = JSON.parse(choice.condition_json ?? '{}') as {
      optional?: unknown
    }
    return condition.optional === true || condition.optional === 'true'
  } catch {
    return false
  }
}

export function optionMinimumLevel(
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

export function grantedClassFeatures(
  features: FeatureSummary[],
  optionIds: ReadonlySet<string>,
): FeatureSummary[] {
  return features.filter((feature) =>
    !optionIds.has(feature.id)
    && feature.feature_type !== 'class_option'
    && feature.feature_type !== 'subclass_option'
    && !feature.name_en.includes('Ability Score Improvement'))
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
      if (!isFeatureStepChoice(choice) || !isActiveFeatureChoice(choice, activeFeatureIds)) continue
      const infusionLearning = owner.id === 'artificer--infuse-item--lvl2' && choice.name_en.startsWith('Artificer Infusion (Level ')
      // A level-up replacement may change an earlier learned infusion to an
      // option unlocked now; the server accounts for the replacement event.
      const options = infusionLearning
        ? [...new Map((owner.choices ?? []).filter(row => row.name_en.startsWith('Artificer Infusion (Level '))
          .flatMap(row => optionsForChoice(row, resolvedOptions)).map(option => [option.option_id, option])).values()]
        : optionsForChoice(choice, resolvedOptions)
      for (const option of options) {
        if (option.option_type === 'class_feature') {
          optionFeatureIds.add(option.option_id)
        }
      }

      const eligibleOptions = options.filter((option) =>
        optionMinimumLevel(
          option,
          featureById.get(option.option_id),
        ) <= (infusionLearning ? classLevel : choice.level))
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

  const passiveFeatures = grantedClassFeatures(features, optionFeatureIds)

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
