import { useState, type ReactNode } from 'react'
import { ChevronDown, Search, Sparkles, X, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { artificerAlwaysPrepared, isArtificerPrepared } from '@shared/artificer-preparation'
import { knowsArtificerCantrip } from '@shared/artificer-cantrips'
import { castingSources, unavailableArtificerCantrip } from '@shared/spell-source'
import { isSignatureSpell, isWizardPrepared, wizardBookSpell, wizardCastOptions } from '@shared/wizard-spells'
import type { CharacterAction, CharacterRecord } from '@/lib/api'
import { matchesCharacterSearch } from '@/lib/character-search'
import { combatSlotAvailability, combatSlotLabel, combatSlotPool, combatSlots, combatSpellMethods, spendCombatSlot } from '@/lib/combat-costs'
import {
  getSpecialCastingNotices,
  getSpellCastingMethods,
  localizeSpellCastingTime,
  localizeSpellComponents,
  localizeSpellDuration,
  localizeSpellRange,
  type SpellCastingMethod,
} from '@/lib/spell-presentation'
import { ArtificerCantripControls } from '@/components/combat/ArtificerCantripControls'
import { ArtificerPreparationControls } from '@/components/combat/ArtificerPreparationControls'
import { ArtificerRitualControls } from '@/components/combat/ArtificerRitualControls'
import { FeatureDescriptionContent } from '@/components/combat/FeatureRules'
import { PsionicLearningControls } from '@/components/combat/PsionicLearningControls'
import { SorcererLearningPanel } from '@/components/combat/SorcererLearningPanel'
import type { PreparationShortcut } from '@/components/combat/usePreparationShortcut'
import { WizardPreparationControls } from '@/components/combat/WizardPreparationControls'
import { WizardRitualControls } from '@/components/combat/WizardRitualControls'

function formatId(id: string) {
  return id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

interface SpellbookTabV4Props {
  character: CharacterRecord
  snapshot: { pactLevel?: number } | null
  spellSlots: number[]
  spellSlotsUsed: number[]
  pactSlotsTotal: number
  pactSlotsRemaining: number
  canRitualCast: boolean
  spellStatsNodes: ReactNode
  zh: boolean
  busy: boolean
  spellManagementOpen: boolean
  onSpellManagementOpenChange: (open: boolean) => void
  onAction: (action: CharacterAction) => Promise<boolean>
  onSaved: (record: CharacterRecord) => void
  onBusy: (busy: boolean) => void
  onCastSpell: (spellId: string) => void
  featureSourceLabel: (source: string | null) => string
}

export function SpellbookTabV4({
  character,
  snapshot,
  spellSlots,
  spellSlotsUsed,
  pactSlotsTotal,
  pactSlotsRemaining,
  canRitualCast,
  spellStatsNodes,
  zh,
  busy,
  spellManagementOpen,
  onSpellManagementOpenChange,
  onAction,
  onSaved,
  onBusy,
  onCastSpell,
  featureSourceLabel,
}: SpellbookTabV4Props) {
  const { t } = useTranslation()
  const l = (cn: string, en: string) => (zh ? cn : en)
  const locale = zh ? 'zh' : 'en'
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [prepShortcut, setPrepShortcut] = useState<PreparationShortcut & { source: 'wizard' | 'artificer' }>()

  const allSlots = combatSlots(character, 0)
  const dead = character.life_status === 'dead'
  const specialCastingNotices = getSpecialCastingNotices(character.features, locale)
  const pactMagicFeature = character.features.find(f => f.feature_id === 'pact-magic')

  const isPrepared = (spell: CharacterRecord['spells'][number]) => {
    const sources = castingSources(character, spell)
    return (
      Boolean(spell.is_always_prepared) ||
      ((spell.level ?? 0) > 0 &&
        ((sources.includes('wizard') && isWizardPrepared(character, spell.spell_id)) ||
          (sources.includes('artificer') && isArtificerPrepared(character, spell.spell_id)) ||
          ((!sources.length || sources.some(s => s !== 'wizard' && s !== 'artificer')) && Boolean(spell.is_prepared))))
    )
  }

  const spellsByLevel = new Map<number, CharacterRecord['spells']>()
  for (const spell of character.spells) {
    const level = spell.level ?? 0
    spellsByLevel.set(level, [...(spellsByLevel.get(level) ?? []), spell])
  }

  const searchPool = character.spells.filter(spell =>
    matchesCharacterSearch(query, spell.name_zh, spell.name_en, spell.spell_id, spell.desc_zh, spell.desc_en),
  )

  const matchesFilter = (spell: CharacterRecord['spells'][number], f: string) =>
    f === 'all' || (f === 'prepared' ? isPrepared(spell) : String(spell.level ?? 0) === f)

  const levelFilters = [...spellsByLevel.keys()]
    .sort((a, b) => a - b)
    .map(lv => [String(lv), lv === 0 ? t('charView.cantrips') : t('charView.spellLevel', { level: lv })] as const)

  const filterChips = [
    ['all', l('全部', 'All')],
    ['prepared', t('charView.prepared')],
    ...levelFilters,
  ].map(([id, label]) => ({
    id,
    label,
    count: searchPool.filter(s => matchesFilter(s, id)).length,
  }))

  const visibleSet = new Set(searchPool.filter(s => matchesFilter(s, filter)))

  const spellMethodLabel = (method: SpellCastingMethod) => {
    switch (method.kind) {
      case 'cantrip': return t('charView.castWithoutSlot')
      case 'feature': return t('charView.castWithFeature')
      case 'regular': return t('charView.castWithRegularSlot', { remaining: method.remaining ?? 0, total: method.total ?? 0 })
      case 'pact': return t('charView.castWithPactSlot', { level: method.slotLevel ?? 0, remaining: method.remaining ?? 0, total: method.total ?? 0 })
      case 'ritual': return t('charView.castAsRitual')
    }
  }

  const toggleSlotPip = (slot: ReturnType<typeof combatSlots>[number], isFilled: boolean) => {
    if (busy || dead) return
    const pool = combatSlotPool(slot)
    if (isFilled) {
      void onAction(spendCombatSlot(slot))
    } else {
      void onAction(pool === 'pact' ? { type: 'returnSpellSlot', pool } : { type: 'returnSpellSlot', pool, level: slot.level })
    }
  }

  return (
    <div id="character-panel-spells" role="tabpanel" aria-labelledby="character-tab-spells" className="space-y-4">
      {/* Top Spellcasting & Interactive Slot Pip Summary */}
      <section className="v4-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles size={18} className="text-arcane" aria-hidden="true" />
            <h2 className="text-base font-bold">{t('charView.spellsCount', { count: character.spells.length })}</h2>
          </div>
          {spellStatsNodes && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-arcane">
              {spellStatsNodes}
            </div>
          )}
        </div>

        {/* Interactive Spell Slot Pips */}
        {allSlots.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            {allSlots.map(slot => {
              const label = slot.pact
                ? l(`契约 ${slot.level}环`, `Pact L${slot.level}`)
                : slot.created
                  ? l(`临时 ${slot.level}环`, `Temp L${slot.level}`)
                  : l(`${slot.level} 环`, `L${slot.level}`)
              return (
                <div
                  key={slot.id}
                  className="flex items-center gap-2.5 rounded-md border border-border bg-recess px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-secondary-foreground">{label}</span>
                  <div className="v4-slot-pips" role="group" aria-label={label}>
                    {Array.from({ length: slot.total }, (_, idx) => {
                      const filled = idx < slot.remaining
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={busy || dead}
                          className="v4-slot-pip hover:scale-110"
                          data-filled={filled}
                          data-pact={slot.pact || undefined}
                          title={filled ? l('点击消耗 1 个法术位', 'Click to spend 1 slot') : l('点击返还 1 个法术位', 'Click to restore 1 slot')}
                          aria-label={`${label} ${idx + 1}/${slot.total}`}
                          onClick={() => toggleSlotPip(slot, filled)}
                        />
                      )
                    })}
                  </div>
                  <span className="v4-mono text-[11px] text-muted-foreground">
                    {slot.remaining}/{slot.total}
                  </span>
                </div>
              )
            })}
          </div>
        )}

        {/* Search + Filter Bar */}
        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center">
          <label className="v4-search-box flex-1">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={l('搜索法术名称或效果说明…', 'Search spells by name or effect…')}
              aria-label={l('搜索法术', 'Search spells')}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label={l('清除', 'Clear')}>
                <X size={14} />
              </button>
            )}
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={l('筛选法术', 'Filter spells')}>
            {filterChips
              .filter(c => c.id === filter || c.count > 0)
              .map(c => (
                <button
                  key={c.id}
                  type="button"
                  className="v4-chip"
                  aria-pressed={filter === c.id}
                  onClick={() => setFilter(c.id)}
                >
                  {c.label}
                  <small>{c.count}</small>
                </button>
              ))}
          </div>
        </div>
      </section>

      {/* Special Casting Notices & Class Prep Management */}
      {(pactSlotsTotal > 0 || specialCastingNotices.length > 0) && (
        <details className="v4-panel p-3.5" data-testid="spellcasting-overview">
          <summary className="v3-disclosure">
            {t('charView.castingMethods')}
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <div className="mt-3 space-y-3 border-t border-border pt-3 text-sm">
            {pactSlotsTotal > 0 && (
              <div>
                <strong className="text-violet">{t('charView.pactMagic')}</strong>
                <span className="ml-2 text-xs text-muted-foreground">
                  {t('charView.pactSlotSummary', { level: snapshot?.pactLevel ?? 0, remaining: pactSlotsRemaining, total: pactSlotsTotal })}
                </span>
                <div className="mt-1">
                  <FeatureDescriptionContent
                    description={(zh ? pactMagicFeature?.description_zh : pactMagicFeature?.description_en) || pactMagicFeature?.description || t('charView.pactMagicHint', { level: snapshot?.pactLevel ?? 0, remaining: pactSlotsRemaining, total: pactSlotsTotal })}
                    featureId="pact-magic"
                    locale={locale}
                    caption={t('charView.pactMagic')}
                  />
                </div>
              </div>
            )}
            {specialCastingNotices.map(notice => {
              const feat = character.features.find(f => f.feature_id === notice.id)
              return (
                <div key={notice.id} className="border-t border-border pt-2.5">
                  <strong className="text-foreground">{zh ? notice.nameZh : notice.nameEn}</strong>
                  {feat?.source_type && <span className="ml-2 text-xs text-muted-foreground">{featureSourceLabel(feat.source_type)}</span>}
                  <div className="mt-1">
                    <FeatureDescriptionContent
                      description={(zh ? feat?.description_zh : feat?.description_en) || (zh ? notice.descriptionZh : notice.descriptionEn)}
                      featureId={notice.id}
                      locale={locale}
                      caption={zh ? notice.nameZh : notice.nameEn}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </details>
      )}

      <details
        id="spell-management"
        open={spellManagementOpen}
        onToggle={e => onSpellManagementOpenChange(e.currentTarget.open)}
        className="v4-panel p-3.5 v3-spell-management"
      >
        <summary className="v3-disclosure">
          {l('准备、学习与仪式管理', 'Preparation, learning & rituals')}
          <ChevronDown size={14} aria-hidden="true" />
        </summary>
        <div className="v3-spell-management-body mt-3 space-y-3">
          <ArtificerCantripControls character={character} zh={zh} busy={busy} onAction={onAction} />
          <PsionicLearningControls character={character} zh={zh} busy={busy} onAction={onAction} />
          <PsionicLearningControls clockwork character={character} zh={zh} busy={busy} onAction={onAction} />
          <SorcererLearningPanel character={character} zh={zh} busy={busy} onBusy={onBusy} onSaved={onSaved} />
          <ArtificerPreparationControls character={character} zh={zh} busy={busy} onAction={onAction} shortcut={prepShortcut?.source === 'artificer' ? prepShortcut : undefined} />
          <WizardPreparationControls character={character} zh={zh} busy={busy} onAction={onAction} shortcut={prepShortcut?.source === 'wizard' ? prepShortcut : undefined} />
          <ArtificerRitualControls character={character} zh={zh} busy={busy} onAction={onAction} />
          <WizardRitualControls character={character} zh={zh} busy={busy} onAction={onAction} />
        </div>
      </details>

      {/* Grouped Spell Cards */}
      <div className="space-y-5">
        {[...spellsByLevel.entries()]
          .sort(([a], [b]) => a - b)
          .map(([level, spells]) => {
            const groupVisible = spells.filter(s => visibleSet.has(s))
            if (groupVisible.length === 0) return null
            const matchingSlot = allSlots.find(s => !s.pact && !s.created && s.level === level)

            return (
              <section key={level} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <span className="h-2.5 w-2.5 rounded-full bg-arcane" aria-hidden="true" />
                    {level === 0 ? t('charView.cantrips') : t('charView.spellLevel', { level })}
                    <span className="v4-mono text-xs font-normal text-muted-foreground">({groupVisible.length})</span>
                  </h3>
                  {matchingSlot && (
                    <span className="v4-mono text-xs text-arcane">
                      {l('剩余环位', 'Slots')} {matchingSlot.remaining} / {matchingSlot.total}
                    </span>
                  )}
                </div>

                <div className="grid items-start gap-2.5 md:grid-cols-2">
                  {groupVisible.map(spell => {
                    const methods = getSpellCastingMethods({
                      spellLevel: spell.level ?? 0,
                      regularSlots: spellSlots,
                      regularSlotsUsed: spellSlotsUsed,
                      pactSlotsTotal,
                      pactSlotsUsed: character.pact_slots_used,
                      pactLevel: snapshot?.pactLevel ?? 0,
                      ritual: spell.ritual === 1,
                      canRitualCast,
                      allowSpellSlots: spell.casting_origin !== 'feature' || Boolean(spell.spellcasting_source),
                      featureCasting: spell.casting_origin === 'feature' && !spell.spellcasting_source,
                    })
                    const wizardSource = castingSources(character, spell).includes('wizard') && (spell.level ?? 0) > 0
                    const specialMethods = combatSpellMethods(character, spell.spell_id, level)
                      .filter(slot => slot.created || slot.psionicSorcery || slot.shadowDarkness)
                      .filter(slot => level > 0 && (slot.psionicSorcery || slot.shadowDarkness || methods.some(m => m.kind === 'regular')))
                    const methodLabels = [
                      ...methods.map(spellMethodLabel),
                      ...specialMethods.map(slot => `${combatSlotLabel(slot, zh)} ${combatSlotAvailability(slot, zh)}`),
                      ...wizardCastOptions(character, spell.spell_id).map(o => (o.mode === 'mastery' ? l('法术精通', 'Spell Mastery') : l('招牌法术', 'Signature'))),
                    ]
                    const prepared = isPrepared(spell)
                    const prepSources = [
                      ...(wizardSource && !spell.is_always_prepared && !isSignatureSpell(character, spell.spell_id) && wizardBookSpell(character, spell.spell_id) ? ['wizard' as const] : []),
                      ...(level > 0 && castingSources(character, spell).includes('artificer') && !artificerAlwaysPrepared(character).includes(spell.spell_id) ? ['artificer' as const] : []),
                    ]
                    const name = (zh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh) || formatId(spell.spell_id)
                    const cantripArtificer = spell.level === 0 && spell.spellcasting_source === 'artificer'

                    return (
                      <article key={spell.spell_id} className="v4-panel overflow-hidden">
                        <details className="group">
                          <summary className="flex cursor-pointer list-none items-start justify-between gap-3 p-3.5 transition-colors hover:bg-raised">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <strong className="text-sm font-semibold text-foreground">{name}</strong>
                                {spell.concentration === 1 && <span className="v4-pill v4-pill--emerald">{l('专注', 'Conc')}</span>}
                                {spell.ritual === 1 && <span className="v4-pill v4-pill--arcane">{l('仪式', 'Ritual')}</span>}
                                {prepared && level > 0 && <span className="v4-pill v4-pill--brass">{l('已准备', 'Prepared')}</span>}
                                {cantripArtificer && !knowsArtificerCantrip(character, spell.spell_id) && (
                                  <span className="v4-pill v4-pill--danger">{l('未掌握', 'Unprepared')}</span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                {spell.casting_time && <span>{localizeSpellCastingTime(spell.casting_time, locale)}</span>}
                                {spell.range && <span>{localizeSpellRange(spell.range, locale)}</span>}
                                {spell.duration && <span>{localizeSpellDuration(spell.duration, locale)}</span>}
                              </div>
                              <p className="text-[11px] text-muted-foreground/90">
                                {methodLabels.length > 0 ? methodLabels.join(' · ') : t('charView.noMatchingCastingMethod')}
                              </p>
                            </div>
                            <ChevronDown size={16} className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                          </summary>

                          <div className="space-y-3 border-t border-border bg-recess px-3.5 py-3 text-xs">
                            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              {spell.casting_time && <div><dt className="text-muted-foreground">{t('charView.castingTime')}</dt><dd className="font-semibold text-foreground">{localizeSpellCastingTime(spell.casting_time, locale)}</dd></div>}
                              {spell.range && <div><dt className="text-muted-foreground">{t('charView.range')}</dt><dd className="font-semibold text-foreground">{localizeSpellRange(spell.range, locale)}</dd></div>}
                              {spell.components && <div><dt className="text-muted-foreground">{t('charView.components')}</dt><dd className="font-semibold text-foreground">{localizeSpellComponents(spell.components, locale)}</dd></div>}
                              {spell.duration && <div><dt className="text-muted-foreground">{t('charView.duration')}</dt><dd className="font-semibold text-foreground">{localizeSpellDuration(spell.duration, locale)}</dd></div>}
                            </dl>
                            {(spell.desc_zh || spell.desc_en) && (
                              <p className="whitespace-pre-line text-sm leading-6 text-secondary-foreground">
                                {zh ? spell.desc_zh || spell.desc_en : spell.desc_en || spell.desc_zh}
                              </p>
                            )}
                          </div>
                        </details>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-recess/50 px-3.5 py-2">
                          <div className="flex flex-wrap gap-1.5">
                            {!unavailableArtificerCantrip(character, spell) && (
                              <button
                                type="button"
                                data-testid={`spellbook-use-${spell.spell_id}`}
                                disabled={busy}
                                onClick={() => onCastSpell(spell.spell_id)}
                                className="v4-btn v4-btn--primary v4-btn--sm"
                              >
                                <Zap size={13} aria-hidden="true" />
                                {prepared || level === 0 ? l('立即施放', 'Cast') : l('施放选项', 'Cast options')}
                              </button>
                            )}
                            {prepSources.map(source => (
                              <button
                                key={source}
                                type="button"
                                disabled={busy}
                                className="v4-btn v4-btn--sm"
                                onClick={() => {
                                  onSpellManagementOpenChange(true)
                                  setPrepShortcut(prev => ({ spellId: spell.spell_id, source, sequence: (prev?.sequence ?? 0) + 1 }))
                                  document.getElementById('spell-management')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                                }}
                              >
                                {source === 'wizard' ? l('调整法师准备', 'Wizard prep') : l('调整奇械师准备', 'Artificer prep')}
                              </button>
                            ))}
                          </div>
                          {spell.name_en && zh && (
                            <span className="text-[11px] text-muted-foreground">{spell.name_en}</span>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })}
      </div>

      {character.spells.length === 0 && (
        <div className="v4-panel p-10 text-center text-sm text-muted-foreground">{t('charView.noSpells')}</div>
      )}
      {character.spells.length > 0 && visibleSet.size === 0 && (
        <div className="v4-panel p-8 text-center text-sm text-muted-foreground">
          {l('没有匹配的法术。', 'No matching spells.')}
        </div>
      )}
    </div>
  )
}
