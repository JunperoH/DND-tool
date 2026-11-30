import type {
  RaceDetail,
  RuleChoiceOptionSummary,
  RuleChoiceSummary,
} from '@/lib/api'
import type { AbilityKey } from '@/engine/types'
import { subraceOverrides } from '../engine/ancestry.js'

export const RACE_CHOICE_OWNER_TYPES = ['race', 'subrace', 'race_trait']

const CHOICE_LABELS: Record<string, string> = {
  'choice--race--half-elf--0--1': '自选属性加值',
  'choice--race--half-elf--0--2': '额外语言',
  'choice--race--human--0--1': '额外语言',
  'choice--race-trait--cantrip--0--1': '高等精灵戏法',
  'choice--race-trait--draconic-ancestry--0--1': '龙脉血统',
  'choice--race-trait--extra-language--0--1': '额外语言',
  'choice--race-trait--skill-versatility--0--1': '技能多样',
  'choice--race-trait--tool-proficiency--0--1': '工具熟练',
  'choice--subrace--variant-human--0--1': '自选属性加值',
  'choice--subrace--variant-human--0--2': '技能熟练',
  'choice--subrace--variant-human--0--3': '专长',
}

const TYPE_LABELS: Record<string, string> = {
  Feat: '专长',
  Language: '额外语言',
  Proficiency: '熟练项',
  'Racial Trait': '种族特性',
  Spell: '法术',
}

export interface RaceChoiceGroup {
  choiceId: string
  ownerType: string
  ownerId: string
  name_en: string
  name_zh: string
  maxPicks: number
  options: RuleChoiceOptionSummary[]
  conditionJson?: string | null
}

const SKILL_ABILITIES: Record<string, AbilityKey> = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
}

export function skillAbilityIdForOption(
  option: RuleChoiceOptionSummary,
): AbilityKey | null {
  if (option.option_type !== 'skill') return null
  try {
    const metadata = JSON.parse(option.metadata_json ?? '{}') as {
      ability_id?: string
    }
    if (metadata.ability_id && ['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(metadata.ability_id)) {
      return metadata.ability_id as AbilityKey
    }
  } catch {
    // Fall back to the canonical skill-to-ability mapping below.
  }
  return SKILL_ABILITIES[option.option_id] ?? null
}

function selectableChoice(choice: RuleChoiceSummary): boolean {
  return choice.choice_type !== 'Race Variant'
    && choice.choice_type !== 'Sub Race'
}

/**
 * Collect choices that apply to the selected race/subrace. Subrace selection
 * itself remains handled by the existing subrace cards, so those database
 * choices are intentionally excluded here.
 */
export function activeRaceChoices(
  race: RaceDetail,
  subraceId: string,
): RuleChoiceSummary[] {
  const subrace = race.subraces.find((item) => item.id === subraceId)
  const replaced = subraceOverrides(subrace).replaceTraits ?? []
  const traits = new Map(
    [...race.traits.filter(trait => !replaced.includes(trait.id)),
      ...(subrace?.traits ?? []).filter(trait => !replaced.includes(trait.id))].map((trait) => [
      trait.id,
      trait,
    ]),
  )
  const choices = [
    ...(race.choices ?? []),
    ...(subrace?.choices ?? []),
    ...[...traits.values()].flatMap((trait) => trait.choices ?? []),
  ]

  return [...new Map(
    choices
      .filter(selectableChoice)
      .map((choice) => [choice.id, choice]),
  ).values()]
}

export function buildRaceChoiceGroups(
  choices: RuleChoiceSummary[],
  resolvedOptions: ReadonlyMap<string, RuleChoiceOptionSummary[]>,
): RaceChoiceGroup[] {
  return choices
    .map((choice) => ({
      choiceId: choice.id,
      ownerType: choice.owner_type,
      ownerId: choice.owner_id,
      name_en: choice.name_en,
      name_zh: choice.name_zh
        ?? CHOICE_LABELS[choice.id]
        ?? TYPE_LABELS[choice.choice_type]
        ?? choice.name_en,
      maxPicks: choice.choose_count,
      conditionJson: choice.condition_json ?? undefined,
      options: (choice.options?.length ?? 0) > 0
        ? choice.options ?? []
        : resolvedOptions.get(choice.id) ?? [],
    }))
    .filter((group) => group.options.length > 0)
}
