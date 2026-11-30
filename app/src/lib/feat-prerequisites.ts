import type {FeatData} from '../engine/types.js'
import { STRIXHAVEN_INITIATE } from '../engine/strixhaven.js'
type FeatSummary=Pick<FeatData,'prerequisite_en'|'prerequisite_zh'|'ability_increase_json'>
import {
  ABILITY_KEYS,
  type AbilityBonus,
  type AbilityKey,
  type AbilityScores,
  type CharacterClass,
  type ClassData,
  type LevelChoice,
  parseJson,
} from '../engine/types.js'
import {
  applyLevelChoiceBonuses,
  applyRacialBonuses,
} from '../engine/ability-scores.js'
import { getMulticlassProficiencies } from '../engine/multiclass.js'
import {
  getCantripCount,
  getSingleClassSlots,
  getSpellcastingType,
} from '../engine/spell-slots.js'

const ABILITY_BY_NAME: Record<string, AbilityKey> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
}

const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
}

export interface FeatPrerequisiteContext {
  abilityScores: AbilityScores
  armorProficiencies: ReadonlySet<string>
  canCastSpell: boolean
  hasSpellcastingFeature?: boolean
  raceIds?: readonly string[]
  characterLevel?: number
  featIds?: readonly string[]
}

export interface FeatPrerequisiteResult {
  met: boolean
  reasons: string[]
}

function normalizedArmor(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, '')
}

export function normalizedArmorProficiencies(
  values: readonly string[],
): Set<string> {
  const result = new Set(values.map(normalizedArmor))
  if (result.has('allarmor')) {
    result.add('light')
    result.add('medium')
    result.add('heavy')
  }
  return result
}

export function characterArmorProficiencies(
  classes: readonly CharacterClass[],
  classDataMap: ReadonlyMap<string, ClassData>,
  selectedFeatIds: readonly string[] = [],
): Set<string> {
  const values: string[] = []
  classes.forEach((characterClass, index) => {
    const classData = classDataMap.get(characterClass.classId)
    if (!classData) return
    if (index === 0) {
      values.push(...parseJson<string[]>(classData.armor_prof_json, []))
    } else {
      values.push(...getMulticlassProficiencies(classData).armor)
    }
  })
  if (selectedFeatIds.includes('lightly-armored')) values.push('light')
  if (selectedFeatIds.includes('moderately-armored')) {
    values.push('medium', 'shields')
  }
  if (selectedFeatIds.includes('heavily-armored')) values.push('heavy')
  return normalizedArmorProficiencies(values)
}

export function hasClassSpellcastingCapability(
  classes: readonly CharacterClass[],
  classDataMap: ReadonlyMap<string, ClassData>,
): boolean {
  return classes.some((characterClass) => {
    const classData = classDataMap.get(characterClass.classId)
    if (!classData) return false
    const spellcastingType = getSpellcastingType(characterClass, classData)
    if (!spellcastingType || spellcastingType === 'none') return false
    const normalizedClass = {
      ...classData,
      spellcasting_type: spellcastingType,
      spellcasting_ability_id: spellcastingType === 'tertiary'
        ? 'int'
        : classData.spellcasting_ability_id,
    }
    return getCantripCount(
      characterClass.classId,
      characterClass.level,
      characterClass.subclassId,
    ) > 0 || getSingleClassSlots(
      normalizedClass,
      characterClass.level,
      characterClass.subclassId,
    ).some((count) => count > 0)
  })
}

/**
 * PHB 2014 contains twelve feats with prerequisites. Their English source text is
 * intentionally used as the machine-readable contract; the Chinese text stays
 * presentation-only.
 */
export function checkFeatPrerequisites(
  feat: Pick<FeatSummary, 'prerequisite_en' | 'prerequisite_zh'>,
  context: FeatPrerequisiteContext,
): FeatPrerequisiteResult {
  const prerequisite = feat.prerequisite_en?.trim() ?? ''
  if (!prerequisite) return { met: true, reasons: [] }

  const collegeFeat = prerequisite.match(/^Level (\d+) and Strixhaven Initiate$/i)
  if (collegeFeat) {
    const minimum = Number(collegeFeat[1])
    const reasons = [
      ...((context.characterLevel ?? 0) < minimum ? [`需要角色达到 ${minimum} 级`] : []),
      ...(!context.featIds?.includes(STRIXHAVEN_INITIATE) ? ['需要斯翠海文启蒙专长'] : []),
    ]
    return { met: reasons.length === 0, reasons }
  }

  const abilityPair = prerequisite.match(
    /^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) or (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) (\d+) or higher$/i,
  )
  if (abilityPair) {
    const left = ABILITY_BY_NAME[abilityPair[1].toLowerCase()]
    const right = ABILITY_BY_NAME[abilityPair[2].toLowerCase()]
    const minimum = Number(abilityPair[3])
    const met = context.abilityScores[left] >= minimum
      || context.abilityScores[right] >= minimum
    return {
      met,
      reasons: met
        ? []
        : [`需要${ABILITY_LABELS[left]}或${ABILITY_LABELS[right]}达到 ${minimum}`],
    }
  }

  const ability = prerequisite.match(
    /^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) (\d+) or higher$/i,
  )
  if (ability) {
    const key = ABILITY_BY_NAME[ability[1].toLowerCase()]
    const minimum = Number(ability[2])
    const actual = context.abilityScores[key]
    return {
      met: actual >= minimum,
      reasons: actual >= minimum
        ? []
        : [`需要${ABILITY_LABELS[key]}达到 ${minimum}（当前 ${actual}）`],
    }
  }

  const armor = prerequisite.match(/^Proficiency with (light|medium|heavy) armor$/i)
  if (armor) {
    const armorId = normalizedArmor(armor[1])
    const met = context.armorProficiencies.has(armorId)
    const label = armorId === 'light' ? '轻甲' : armorId === 'medium' ? '中甲' : '重甲'
    return {
      met,
      reasons: met ? [] : [`需要${label}熟练`],
    }
  }

  if (/^Spellcasting or Pact Magic feature$/i.test(prerequisite)) {
    const met = context.hasSpellcastingFeature === true
    return { met, reasons: met ? [] : ['需要拥有施法或契约魔法特性'] }
  }

  if (/ability to cast at least one spell/i.test(prerequisite)) {
    return {
      met: context.canCastSpell,
      reasons: context.canCastSpell ? [] : ['需要能够施展至少一个法术'],
    }
  }

  if (/^(Deep Gnome|Svirfneblin)$/i.test(prerequisite)) {
    const met = (context.raceIds ?? []).some((value) =>
      value.toLowerCase().replace(/[^a-z]/g, '').endsWith('deepgnome')
      || value.toLowerCase().replace(/[^a-z]/g, '').endsWith('svirfneblin'))
    return {
      met,
      reasons: met ? [] : ['需要地底侏儒种族'],
    }
  }

  return {
    met: false,
    reasons: [
      `暂时无法自动验证先决条件：${feat.prerequisite_zh || prerequisite}`,
    ],
  }
}

export function featAbilityIncreases(
  feat: Pick<FeatSummary, 'ability_increase_json'>,
): Partial<Record<AbilityKey, number>> {
  if (!feat.ability_increase_json) return {}
  try {
    const parsed = JSON.parse(feat.ability_increase_json) as Record<string, unknown>
    return Object.fromEntries(
      Object.entries(parsed)
        .filter(([key, value]) =>
          ABILITY_KEYS.includes(key as AbilityKey)
          && Number.isFinite(Number(value))
          && Number(value) > 0)
        .map(([key, value]) => [key, Number(value)]),
    )
  } catch {
    return {}
  }
}

export function applyAbilityIncreases(
  scores: AbilityScores,
  increases: Partial<Record<AbilityKey, number>>,
): AbilityScores {
  const result = { ...scores }
  for (const key of ABILITY_KEYS) {
    const increase = Math.max(0, Math.floor(increases[key] ?? 0))
    result[key] = Math.min(20, result[key] + increase)
  }
  return result
}

export function computeFeatAwareAbilityScores(
  base: AbilityScores,
  racialBonuses: AbilityBonus[],
  levelChoices: LevelChoice[],
  selectedFeats: readonly FeatSummary[],
  selectedFeatAbilityIds: readonly string[],
): AbilityScores {
  let scores = applyRacialBonuses(base, racialBonuses)
  scores = applyLevelChoiceBonuses(scores, levelChoices)
  for (const feat of selectedFeats) {
    scores = applyAbilityIncreases(scores, featAbilityIncreases(feat))
  }
  for (const abilityId of selectedFeatAbilityIds) {
    if (!ABILITY_KEYS.includes(abilityId as AbilityKey)) continue
    scores = applyAbilityIncreases(scores, {
      [abilityId as AbilityKey]: 1,
    })
  }
  return scores
}
