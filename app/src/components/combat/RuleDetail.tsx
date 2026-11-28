import { useEffect, useState } from 'react'
import type { RuleReferenceDetail, RuleReferenceKind } from '../../../shared/rule-reference'
import { damageLabels } from '../../../shared/combat-rolls'
import { api } from '@/lib/api'
import { localizeSpellCastingTime, localizeSpellComponents, localizeSpellDuration, localizeSpellRange } from '@/lib/spell-presentation'
import { FeatureDescriptionContent } from './FeatureRules'

type LoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: RuleReferenceDetail }

type MonsterEntry = { name: string; desc: string }
interface MonsterStatBlock {
  armor_class: { value: number }[]
  hit_points: number
  hit_points_roll: string
  speed: Record<string, string | boolean>
  strength: number
  dexterity: number
  constitution: number
  intelligence: number
  wisdom: number
  charisma: number
  special_abilities?: MonsterEntry[]
  actions?: MonsterEntry[]
  reactions?: MonsterEntry[]
  legendary_actions?: MonsterEntry[]
}

function MonsterRule({ rule, zh }: { rule: RuleReferenceDetail; zh: boolean }) {
  const stats = JSON.parse(rule.stat_block_json ?? '{}') as MonsterStatBlock
  const sections = [
    [zh ? '特性' : 'Traits', stats.special_abilities],
    [zh ? '动作' : 'Actions', stats.actions],
    [zh ? '反应' : 'Reactions', stats.reactions],
    [zh ? '传奇动作' : 'Legendary actions', stats.legendary_actions],
  ] as const
  return <div className="space-y-3" data-testid="rule-lookup-detail">
    <p>{rule.size} · {rule.creature_type} · CR {rule.cr}</p>
    <p>AC {stats.armor_class?.[0]?.value} · HP {stats.hit_points} ({stats.hit_points_roll})</p>
    <p>{Object.entries(stats.speed ?? {}).map(([mode, value]) => typeof value === 'string' ? mode + ' ' + value : value ? mode : '').filter(Boolean).join(' · ')}</p>
    <p>STR {stats.strength} · DEX {stats.dexterity} · CON {stats.constitution} · INT {stats.intelligence} · WIS {stats.wisdom} · CHA {stats.charisma}</p>
    {sections.map(([heading, entries]) => entries?.length ? <section key={heading} className="space-y-1">
      <h4 className="font-semibold">{heading}</h4>
      {entries.map(entry => <p key={entry.name}><strong>{entry.name}</strong> {entry.desc}</p>)}
    </section> : null)}
  </div>
}

export function RuleDetail({ kind, id, zh }: { kind: RuleReferenceKind; id: string; zh: boolean }) {
  const [detail, setDetail] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    api.getRuleReference(kind, id).then(value => {
      if (current) setDetail({ status: 'ready', value })
    }, () => {
      if (current) setDetail({ status: 'error' })
    })
    return () => { current = false }
  }, [kind, id, attempt])

  const l = (cn: string, en: string) => zh ? cn : en
  if (detail.status === 'loading') return <p role="status">{l('正在读取规则…', 'Loading rule…')}</p>
  if (detail.status === 'error') return <div className="space-y-2">
    <p role="alert">{l('这条规则暂时无法加载。', 'This rule could not be loaded.')}</p>
    <button type="button" className="v3-small-button" onClick={() => { setDetail({ status: 'loading' }); setAttempt(attempt + 1) }}>{l('重试', 'Retry')}</button>
  </div>
  const rule = detail.value
  if (rule.kind === 'monster') return <MonsterRule rule={rule} zh={zh} />
  const locale = zh ? 'zh' : 'en'
  const description = zh ? rule.description_zh || rule.description_en : rule.description_en || rule.description_zh
  const higherLevels = zh ? rule.higher_level_zh || rule.higher_level_en : rule.higher_level_en || rule.higher_level_zh
  const embeddedUpcast = rule.kind === 'spell' ? description?.match(/(?:^|\s)升环施法[。:：]\s*(\S[\s\S]*)$/) : undefined
  const effect = embeddedUpcast ? description?.slice(0, embeddedUpcast.index).trim() : description
  // Some imported entries append the heading of the next spell after the upcast text.
  const upcast = (embeddedUpcast?.[1] || higherLevels)?.replace(/^升环施法[。:：]\s*/, '')
    .replace(/(?<=[。！？）])\s+[\p{Script=Han}·]+[｜|]\s*$/u, '').trim()
  const damageType = rule.damage_type_id && (damageLabels[rule.damage_type_id]?.[zh ? 0 : 1] ?? rule.damage_type_id)
  const facts = (rule.kind === 'spell' ? [
    [l('施法时间', 'Casting time'), localizeSpellCastingTime(rule.casting_time, locale)],
    [l('射程', 'Range'), localizeSpellRange(rule.range, locale)],
    [l('成分', 'Components'), localizeSpellComponents(rule.components, locale)],
    [l('持续时间', 'Duration'), localizeSpellDuration(rule.duration, locale)],
  ] : rule.kind === 'equipment' ? [
    [l('护甲等级', 'Armor Class'), rule.armor_class],
    [l('伤害', 'Damage'), [rule.damage_dice, damageType].filter(Boolean).join(' · ')],
    [l('重量', 'Weight'), rule.weight != null ? `${rule.weight} lb` : null],
    [l('稀有度', 'Rarity'), rule.rarity],
    [l('同调', 'Attunement'), rule.attunement],
    [l('最大充能', 'Maximum charges'), rule.max_charges],
  ] : []).filter(([, value]) => value != null && value !== '')

  return <div className="space-y-3" data-testid="rule-lookup-detail">
    {facts.length > 0 && <dl className="v3-rule-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {rule.kind === 'spell' && (rule.concentration === 1 || rule.ritual === 1) && <p className="v3-rule-qualifiers">
      {[rule.concentration === 1 && l('需专注', 'Concentration'), rule.ritual === 1 && l('可仪式施放', 'Ritual')].filter(Boolean).join(' · ')}
    </p>}
    {rule.kind === 'spell' && rule.material && <p className="whitespace-pre-line">{l('材料', 'Materials')} · {rule.material}</p>}
    {effect ? <FeatureDescriptionContent description={effect} featureId={rule.id} locale={locale} caption={(zh ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || rule.id} />
      : <p>{l('规则库暂无此条目的正文。', 'The rule library has no description for this entry.')}</p>}
    {rule.kind === 'spell' && upcast && <div className="space-y-1">
      <h4 className="font-semibold">{l('升环施法', 'At higher levels')}</h4><p className="whitespace-pre-line">{upcast}</p>
    </div>}
  </div>
}
