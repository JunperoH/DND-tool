export type SpellCastingMethodKind = 'cantrip' | 'feature' | 'regular' | 'pact' | 'ritual'

export interface SpellCastingMethod {
  kind: SpellCastingMethodKind
  remaining?: number
  total?: number
  slotLevel?: number
}

export interface SpellCastingMethodOptions {
  spellLevel: number
  regularSlots: number[]
  regularSlotsUsed: number[]
  pactSlotsTotal: number
  pactSlotsUsed: number
  pactLevel: number
  ritual: boolean
  canRitualCast: boolean
  allowSpellSlots?: boolean
  featureCasting?: boolean
}

export type SpecialCastingNoticeKind =
  | 'alternative-resource'
  | 'expanded-list'
  | 'free-cast'
  | 'spellcasting'
  | 'slot-conversion'
  | 'slot-powered'
  | 'slot-recovery'
  | 'spell-modifier'

export interface SpecialCastingFeatureLike {
  feature_id?: string | null
  name?: string | null
  name_en?: string | null
  name_zh?: string | null
  description?: string | null
  description_en?: string | null
  description_zh?: string | null
}

export interface SpecialCastingNotice {
  id: string
  kind: SpecialCastingNoticeKind
  nameZh: string
  nameEn: string
  descriptionZh: string
  descriptionEn: string
}

const REACTION_CASTING_TIMES_ZH: Record<string, string> = {
  '1 reaction, which you take in response to being damaged by a creature within 60 feet of you that you can see':
    '1个反应，当你受到60尺内一个你能看见的生物造成的伤害时使用',
  '1 reaction, which you take when a humanoid you can see within 60 feet of you dies':
    '1个反应，当你能看见的60尺内一个类人生物死亡时使用',
  '1 reaction, which you take when you are hit by an attack or targeted by the':
    '1个反应，当一次攻击命中你，或你成为魔法飞弹的目标时使用',
  '1 reaction, which you take when you or a creature within 60 feet of you falls':
    '1个反应，当你或60尺内一个生物坠落时使用',
  '1 reaction, which you take when you see a creature within 60 feet of you casting a spell':
    '1个反应，当你看见60尺内一个生物施放法术时使用',
  '1 reaction, which you take when you take acid, cold, fire, lightning, or thunder damage':
    '1个反应，当你受到强酸、寒冷、火焰、闪电或雷鸣伤害时使用',
}

const SIMPLE_DURATION_ZH: Record<string, string> = {
  instantaneous: '立即',
  'until dispelled': '直至被解除',
  'until dispelled or triggered': '直至被解除或触发',
  special: '特殊',
  'instantaneous or 1 hour (see below)': '立即或1小时（见下文）',
}

function trimTerminalPeriod(value: string): string {
  return value.trim().replace(/\.$/, '')
}

function localizeTimeSpan(value: string): string {
  return value
    .replace(/\b(\d+)\s+bonus actions?\b/gi, '$1个附赠动作')
    .replace(/\b(\d+)\s+actions?\b/gi, '$1个动作')
    .replace(/\b(\d+)\s+reactions?\b/gi, '$1个反应')
    .replace(/\b(\d+)\s+rounds?\b/gi, '$1轮')
    .replace(/\b(\d+)\s+minutes?\b/gi, '$1分钟')
    .replace(/\b(\d+)\s+hours?\b/gi, '$1小时')
    .replace(/\b(\d+)\s+days?\b/gi, '$1天')
}

export function localizeSpellCastingTime(
  value: string | null | undefined,
  locale: 'zh' | 'en',
): string {
  if (!value) return ''
  const normalized = trimTerminalPeriod(value)
  if (locale === 'en') return normalized
  const reaction = REACTION_CASTING_TIMES_ZH[normalized.toLowerCase()]
  if (reaction) return reaction
  return localizeTimeSpan(normalized).replace(/\s+or\s+/gi, '或')
}

export function localizeSpellDuration(
  value: string | null | undefined,
  locale: 'zh' | 'en',
): string {
  if (!value) return ''
  const normalized = trimTerminalPeriod(value)
  if (locale === 'en') return normalized
  const lower = normalized.toLowerCase()
  const simple = SIMPLE_DURATION_ZH[lower]
  if (simple) return simple

  const concentration = normalized.match(/^Concentration,\s*up to\s+(.+)$/i)
  if (concentration) return `专注，至多${localizeTimeSpan(concentration[1])}`
  const upTo = normalized.match(/^Up to\s+(.+)$/i)
  if (upTo) return `至多${localizeTimeSpan(upTo[1])}`
  return localizeTimeSpan(normalized)
}

export function localizeSpellRange(
  value: string | null | undefined,
  locale: 'zh' | 'en',
): string {
  if (!value) return ''
  const normalized = trimTerminalPeriod(value)
  if (locale === 'en') return normalized
  const exact: Record<string, string> = {
    self: '自身',
    sight: '视线',
    special: '特殊',
    touch: '接触',
    unlimited: '无限',
  }
  const simple = exact[normalized.toLowerCase()]
  if (simple) return simple

  const selfArea = normalized.match(/^Self\s*\((.+)\)$/i)
  if (selfArea) {
    const area = selfArea[1]
      .replace(/(\d+)[- ]foot(?:-radius)?\s+hemisphere/gi, '$1尺半球')
      .replace(/(\d+)[- ]foot(?:-radius)?\s+sphere/gi, '$1尺球形')
      .replace(/(\d+)[- ]foot(?:-radius)?\s+radius/gi, '$1尺半径')
      .replace(/(\d+)[- ]foot-radius/gi, '$1尺半径')
      .replace(/(\d+)[- ]foot\s+cone/gi, '$1尺锥形')
      .replace(/(\d+)[- ]foot\s+cube/gi, '$1尺立方体')
      .replace(/(\d+)[- ]foot\s+line/gi, '$1尺线形')
      .replace(/(\d+)[- ]mile\s+radius/gi, '$1英里半径')
    return `自身（${area}）`
  }

  return normalized
    .replace(/\b(\d+)\s+feet\b/gi, '$1尺')
    .replace(/\b(\d+)\s+miles?\b/gi, '$1英里')
}

export function localizeSpellComponents(
  value: string | null | undefined,
  locale: 'zh' | 'en',
): string {
  if (!value) return ''
  let components: string[]
  try {
    const parsed = JSON.parse(value) as unknown
    components = Array.isArray(parsed) ? parsed.map(String) : [value]
  } catch {
    components = value.split(',').map((part) => part.trim()).filter(Boolean)
  }
  if (locale === 'en') return components.join('、')
  const labels: Record<string, string> = { V: '言语', S: '姿势', M: '材料' }
  return components.map((component) => labels[component] ?? component).join('、')
}

export function getSpellCastingMethods(
  options: SpellCastingMethodOptions,
): SpellCastingMethod[] {
  if (options.spellLevel <= 0) return [{ kind: 'cantrip' }]

  const methods: SpellCastingMethod[] = []
  const allowSpellSlots = options.allowSpellSlots ?? true
  const eligibleRegular = allowSpellSlots ? options.regularSlots
    .map((total, index) => ({
      slotLevel: index + 1,
      total,
      remaining: Math.max(0, total - (options.regularSlotsUsed[index] ?? 0)),
    }))
    .filter((slot) => slot.slotLevel >= options.spellLevel && slot.total > 0) : []
  const regularTotal = eligibleRegular.reduce((sum, slot) => sum + slot.total, 0)
  if (regularTotal > 0) {
    methods.push({
      kind: 'regular',
      remaining: eligibleRegular.reduce((sum, slot) => sum + slot.remaining, 0),
      total: regularTotal,
    })
  }

  if (allowSpellSlots && options.pactSlotsTotal > 0 && options.pactLevel >= options.spellLevel) {
    methods.push({
      kind: 'pact',
      remaining: Math.max(0, options.pactSlotsTotal - options.pactSlotsUsed),
      total: options.pactSlotsTotal,
      slotLevel: options.pactLevel,
    })
  }
  if (options.featureCasting) methods.push({ kind: 'feature' })
  if (allowSpellSlots && options.ritual && options.canRitualCast) methods.push({ kind: 'ritual' })
  return methods
}

function displayName(feature: SpecialCastingFeatureLike, locale: 'zh' | 'en'): string {
  if (locale === 'zh') return feature.name_zh || feature.name || feature.name_en || feature.feature_id || ''
  return feature.name_en || feature.name || feature.name_zh || feature.feature_id || ''
}

function noticeCopy(kind: SpecialCastingNoticeKind): Pick<SpecialCastingNotice, 'descriptionZh' | 'descriptionEn'> {
  switch (kind) {
    case 'alternative-resource':
      return {
        descriptionZh: '部分指定法术可改用职业资源施放；具体消耗与限制见特性说明。',
        descriptionEn: 'Some specified spells can use a class resource instead; see the feature for costs and limits.',
      }
    case 'expanded-list':
      return {
        descriptionZh: '提供额外法术或扩展职业法术表；是否始终准备、是否计入已知法术以特性说明为准。',
        descriptionEn: 'Adds spells or expands a class spell list; preparation and spells-known rules follow the feature.',
      }
    case 'free-cast':
      return {
        descriptionZh: '包含不消耗法术位的施法方式；可用次数与恢复条件见特性说明。',
        descriptionEn: 'Includes a way to cast without a spell slot; see the feature for uses and recovery.',
      }
    case 'spellcasting':
      return {
        descriptionZh: '提供该职业的基础施法规则与法术位使用方式。',
        descriptionEn: 'Provides this class\'s core spellcasting and spell-slot rules.',
      }
    case 'slot-conversion':
      return {
        descriptionZh: '可以在法术位与职业资源之间转换；转换规则见特性说明。',
        descriptionEn: 'Converts between spell slots and a class resource; see the feature for the conversion rules.',
      }
    case 'slot-powered':
      return {
        descriptionZh: '该能力会消耗法术位，但不一定属于施放法术；结算按特性说明。',
        descriptionEn: 'This ability spends a spell slot but may not count as casting a spell; resolve it as described.',
      }
    case 'slot-recovery':
      return {
        descriptionZh: '可以额外恢复法术位；恢复数量、环位与休息条件见特性说明。',
        descriptionEn: 'Provides additional spell-slot recovery; see the feature for level, amount, and rest limits.',
      }
    case 'spell-modifier':
      return {
        descriptionZh: '会改变特定法术的施放条件或结算方式，但不会额外提供法术位。',
        descriptionEn: 'Changes how specified spells are cast or resolved, but does not provide an additional slot pool.',
      }
  }
}

function classifySpecialCastingFeature(
  feature: SpecialCastingFeatureLike,
): SpecialCastingNoticeKind | null {
  const id = (feature.feature_id ?? '').toLowerCase()
  const name = `${feature.name_en ?? ''} ${feature.name ?? ''}`.toLowerCase()
  const description = `${feature.description_en ?? ''} ${feature.description ?? ''}`.toLowerCase()

  if (id === 'pact-magic') return null
  if (
    id.startsWith('spellcasting-')
    || /(?:^|--)spellcasting(?:--|$)/.test(id)
  ) return 'spellcasting'
  if (id.includes('psionic-sorcery')) return 'alternative-resource'
  if (id.includes('flexible-casting')) return 'slot-conversion'
  if (
    id.includes('expanded-spell-list')
    || id.includes('psionic-spells')
    || id.includes('clockwork-magic')
    || id.includes('oath-spells')
    || id.includes('circle-spells')
    || id.includes('domain-spells')
  ) return 'expanded-list'
  if (
    id.includes('arcane-recovery')
    || id.includes('natural-recovery')
    || id.includes('eldritch-master')
    || id.includes('harness-divine-power')
    || id.includes('expert-divination')
    || /regain (?:one |your )?expended spell slots?/.test(description)
  ) return 'slot-recovery'
  if (
    id.includes('mystic-arcanum')
    || id === 'spell-mastery'
    || id === 'signature-spell'
    || /without expending a spell slot/.test(description)
  ) return 'free-cast'
  if (
    id === 'divine-smite'
    || id.includes('combat-wild-shape')
    || id === 'primeval-awareness'
    || id.includes('song-of-defense')
    || id.includes('eldritch-smite')
    || /expend (?:one |a )spell slot/.test(description)
  ) return 'slot-powered'
  if (
    id.includes('metamagic-')
    || id === 'war-caster'
    || id === 'spell-sniper'
    || id.includes('elemental-adept')
    || (
      id.startsWith('eldritch-invocation-')
      && /\b(?:cast|spell|eldritch blast)\b/.test(description)
    )
  ) return 'spell-modifier'
  if (/mystic arcanum|spell mastery|signature spell/.test(name)) return 'free-cast'
  return null
}

export function getSpecialCastingNotices(
  features: SpecialCastingFeatureLike[],
  locale: 'zh' | 'en',
): SpecialCastingNotice[] {
  const seen = new Set<string>()
  const notices: SpecialCastingNotice[] = []
  for (const feature of features) {
    const kind = classifySpecialCastingFeature(feature)
    if (!kind) continue
    const id = feature.feature_id || feature.name_en || feature.name || `${kind}-${notices.length}`
    if (seen.has(id)) continue
    seen.add(id)
    const copy = noticeCopy(kind)
    notices.push({
      id,
      kind,
      nameZh: displayName(feature, 'zh'),
      nameEn: displayName(feature, 'en'),
      ...copy,
    })
  }
  return notices.sort((a, b) => (
    (locale === 'zh' ? a.nameZh : a.nameEn).localeCompare(locale === 'zh' ? b.nameZh : b.nameEn)
  ))
}
