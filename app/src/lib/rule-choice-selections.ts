import type { FeatureChoice } from '@/stores/character-creation'

export type ChoiceSelectionMap = Record<string, FeatureChoice[]>

export function selectedChoicesByType(
  selections: ChoiceSelectionMap,
  optionType: string,
  ownerTypes?: readonly string[],
): FeatureChoice[] {
  const owners = ownerTypes ? new Set(ownerTypes) : null
  return Object.values(selections)
    .flat()
    .filter((choice) =>
      choice.optionType === optionType
      && (!owners || owners.has(choice.ownerType)),
    )
}

export function selectedOptionIdsByType(
  selections: ChoiceSelectionMap,
  optionType: string,
  ownerTypes?: readonly string[],
): string[] {
  return [...new Set(
    selectedChoicesByType(selections, optionType, ownerTypes)
      .map((choice) => choice.id),
  )]
}
