import { useState } from 'react'
import { BookOpen, ChevronDown, ChevronsDownUp, ChevronsUpDown, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CharacterRecord } from '@/lib/api'
import { featureSourceGroup, matchesCharacterSearch } from '@/lib/character-search'
import { FeatureDescriptionContent } from '@/components/combat/FeatureRules'

function formatId(id: string) {
  return id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

const SOURCE_ACCENTS: Record<string, string> = {
  class: 'border-l-brass',
  subclass: 'border-l-violet',
  feat: 'border-l-arcane',
  background: 'border-l-success',
  other: 'border-l-muted-foreground',
}

interface FeaturesTabV4Props {
  character: CharacterRecord
  zh: boolean
  featureSourceLabel: (source: string | null) => string
}

export function FeaturesTabV4({ character, zh, featureSourceLabel }: FeaturesTabV4Props) {
  const { t } = useTranslation()
  const l = (cn: string, en: string) => (zh ? cn : en)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set())

  const searchMatches = character.features.filter(f =>
    matchesCharacterSearch(
      query,
      f.name,
      f.name_zh,
      f.name_en,
      f.description,
      f.description_zh,
      f.description_en,
      featureSourceLabel(f.source_type),
    ),
  )

  const filterIds = ['all', 'class', 'subclass', 'background', 'feat', 'other'] as const
  const filterLabels = zh
    ? ['全部', '职业', '子职业', '背景', '专长', '其他']
    : ['All', 'Class', 'Subclass', 'Background', 'Feat', 'Other']

  const options = filterIds.map((id, idx) => ({
    id,
    label: filterLabels[idx],
    count: searchMatches.filter(f => id === 'all' || featureSourceGroup(f.source_type) === id).length,
  }))

  const visibleFeatures = searchMatches.filter(f => filter === 'all' || featureSourceGroup(f.source_type) === filter)
  const visibleKeys = visibleFeatures.map((f, i) => `${f.feature_id ?? 'feat'}-${i}`)
  const allExpanded = visibleKeys.length > 0 && visibleKeys.every(k => expandedKeys.has(k))

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedKeys(new Set())
    } else {
      setExpandedKeys(new Set(visibleKeys))
    }
  }

  const toggleOne = (key: string) => {
    setExpandedKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div id="character-panel-features" role="tabpanel" aria-labelledby="character-tab-features" className="space-y-4">
      <section className="v4-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <BookOpen size={18} className="text-brass" aria-hidden="true" />
            {t('charView.featuresCount', { count: character.features.length })}
          </h2>
          {visibleFeatures.length > 0 && (
            <button type="button" onClick={toggleAll} className="v4-btn v4-btn--sm">
              {allExpanded ? <ChevronsDownUp size={14} aria-hidden="true" /> : <ChevronsUpDown size={14} aria-hidden="true" />}
              {allExpanded ? l('全部收起', 'Collapse all') : l('全部展开', 'Expand all')}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <label className="v4-search-box flex-1">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={l('搜索特性名称、来源或规则说明…', 'Search features by name, source, or rules…')}
              aria-label={l('搜索特性', 'Search features')}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label={l('清除', 'Clear')}>
                <X size={14} />
              </button>
            )}
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={l('按来源筛选', 'Filter by source')}>
            {options
              .filter(o => o.id === filter || o.count > 0)
              .map(o => (
                <button
                  key={o.id}
                  type="button"
                  className="v4-chip"
                  aria-pressed={filter === o.id}
                  onClick={() => setFilter(o.id)}
                >
                  {o.label}
                  <small>{o.count}</small>
                </button>
              ))}
          </div>
        </div>
      </section>

      {visibleFeatures.length > 0 ? (
        <div className="grid items-start gap-3 md:grid-cols-2">
          {visibleFeatures.map((feature, index) => {
            const key = `${feature.feature_id ?? 'feat'}-${index}`
            const isOpen = expandedKeys.has(key)
            const group = featureSourceGroup(feature.source_type)
            const name = (zh ? feature.name_zh || feature.name : feature.name_en || feature.name) || formatId(feature.feature_id ?? t('charView.unknown'))
            const description = zh ? feature.description_zh || feature.description : feature.description_en || feature.description

            return (
              <article
                key={key}
                className={`v4-panel overflow-hidden border-l-[3px] ${SOURCE_ACCENTS[group] ?? SOURCE_ACCENTS.other}`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => description && toggleOne(key)}
                  className="flex w-full items-start justify-between gap-3 p-3.5 text-left transition-colors hover:bg-raised"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-foreground">{name}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{featureSourceLabel(feature.source_type)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {feature.level_gained ? (
                      <span className="v4-pill v4-mono">Lv.{feature.level_gained}</span>
                    ) : null}
                    {description && (
                      <ChevronDown
                        size={16}
                        className={`text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </button>
                {isOpen && description && (
                  <div className="border-t border-border bg-recess px-4 py-3 text-sm">
                    <FeatureDescriptionContent
                      description={description}
                      featureId={feature.feature_id ?? ''}
                      locale={zh ? 'zh' : 'en'}
                      caption={name}
                    />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="v4-panel p-10 text-center text-sm text-muted-foreground">
          {character.features.length === 0 ? t('charView.noFeatures') : l('没有匹配的特性。', 'No matching features.')}
        </div>
      )}
    </div>
  )
}
