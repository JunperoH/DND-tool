import { RuleDetail } from './RuleDetail'
import { Tabs } from '@base-ui/react/tabs'
import { ChevronDown, ChevronRight, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RuleReferenceIndexEntry } from '../../../shared/rule-reference'
import { api } from '@/lib/api'
import { basicRules, type BasicRule } from '@/lib/basic-rule-reference'
import { matchesCharacterSearch } from '@/lib/character-search'
import { ruleDirectoryPath, type RuleDirectoryLabel } from '@/lib/rule-reference-directory'
import { ruleSourceLabel } from '@/lib/source-labels'
import { CombatDialog } from './CombatDialog'

const categories = [
  ['all', '全部', 'All'],
  ['basic', '基础规则', 'Basic rules'],
  ['spell', '法术', 'Spells'],
  ['feature', '职业特性', 'Class features'],
  ['feat', '专长', 'Feats'],
  ['equipment', '装备', 'Equipment'],
  ['condition', '状态', 'Conditions'],
  ['monster', '怪物', 'Monsters'],
] as const
type Category = typeof categories[number][0]
type RulebookEntry = RuleReferenceIndexEntry | BasicRule
type LoadState<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T }
type LookupResult = { entry: RulebookEntry; path: RuleDirectoryLabel[] }
type DirectoryGroup = { label: RuleDirectoryLabel; results: LookupResult[] }
type RuleListProps = {
  results: LookupResult[]
  zh: boolean
  category: Category
  expanded: string | null
  onExpand: (key: string | null) => void
}
const pageSize = 32

function ruleName(rule: RulebookEntry, zh: boolean) {
  return (zh ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || rule.id
}

function ruleSource(rule: RulebookEntry, zh: boolean) {
  return rule.source ? (zh ? ruleSourceLabel(rule.source) : rule.source.toUpperCase()) : ''
}

function ruleLevel(rule: RulebookEntry, zh: boolean) {
  if (rule.kind === 'monster' && rule.cr != null) return `CR ${formatCr(rule.cr)}`
  if (rule.level === null) return ''
  if (rule.kind === 'spell') return rule.level ? (zh ? `${rule.level}环` : `Level ${rule.level}`) : (zh ? '戏法' : 'Cantrip')
  return zh ? `${rule.level}级` : `Level ${rule.level}`
}

const fractionalCr = new Map([[0.125, '1/8'], [0.25, '1/4'], [0.5, '1/2']])
function formatCr(cr: number) {
  return fractionalCr.get(cr) ?? String(cr)
}

function groupRules(results: LookupResult[], depth: 0 | 1, zh: boolean) {
  const groups = new Map<string, DirectoryGroup>()
  for (const result of results) {
    const label = result.path[depth]
    if (!label) continue
    const group = groups.get(label.id)
    if (group) group.results.push(result)
    else groups.set(label.id, { label, results: [result] })
  }
  const language = zh ? 'zh' : 'en'
  const collator = new Intl.Collator(zh ? 'zh-CN' : 'en', { numeric: true, sensitivity: 'base' })
  return [...groups.values()].sort((a, b) =>
    (a.label.order ?? 0) - (b.label.order ?? 0) || collator.compare(a.label[language], b.label[language]))
}

function RuleDirectorySection({ group, zh, startOpen, id, children }: {
  group: DirectoryGroup; zh: boolean; startOpen: boolean; id: string; children: ReactNode
}) {
  const [open, setOpen] = useState(startOpen)
  return <details className="v3-rule-directory" data-testid={id} open={open}
    onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>
      <ChevronRight size={16} aria-hidden="true" />
      <strong>{zh ? group.label.zh : group.label.en}</strong>
      <span className="v3-rule-directory-count">{group.results.length}</span>
    </summary>
    {open && <div className="v3-rule-directory-content">{children}</div>}
  </details>
}

function RuleEntryList({ results, zh, category, expanded, onExpand }: RuleListProps) {
  const [limit, setLimit] = useState(pageSize)
  return <>
    {results.slice(0, limit).map(({ entry }) => {
      const key = `${entry.kind}:${entry.id}`
      const isExpanded = expanded === key
      const kind = categories.find(([value]) => value === entry.kind)
      const meta = [category === 'all' && kind && kind[zh ? 1 : 2], ruleLevel(entry, zh), ruleSource(entry, zh)].filter(Boolean).join(' · ')
      return <article key={key} className="v3-rule-entry" data-testid={`rule-entry-${key}`}>
        <button type="button" className="v3-rule-entry-button" aria-expanded={isExpanded}
          onClick={() => onExpand(isExpanded ? null : key)}>
          <span><strong>{ruleName(entry, zh)}</strong>{meta && <small>{meta}</small>}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {isExpanded && <div className="v3-rule-detail">
          {'description_zh' in entry ? <p data-testid="rule-lookup-detail">{zh ? entry.description_zh : entry.description_en}</p>
            : <RuleDetail kind={entry.kind} id={entry.id} zh={zh} />}
        </div>}
      </article>
    })}
    {results.length > limit && <button type="button" className="v3-small-button v3-rule-more" onClick={() => setLimit(limit + pageSize)}>
      {zh ? '显示更多' : 'Show more'}
    </button>}
  </>
}

function RuleDirectory({ results, searching, ...listProps }: RuleListProps & { searching: boolean }) {
  const { category, zh } = listProps
  return groupRules(results, 0, zh).map(group => {
    const id = `rule-directory-${category}:${group.label.id}`
    return <RuleDirectorySection key={id} id={id} group={group} zh={zh} startOpen={searching}>
      {category === 'spell' ? <RuleEntryList {...listProps} results={group.results} />
        : groupRules(group.results, 1, zh).map(subgroup =>
          <RuleDirectorySection key={subgroup.label.id} id={`${id}:${subgroup.label.id}`}
            group={subgroup} zh={zh} startOpen={searching}>
            <RuleEntryList {...listProps} results={subgroup.results} />
          </RuleDirectorySection>)}
    </RuleDirectorySection>
  })
}

export function RulesLookup({ zh, onClose }: { zh: boolean; onClose: () => void }) {
  const searchRef = useRef<HTMLInputElement>(null)
  const [index, setIndex] = useState<LoadState<RuleReferenceIndexEntry[]>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category>('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    api.getRuleReferenceIndex().then(value => {
      if (current) setIndex({ status: 'ready', value })
    }, () => {
      if (current) setIndex({ status: 'error' })
    })
    return () => { current = false }
  }, [attempt])

  const l = (cn: string, en: string) => zh ? cn : en
  const term = query.trim().toLowerCase()
  const matches = useMemo(() => {
    const collator = new Intl.Collator(zh ? 'zh-CN' : 'en', { numeric: true, sensitivity: 'base' })
    const serverEntries = index.status === 'ready' ? index.value : []
    const serverBasics = new Set(serverEntries.filter(entry => entry.kind === 'basic').map(entry => entry.id))
    const entries: RulebookEntry[] = [...basicRules.filter(entry => !serverBasics.has(entry.id)), ...serverEntries]
    const relevance = (entry: RulebookEntry) => {
      if (!term) return 0
      const names = [entry.name_zh?.toLowerCase(), entry.name_en?.toLowerCase(), entry.id]
      return names.includes(term) ? 0 : names.some(name => name?.startsWith(term)) ? 1 : 2
    }
    return entries.filter(entry => category === 'all' || entry.kind === category)
      .map(entry => ({ entry, path: entry.kind === 'basic' ? [] : ruleDirectoryPath(entry) }))
      .filter(({ entry, path }) => matchesCharacterSearch(term, entry.name_zh, entry.name_en, entry.id,
        entry.source, ruleSource(entry, true), entry.keywords, 'group_id' in entry ? entry.group_id : undefined,
        entry.kind === 'monster' && entry.cr != null ? ruleLevel(entry, zh) : undefined,
        ...path.flatMap(label => [label.id, label.zh, label.en])))
      .sort((a, b) => relevance(a.entry) - relevance(b.entry) || collator.compare(ruleName(a.entry, zh), ruleName(b.entry, zh)))
  }, [category, index, term, zh])
  const hasDirectory = category === 'spell' || category === 'feature' || category === 'equipment'
  const listProps = { results: matches, zh, category, expanded, onExpand: setExpanded }

  return <CombatDialog title={l('规则速查', 'Rules lookup')} closeLabel={l('关闭速查', 'Close lookup')}
    onClose={onClose} variant="lookup" initialFocusRef={searchRef}>
    <Tabs.Root className="v3-rule-book" value={category} onValueChange={value => { setCategory(value as Category); setExpanded(null) }}>
      <div className="v3-rule-toolbar">
        <label className="v3-search"><Search size={18} aria-hidden="true" />
          <input ref={searchRef} type="search" data-testid="rule-lookup-search" value={query}
            onChange={event => { setQuery(event.target.value); setExpanded(null) }}
            aria-label={l('搜索规则', 'Search rules')} placeholder={l('搜索规则名称、来源或目录…', 'Search rule names, sources, or groups…')} />
        </label>
        <Tabs.List className="v3-rule-tabs" aria-label={l('规则分类', 'Rule categories')} activateOnFocus>
          {categories.map(([value, cn, en]) => <Tabs.Tab key={value} value={value}>{l(cn, en)}</Tabs.Tab>)}
        </Tabs.List>
      </div>
      <Tabs.Panel key={`${category}:${term}`} value={category} className="v3-rule-results" data-testid="rule-lookup-results">
        {category !== 'basic' && index.status === 'loading' && <p className="v3-empty" role="status">{l('正在加载规则目录…', 'Loading rule index…')}</p>}
        {category !== 'basic' && index.status === 'error' && <div className="space-y-2">
          <p role="alert">{l('规则目录暂时无法加载。', 'The rule index could not be loaded.')}</p>
          <button type="button" className="v3-small-button" onClick={() => { setIndex({ status: 'loading' }); setAttempt(attempt + 1) }}>{l('重试', 'Retry')}</button>
        </div>}
        {(index.status === 'ready' || category === 'basic') && (matches.length ? <>
          <p className="v3-rule-count" role="status">{l(`${matches.length} 条规则`, `${matches.length} rules`)}</p>
          {hasDirectory ? <RuleDirectory {...listProps} searching={Boolean(term)} /> : <RuleEntryList {...listProps} />}
        </> : <p className="v3-empty" role="status">{l('这个分类里没有匹配的规则。', 'No matching rules in this category.')}</p>)}
      </Tabs.Panel>
    </Tabs.Root>
  </CombatDialog>
}
