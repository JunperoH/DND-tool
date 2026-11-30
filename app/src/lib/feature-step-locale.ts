import type { FeatSummary } from './api'
import { ruleSourceLabel } from './source-labels.js'

const MESSAGES: Record<string, string> = {
  '请先选择职业': 'Choose a class first.',
  '正在加载职业特性…': 'Loading class features…',
  '职业特性加载失败，请重新加载': 'Could not load class features. Please retry.',
  '请为已解锁的职业选择子职业': 'Choose a subclass for each class that has unlocked one.',
  '请完成全部职业特性选择': 'Complete all class feature choices.',
  '正在加载属性提升与专长…': 'Loading ability improvements and feats…',
  '属性提升与专长加载失败，请重新加载': 'Could not load ability improvements and feats. Please retry.',
  '请选择种族赠予的专长': 'Choose the feat granted by your race.',
  '请完成全部属性提升或专长选择': 'Complete every ability improvement or feat choice.',
  '正在加载专长附带选择…': 'Loading feat choices…',
  '专长附带选择加载失败，请重新加载': 'Could not load feat choices. Please retry.',
  '请完成全部专长附带选择': 'Complete all choices granted by your feats.',
}

/** Stored validation text remains stable; translate when the current UI renders. */
export function featureStepMessage(message: string, locale: string): string {
  return locale.startsWith('zh') ? message : MESSAGES[message] ?? message
}

export function featureStepName(
  entity: { name_en?: string | null; name_zh?: string | null },
  locale: string,
  fallback = '',
): string {
  return locale.startsWith('zh')
    ? entity.name_zh || entity.name_en || fallback
    : entity.name_en || entity.name_zh || fallback
}

export function featureStepDescription(
  entity: { description_en?: string | null; description_zh?: string | null },
  locale: string,
): string {
  if (locale.startsWith('zh')) return entity.description_zh || (entity.description_en ? `暂无中文译文，以下为英文原文：${entity.description_en}` : '')
  return entity.description_en || (entity.description_zh ? `English text is unavailable; showing the Chinese source: ${entity.description_zh}` : '')
}

const SOURCE_NAMES: Record<string, string> = {
  phb2014: "Player’s Handbook 2014",
  xgte2017: "Xanathar’s Guide to Everything",
  tcoe2020: "Tasha’s Cauldron of Everything",
  mtof2018: "Mordenkainen’s Tome of Foes",
  vgm2016: "Volo’s Guide to Monsters",
  motm2022: 'Monsters of the Multiverse',
  ftod2021: "Fizban’s Treasury of Dragons",
  gotg2023: 'Bigby Presents: Glory of the Giants',
}

export function featureStepSource(source: string | undefined, locale: string): string {
  return locale.startsWith('zh') ? ruleSourceLabel(source) : SOURCE_NAMES[source ?? ''] ?? source ?? 'Unknown source'
}

export function featureChoiceWarning(message: string, locale: string): string {
  if (locale.startsWith('zh') || !/[\u3400-\u9fff]/u.test(message)) return message
  if (message.includes('野兽属性表')) return 'Beast statistics are not available in this rules library. Enter the companion name manually.'
  if (message.includes('专长先决条件')) return 'Check feat prerequisites against the character’s abilities, proficiencies and spellcasting.'
  if (message.includes('没有解析出候选项')) return 'No options could be resolved for this choice.'
  if (message.includes('尚未实现动态选择类型')) return 'This type of dynamic rule choice is not supported yet.'
  return 'This rule choice needs manual review. Consult the feature rules.'
}

const ABILITY_NAMES: Record<string, string> = { 力量: 'Strength', 敏捷: 'Dexterity', 体质: 'Constitution', 智力: 'Intelligence', 感知: 'Wisdom', 魅力: 'Charisma' }

export function featPrerequisiteMessage(reason: string, feat: Pick<FeatSummary, 'prerequisite_en'>, locale: string): string {
  if (locale.startsWith('zh')) return reason
  const pair = reason.match(/^需要(.+)或(.+)达到 (\d+)$/u)
  if (pair) return `Requires ${ABILITY_NAMES[pair[1]] ?? pair[1]} or ${ABILITY_NAMES[pair[2]] ?? pair[2]} ${pair[3]} or higher.`
  const ability = reason.match(/^需要(.+)达到 (\d+)（当前 (\d+)）$/u)
  if (ability) return `Requires ${ABILITY_NAMES[ability[1]] ?? ability[1]} ${ability[2]} or higher (currently ${ability[3]}).`
  const armor = reason.match(/^需要(轻甲|中甲|重甲)熟练$/u)
  if (armor) return `Requires proficiency with ${{ 轻甲: 'light', 中甲: 'medium', 重甲: 'heavy' }[armor[1]]} armor.`
  if (reason === '需要拥有施法或契约魔法特性') return 'Requires the Spellcasting or Pact Magic feature.'
  if (reason === '需要能够施展至少一个法术') return 'Requires the ability to cast at least one spell.'
  if (reason === '需要地底侏儒种族') return 'Requires the Deep Gnome race.'
  if (reason.startsWith('暂时无法自动验证先决条件')) return `This prerequisite cannot be verified automatically: ${feat.prerequisite_en || 'consult the feat rules'}`
  return reason
}
