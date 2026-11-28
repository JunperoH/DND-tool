import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import {
  Activity,
  BookOpen,
  ClipboardList,
  Dices,
  Focus,
  History,
  Moon,
  Pin,
  Plus,
  Search,
  Sparkles,
  Swords,
  Wallet,
  X,
} from 'lucide-react'
import type { CharacterAction } from '@shared/character-action'
import type { CharacterRecord } from '@shared/character-document'
import { readCombatState, type CombatState, type DicePreset, type RollRecord } from '@shared/combat'
import { isRaging } from '@shared/combat-character'
import { cannotAct, effectiveSelfEffects } from '@shared/conditions'
import { naturalActionNames } from '@shared/druid-attacks'
import { naturalMelee } from '@shared/druid-economy'
import { projectDruidCharacter } from '@shared/druid-view'
import { MAJESTY_FOCUS } from '@shared/glamour-state'
import { currentInitiative } from '@shared/initiative'
import { manualActionCharacter } from '@shared/manual-combat'
import { FAVORED_FOE } from '@shared/ranger-feature-choice'
import type { ReincarnationAction } from '@shared/reincarnation-action'
import { wildShapeLimits } from '@shared/wild-shape-forms'
import { AbilityChecks, type CheckSelection } from '@/components/combat/AbilityChecks'
import { ActionRoller, type CombatRollSetup } from '@/components/combat/ActionRoller'
import { AdvancedCombatTools } from '@/components/combat/AdvancedCombatTools'
import { ArmorNotice } from '@/components/combat/ArmorNotice'
import { AttackActions } from '@/components/combat/AttackActions'
import { ClassTurnControl } from '@/components/combat/ClassActionControls'
import { CombatActionRow } from '@/components/combat/CombatActionRow'
import { CombatResources } from '@/components/combat/CombatResources'
import { CombatRulesContent } from '@/components/combat/CombatRulesPopover'
import { CombatTimeline } from '@/components/combat/CombatTimeline'
import { ConcentrationControls } from '@/components/combat/ConcentrationControls'
import { DruidControls } from '@/components/combat/DruidControls'
import { FeatureQuickReference } from '@/components/combat/FeatureQuickReference'
import { PresetEditor } from '@/components/combat/PresetEditor'
import { SavingThrows } from '@/components/combat/SavingThrows'
import { SelfEffectsPanel } from '@/components/combat/SelfEffectsPanel'
import { SorceryPointUses } from '@/components/combat/SorceryPointUses'
import { SpellCastRecord } from '@/components/combat/SpellCastRecord'
import { combatInput } from '@/components/combat/styles'
import { combatActionSummary } from '@/lib/combat-action-summary'
import { combatSpellCasts, combatSpellMethods } from '@/lib/combat-costs'
import { buildCombatActions, canUseCombatAction, newPreset, resolvePreset, type CombatAction } from '@/lib/combat-presets'
import { recommendCombatActions } from '@/lib/combat-recommendations'
import { quickSpellOptions, rememberedSpellSlot, rememberSpellSlot } from '@/lib/quick-spell'
import { ActionCardV4 } from '@v4/components/ActionCardV4'
import { SlideOverDrawer } from '@v4/components/SlideOverDrawer'
import { useToast } from '@v4/context/ToastContext'

export type CombatDrawerIntent =
  | { kind: 'action'; actionId: string; mode: 'rules' | 'use' }
  | { kind: 'cast'; castId: string; compact: boolean }
  | { kind: 'effects' }
  | { kind: 'rest' }
  | { kind: 'saves' }
  | null

export interface CombatNavSignal {
  sequence: number
  target: 'concentration' | 'effects' | 'rest' | 'saves' | 'checks' | 'action'
  check?: CheckSelection
  actionId?: string
}

type DockTab = 'resources' | 'checks' | 'timeline'

interface CombatWorkspaceV4Props {
  character: CharacterRecord
  zh: boolean
  busy: boolean
  deathSaves: ReactNode
  damageSettings: ReactNode
  rest: ReactNode
  actionError?: string
  navSignal: CombatNavSignal | null
  onInitiative: () => void
  onReincarnation: (action: ReincarnationAction) => Promise<boolean>
  onSave: (state: CombatState) => Promise<boolean>
  onAction: (action: CharacterAction) => Promise<boolean>
}

export function CombatWorkspaceV4({
  character: originalCharacter,
  zh,
  busy,
  deathSaves,
  damageSettings,
  rest,
  actionError,
  navSignal,
  onInitiative,
  onReincarnation,
  onSave,
  onAction,
}: CombatWorkspaceV4Props) {
  const l = (cn: string, en: string) => (zh ? cn : en)
  const { pushToast } = useToast()

  const projectedCharacter = useMemo(() => projectDruidCharacter(originalCharacter), [originalCharacter])
  const character = useMemo(() => manualActionCharacter(projectedCharacter), [projectedCharacter])
  const state = useMemo(() => readCombatState(character.combat_state_json), [character.combat_state_json])
  const actions = useMemo(() => buildCombatActions(character), [character])
  const presets = state.presets.map(preset => resolvePreset(preset, actions, character))
  const all = useMemo(() => [...presets, ...actions], [presets, actions])

  const [filter, setFilter] = useState('recommended')
  const [query, setQuery] = useState('')
  const [searchFilter, setSearchFilter] = useState('all')
  const [dockTab, setDockTab] = useState<DockTab>('resources')
  const [drawer, setDrawer] = useState<CombatDrawerIntent>(null)
  const [pinIds, setPinIds] = useState<string[]>([])
  const [managingResources, setManagingResources] = useState(false)
  const [spellSlots, setSpellSlots] = useState<Record<string, string>>({})
  const [selection, setSelection] = useState<{ id: string; kind: RollRecord['kind']; setup?: CombatRollSetup } | null>(null)
  const [editing, setEditing] = useState<DicePreset | null>(null)
  const [checkShortcut, setCheckShortcut] = useState<{ sequence: number; check: CheckSelection } | null>(null)
  const lastSignalSeq = useRef(0)

  const favorites = state.favorites
  const isFav = (action: CombatAction) => favorites.includes(action.id)
  const recommended = useMemo(
    () => [...new Map([...all.filter(a => favorites.includes(a.id)), ...recommendCombatActions(all, character)].map(a => [a.id, a])).values()].slice(0, 8),
    [all, favorites, character],
  )

  const chooseSpellSlot = (actionId: string, slot: string) => {
    setSpellSlots(prev => ({ ...prev, [actionId]: slot }))
  }

  const openActionDrawer = (id: string, mode: 'rules' | 'use') => {
    const action = all.find(entry => entry.id === id)
    if (mode === 'use' && action?.classAbility === 'initiative') {
      onInitiative()
      return
    }
    if (mode === 'use' && action?.spell && !spellSlots[id]) {
      const saved = rememberedSpellSlot(character.id, action.spell.spell_id)
      const methods = combatSpellMethods(character, action.spell.spell_id, action.spell.level ?? 0)
      const slot = methods.find(entry => entry.id === saved) ?? quickSpellOptions(character, action)?.defaultSlot
      if (slot) chooseSpellSlot(id, slot.id)
    }
    setDrawer({ kind: 'action', actionId: id, mode })
  }

  useEffect(() => {
    if (!navSignal || navSignal.sequence === lastSignalSeq.current) return
    lastSignalSeq.current = navSignal.sequence
    if (navSignal.target === 'action' && navSignal.actionId) {
      openActionDrawer(navSignal.actionId, 'use')
    } else if (navSignal.target === 'effects') {
      setDrawer({ kind: 'effects' })
    } else if (navSignal.target === 'rest') {
      setDrawer({ kind: 'rest' })
    } else if (navSignal.target === 'saves') {
      setDrawer({ kind: 'saves' })
    } else if (navSignal.target === 'checks') {
      setDockTab('checks')
      if (navSignal.check) setCheckShortcut({ sequence: navSignal.sequence, check: navSignal.check })
      setDrawer(null)
    } else if (navSignal.target === 'concentration') {
      setDrawer(null)
      document.getElementById('combat-concentration')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  })

  async function save(next: CombatState) {
    const saved = await onSave(next)
    if (!saved) {
      pushToast({
        title: l('战斗设置未保存', 'Combat settings not saved'),
        detail: l('请重试，或刷新页面同步最新状态。', 'Retry or refresh to sync.'),
        tone: 'danger',
      })
    }
    return saved
  }

  async function savePreset(preset: DicePreset) {
    const existing = state.presets.some(p => p.id === preset.id)
    if (!existing && state.presets.length >= 40) {
      pushToast({ title: l('最多保存 40 个预设', 'Maximum 40 presets reached'), tone: 'warning' })
      return false
    }
    const updated = existing ? state.presets.map(p => (p.id === preset.id ? preset : p)) : [...state.presets, preset]
    const saved = await save({
      ...state,
      presets: updated,
      favoritesConfigured: true,
      favorites: [...new Set([`preset:${preset.id}`, ...favorites])].slice(0, 160),
    })
    if (saved) {
      setFilter('favorite')
      pushToast({ title: l(`已保存预设：${preset.name}`, `Saved preset: ${preset.name}`), tone: 'success' })
    }
    return saved
  }

  function configurePreset(action: CombatAction, enabled: string[], copy = false, weaponOptions?: DicePreset['weaponOptions']) {
    const draft = action.preset
      ? {
          ...action.preset,
          ...(copy ? { id: crypto.randomUUID(), name: `${action.preset.name} ${l('副本', 'copy')}`.slice(0, 120) } : {}),
          parts: action.preset.parts.map(part => ({ ...part, enabled: enabled.includes(part.id) })),
        }
      : { ...newPreset(action), name: zh ? action.name : action.nameEn }
    setEditing({
      ...draft,
      enabledParts: enabled,
      ...(weaponOptions ? { weaponOptions, category: weaponOptions.offhand ? 'bonus' : action.category } : {}),
    })
    setSelection(null)
  }

  const searching = Boolean(query.trim())
  const activeFilter = searching ? searchFilter : filter

  const matchesSearch = (action: CombatAction) => {
    if (!searching) return true
    const form = action.classAbility === 'wild-shape' ? state.classState.druid.shape?.form : undefined
    const formTerms = form
      ? [form.name, form.nameEn, ...form.actions.flatMap(a => [a.nameEn, naturalActionNames[a.nameEn]])].join(' ')
      : ''
    const summary = combatActionSummary(action, character, zh)
    const haystack = `${action.name} ${action.nameEn} ${formTerms} ${action.description} ${action.descriptionEn} ${action.range} ${action.spell?.duration ?? ''} ${summary.timing ?? ''} ${summary.roll ?? ''} ${summary.damage ?? ''} ${action.spell?.concentration ? '专注 concentration' : ''}`.toLowerCase()
    return query.trim().toLowerCase().split(/\s+/).every(term => haystack.includes(term))
  }

  const matchesCategory = (action: CombatAction, key: string) => {
    const form = action.classAbility === 'wild-shape' ? state.classState.druid.shape?.form : undefined
    const formCategory = !!form && (key === 'bonus' || key === 'other' || (key === 'action' && form.actions.length > 0) || (key === 'reaction' && form.actions.some(naturalMelee)))
    if (key === 'all' || key === 'recommended') return true
    if (key === 'favorite') return isFav(action)
    if (key === 'spell') return Boolean(action.spell)
    return action.category === key || formCategory
  }

  const filterKeys = [
    ['recommended', l('推荐', 'Suggested')],
    ['spell', l('法术', 'Spells')],
    ['favorite', l('收藏', 'Favorites')],
    ['action', l('动作', 'Action')],
    ['bonus', l('附赠', 'Bonus')],
    ['reaction', l('反应', 'Reaction')],
    ['other', l('特性', 'Features')],
    ['all', l('全部', 'All')],
  ] as const

  const filterCounts = useMemo(() => {
    const searchPool = all.filter(matchesSearch)
    return Object.fromEntries(
      filterKeys.map(([key]) => {
        const base = key === 'recommended' ? recommended.filter(matchesSearch) : searchPool
        return [key, base.filter(a => matchesCategory(a, key)).length]
      }),
    ) as Record<string, number>
  }, [all, recommended, query, favorites])

  const shown = (activeFilter === 'recommended' ? recommended : all).filter(a => matchesSearch(a) && matchesCategory(a, activeFilter))

  const groups = activeFilter === 'recommended'
    ? [{ id: 'recommended', economy: 'action', label: undefined as string | undefined, actions: shown }]
    : [
        ...(['action', 'bonus', 'reaction', 'other'] as const).map(cat => ({
          id: cat,
          economy: cat,
          label: ({ action: l('动作', 'Actions'), bonus: l('附赠动作', 'Bonus Actions'), reaction: l('反应', 'Reactions'), other: l('其他 / 特性', 'Other / Features') })[cat],
          actions: shown.filter(a => !a.spell && a.category === cat),
        })),
        ...Array.from(new Set(shown.flatMap(a => (a.spell ? [a.spell.level ?? 0] : []))))
          .sort((a, b) => a - b)
          .map(level => ({
            id: `level-${level}`,
            economy: 'spell',
            label: level ? l(`${level} 环法术`, `Level ${level} Spells`) : l('戏法', 'Cantrips'),
            actions: shown.filter(a => a.spell && (a.spell.level ?? 0) === level),
          })),
      ].filter(g => g.actions.length > 0)

  function rowProps(action: CombatAction): ComponentProps<typeof CombatActionRow> {
    return {
      action,
      character,
      zh,
      busy,
      favorite: isFav(action),
      onAction,
      onChoosePointUse: id => { setSelection(null); openActionDrawer(id, 'use') },
      onOpenChecks: () => { setDrawer(null); setDockTab('checks') },
      actionError,
      onFavorite: () => {
        if (!isFav(action) && favorites.length >= 160) return
        void save({
          ...state,
          favoritesConfigured: true,
          favorites: isFav(action) ? favorites.filter(id => id !== action.id) : [...favorites, action.id],
        })
      },
      onDetails: (kind, setup) => setSelection({ id: action.id, kind, setup }),
      onConfigure: (enabled, options) => configurePreset(action, enabled, false, options),
      onRecord: record => save({ ...state, history: [record, ...state.history].slice(0, 20) }),
    }
  }

  const inspectedAction = drawer?.kind === 'action' ? all.find(a => a.id === drawer.actionId) : undefined
  const activeCast = drawer?.kind === 'cast' ? combatSpellCasts(state).find(c => c.id === drawer.castId) : undefined
  const pins = pinIds.flatMap(id => all.filter(a => a.id === id))
  const ongoing = effectiveSelfEffects(character, state)
  const selectedForRoller = selection ? all.find(a => a.id === selection.id) : undefined
  const editSource = editing?.sourceType !== 'custom' ? actions.find(a => a.sourceType === editing?.sourceType && a.sourceId === editing?.sourceId) : undefined

  return (
    <section
      id="character-panel-combat"
      role="tabpanel"
      aria-labelledby="character-tab-combat"
      className="v4-combat-grid"
      data-workspace-open={drawer !== null || undefined}
      data-testid="combat-board"
    >
      {/* LEFT MAIN STAGE: Stable Action List */}
      <div className="min-w-0 space-y-3">
        {deathSaves}
        <ArmorNotice character={character} zh={zh} />
        {state.turnMode === 'tracked' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-edge bg-warning-surface px-3.5 py-2.5 text-xs text-warning">
            <p>
              {currentInitiative(state)
                ? l('当前处于旧版回合追踪模式；切换后保留已掷结果。', 'Legacy turn tracking active; switching keeps recorded rolls.')
                : l('此角色启用了旧版回合追踪。', 'This character uses legacy turn tracking.')}
            </p>
            <button
              type="button"
              className="v4-btn v4-btn--sm"
              disabled={busy}
              onClick={() => void save({ ...readCombatState(originalCharacter.combat_state_json), turnMode: 'manual' })}
            >
              {l('切至线下结算', 'Switch to tabletop')}
            </button>
          </div>
        )}

        <div className="v4-action-stage">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <Swords size={18} className="text-brass" aria-hidden="true" />
              {l('行动与法术', 'Actions & Spells')}
            </h2>

            <label className="v4-search-box min-w-[12rem] flex-1">
              <Search size={15} aria-hidden="true" />
              <input
                aria-label={l('搜索行动与法术', 'Search actions & spells')}
                placeholder={l('搜索武器、法术、特性或伤害类型…', 'Search weapons, spells, features, or damage…')}
                value={query}
                onChange={e => {
                  if (!searching) setSearchFilter('all')
                  setQuery(e.target.value)
                }}
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label={l('清除搜索', 'Clear')} className="text-muted-foreground hover:text-foreground">
                  <X size={14} />
                </button>
              )}
            </label>

            <div className="flex items-center gap-1.5">

              <button
                type="button"
                data-testid="new-dice-preset"
                disabled={busy || state.presets.length >= 40}
                onClick={() => {
                  const draft = newPreset()
                  setEditing({ ...draft, parts: draft.parts.map(p => ({ ...p, name: l('伤害', 'Damage') })) })
                }}
                className="v4-btn v4-btn--sm"
                title={l('新建自定义骰子预设', 'Create custom dice preset')}
              >
                <Plus size={14} aria-hidden="true" />
                <span className="hidden sm:inline">{l('新建预设', 'New preset')}</span>
              </button>
            </div>
          </div>

          {/* Filter Chips with Live Counts */}
          <div className="v4-filter-bar" role="group" aria-label={l('筛选行动', 'Filter actions')}>
            {filterKeys.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="v4-chip"
                aria-pressed={activeFilter === key}
                onClick={() => (searching ? setSearchFilter(key) : setFilter(key))}
              >
                {label}
                <small>{filterCounts[key] ?? 0}</small>
              </button>
            ))}
          </div>

          {/* Action Cards */}
          <div className="v4-action-list">
            {groups.map(group => (
              <div key={group.id} className="space-y-1.5">
                {group.label && (
                  <h3 className="v4-action-group-header">
                    <span className="v4-action-group-dot" data-economy={group.economy} aria-hidden="true" />
                    {group.label}
                    <span className="v4-mono text-[11px] opacity-70">({group.actions.length})</span>
                  </h3>
                )}
                <div className="grid gap-2">
                  {group.actions.map(action => (
                    <ActionCardV4
                      key={action.id}
                      action={action}
                      character={character}
                      zh={zh}
                      busy={busy}
                      favorite={isFav(action)}
                      open={drawer?.kind === 'action' && drawer.actionId === action.id}
                      slot={spellSlots[action.id] ?? ''}
                      onSlot={slot => chooseSpellSlot(action.id, slot)}
                      onInspect={() => openActionDrawer(action.id, 'rules')}
                      onUse={() => openActionDrawer(action.id, 'use')}
                      onFavorite={() => rowProps(action).onFavorite()}
                    />
                  ))}
                </div>
              </div>
            ))}

            {shown.length === 0 && (
              <div className="py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  {searching
                    ? l('没有找到匹配的行动或法术。', 'No matching actions or spells.')
                    : activeFilter === 'favorite'
                      ? l('还没有收藏行动，点击卡片右侧星标即可加入常用栏。', 'No favorites yet. Click the star on any card to pin it here.')
                      : l('此分类下暂无可用行动。', 'No actions in this category.')}
                </p>
                <button
                  type="button"
                  className="v4-btn v4-btn--sm mt-3"
                  onClick={() => {
                    if (searching) setQuery('')
                    else setFilter('recommended')
                  }}
                >
                  {searching ? l('清除搜索', 'Clear search') : l('回到推荐', 'Back to suggested')}
                </button>
              </div>
            )}
          </div>
        </div>

        {state.classState.druid.shape && !wildShapeLimits(originalCharacter).enabled && (
          <DruidControls character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />
        )}
      </div>

      {/* RIGHT TACTICAL DOCK: Compact Ongoing Card + 3-Tab Switcher (No 1600px vertical sprawl!) */}
      <aside className="v4-dock" aria-label={l('战术停靠栏', 'Tactical dock')}>
        {/* Pinned Top Card: Concentration + Active Effects + Quick Rest */}
        <section id="combat-concentration" tabIndex={-1} className="v4-panel space-y-2.5 p-3.5" data-testid="combat-sidebar-focus">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
              <Focus size={15} className="text-brass" aria-hidden="true" />
              {l('专注与持续状态', 'Focus & Ongoing')}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="v4-btn v4-btn--ghost v4-btn--sm !px-2 text-xs"
                onClick={() => setDrawer({ kind: 'effects' })}
              >
                <Activity size={13} aria-hidden="true" />
                {l('状态', 'Effects')}
                {ongoing.length > 0 && <span className="v4-pill v4-pill--amber !py-0">{ongoing.length}</span>}
              </button>
              <button
                type="button"
                className="v4-btn v4-btn--sm !px-2 text-xs"
                onClick={() => setDrawer({ kind: 'rest' })}
              >
                <Moon size={13} aria-hidden="true" />
                {l('休息', 'Rest')}
              </button>
            </div>
          </div>

          <select
            className={`${combatInput} !min-h-9 !py-1 text-xs`}
            aria-label={l('专注追踪', 'Concentration tracker')}
            disabled={busy || isRaging(character) || cannotAct(character, state)}
            value={state.concentration}
            onChange={e => {
              const nextSpell = e.target.value
              void save({ ...state, concentration: nextSpell }).then(ok => {
                if (ok) {
                  pushToast({
                    title: nextSpell ? l('已更新专注法术', 'Concentration updated') : l('已结束专注', 'Concentration ended'),
                    tone: nextSpell ? 'success' : 'info',
                  })
                }
              })
            }}
          >
            <option value="">{l('未专注', 'Not concentrating')}</option>
            {character.spells
              .filter(spell => spell.concentration === 1)
              .map(spell => (
                <option key={spell.spell_id} value={spell.spell_id}>
                  {zh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh}
                </option>
              ))}
            {state.classState.bard.glamour.majestySeconds > 0 && (
              <option value={MAJESTY_FOCUS}>{l('统御光环', 'Mantle of Majesty')}</option>
            )}
            {state.classState.favoredFoe?.state === 'active' && (
              <option value={FAVORED_FOE}>{l('宿怨', 'Favored Foe')}</option>
            )}
          </select>

          <ConcentrationControls character={projectedCharacter} zh={zh} busy={busy} onAction={onAction} />

          {ongoing.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {ongoing.slice(0, 4).map(effect => (
                <button
                  key={effect.id}
                  type="button"
                  onClick={() => setDrawer({ kind: 'effects' })}
                  className="v4-pill v4-pill--amber hover:brightness-110"
                >
                  {zh ? effect.name : effect.nameEn || effect.name}
                </button>
              ))}
              {ongoing.length > 4 && (
                <button type="button" onClick={() => setDrawer({ kind: 'effects' })} className="text-xs font-semibold text-brass hover:underline">
                  +{ongoing.length - 4}
                </button>
              )}
            </div>
          )}
        </section>

        {/* 3-Tab Tactical Dock Switcher */}
        <div className="space-y-2.5">
          <div className="v4-dock-tabs" role="tablist" aria-label={l('战斗工具切换', 'Combat dock tabs')}>
            <button
              type="button"
              role="tab"
              aria-selected={dockTab === 'resources'}
              onClick={() => setDockTab('resources')}
              className="v4-dock-tab"
            >
              <Wallet size={14} aria-hidden="true" />
              {l('资源池', 'Resources')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dockTab === 'checks'}
              onClick={() => setDockTab('checks')}
              className="v4-dock-tab"
            >
              <Dices size={14} aria-hidden="true" />
              {l('检定', 'Checks')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dockTab === 'timeline'}
              onClick={() => setDockTab('timeline')}
              className="v4-dock-tab"
            >
              <History size={14} aria-hidden="true" />
              {l('战报', 'Activity')}
            </button>
          </div>

          <div className="v4-dock-scroll space-y-3">
            {dockTab === 'resources' && (
              <CombatResources
                character={originalCharacter}
                zh={zh}
                busy={busy}
                managing={managingResources}
                onToggle={() => setManagingResources(o => !o)}
                onAction={onAction}
                sorceryUses={
                  <SorceryPointUses
                    character={character}
                    zh={zh}
                    busy={busy}
                    onChoose={id => openActionDrawer(id, 'use')}
                  />
                }
              />
            )}

            {dockTab === 'checks' && (
              <div className="space-y-3">
                {/* 1-Click Common Skill Shortcuts */}
                <div className="v4-panel p-3">
                  <p className="mb-2 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
                    {l('常用检定快选', 'Quick skill presets')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ['perception', l('察觉', 'Perception')],
                      ['stealth', l('隐匿', 'Stealth')],
                      ['investigation', l('调查', 'Investigation')],
                      ['insight', l('洞悉', 'Insight')],
                      ['persuasion', l('游说', 'Persuasion')],
                      ['athletics', l('运动', 'Athletics')],
                    ] as const).map(([skillId, label]) => (
                      <button
                        key={skillId}
                        type="button"
                        onClick={() => setCheckShortcut(prev => ({ sequence: (prev?.sequence ?? 0) + 1, check: skillId }))}
                        className="v4-btn v4-btn--sm"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <AbilityChecks
                  key={checkShortcut?.sequence ?? 'default'}
                  initialSelection={checkShortcut?.check}
                  character={character}
                  zh={zh}
                  busy={busy}
                  onAction={onAction}
                />
              </div>
            )}

            {dockTab === 'timeline' && (
              <div className="space-y-3">
                <CombatTimeline
                  state={state}
                  zh={zh}
                  busy={busy}
                  onSave={next => save({ ...readCombatState(originalCharacter.combat_state_json), notes: next.notes })}
                  onSpell={castId => setDrawer({ kind: 'cast', castId, compact: false })}
                />
                <FeatureQuickReference features={originalCharacter.features} zh={zh} />
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ZERO-REFLOW SLIDE-OVER DRAWER (Rules, Cast/Use, Cast Record, Effects, Rest, Advanced Saves) */}
      <SlideOverDrawer
        open={drawer !== null}
        testId={drawer?.kind === 'cast' ? 'spell-cast-dialog' : 'combat-inspector'}
        closeLabel={l('关闭工作区', 'Close workspace')}
        onClose={() => setDrawer(null)}
        title={
          drawer?.kind === 'action' && inspectedAction ? (
            <>
              {inspectedAction.spell ? <Sparkles size={16} className="text-arcane" /> : <BookOpen size={16} className="text-brass" />}
              <span className="truncate">{zh ? inspectedAction.name : inspectedAction.nameEn}</span>
            </>
          ) : drawer?.kind === 'cast' && activeCast ? (
            <>
              <ClipboardList size={16} className="text-success" />
              <span className="truncate">{l(`${activeCast.name} · 施法结算`, `${activeCast.nameEn} · Resolve Cast`)}</span>
            </>
          ) : drawer?.kind === 'effects' ? (
            <>
              <Activity size={16} className="text-warning" />
              <span>{l('状态、伤害修正与高级工具', 'Conditions, Damage Modifiers & Tools')}</span>
            </>
          ) : drawer?.kind === 'rest' ? (
            <>
              <Moon size={16} className="text-brass" />
              <span>{l('短休、长休与生命骰', 'Short Rest, Long Rest & Hit Dice')}</span>
            </>
          ) : (
            <>
              <Sparkles size={16} className="text-brass" />
              <span>{l('高级豁免选项', 'Advanced Saving Throws')}</span>
            </>
          )
        }
        headerExtra={
          drawer?.kind === 'action' && inspectedAction ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={`v4-btn v4-btn--sm ${drawer.mode === 'rules' ? 'v4-btn--primary' : ''}`}
                aria-pressed={drawer.mode === 'rules'}
                onClick={() => setDrawer({ kind: 'action', actionId: inspectedAction.id, mode: 'rules' })}
              >
                {inspectedAction.spell ? l('法术说明', 'Spell Info') : l('规则说明', 'Rules')}
              </button>
              {canUseCombatAction(inspectedAction, character) && (
                <button
                  type="button"
                  data-testid="inspector-use"
                  className={`v4-btn v4-btn--sm ${drawer.mode === 'use' ? 'v4-btn--primary' : ''}`}
                  aria-pressed={drawer.mode === 'use'}
                  onClick={() => setDrawer({ kind: 'action', actionId: inspectedAction.id, mode: 'use' })}
                >
                  {inspectedAction.spell ? l('施放与配置', 'Cast & Options') : l('使用与掷骰', 'Use & Roll')}
                </button>
              )}
              <button
                type="button"
                data-testid="pin-combat-rule"
                aria-pressed={pinIds.includes(inspectedAction.id)}
                className={`v4-btn v4-btn--sm ml-auto ${pinIds.includes(inspectedAction.id) ? 'v4-pill--brass' : ''}`}
                onClick={() =>
                  setPinIds(prev => (prev.includes(inspectedAction.id) ? prev.filter(e => e !== inspectedAction.id) : [...prev, inspectedAction.id].slice(-2)))
                }
              >
                <Pin size={13} aria-hidden="true" />
                {pinIds.includes(inspectedAction.id) ? l('已固定对照', 'Pinned') : l('固定对照', 'Pin')}
              </button>
            </div>
          ) : undefined
        }
      >
        {drawer?.kind === 'action' && inspectedAction && (
          <div className="space-y-4">
            {drawer.mode === 'rules' ? (
              <CombatRulesContent action={inspectedAction} character={character} zh={zh} />
            ) : (
              <div className={inspectedAction.spell ? 'v3-spell-workspace-form' : undefined}>
                <CombatActionRow
                  key={inspectedAction.id}
                  {...rowProps(inspectedAction)}
                  inlineCast={
                    inspectedAction.spell
                      ? {
                          slot: spellSlots[inspectedAction.id] ?? '',
                          setSlot: slot => chooseSpellSlot(inspectedAction.id, slot),
                          onRecorded: (castId, slotId) => {
                            if (slotId && inspectedAction.spell) rememberSpellSlot(character.id, inspectedAction.spell.spell_id, slotId)
                            pushToast({
                              title: l(`已施放 ${inspectedAction.name}`, `Cast ${inspectedAction.nameEn}`),
                              tone: 'arcane',
                            })
                            setDrawer({ kind: 'cast', castId, compact: true })
                          },
                        }
                      : undefined
                  }
                />
              </div>
            )}

            {pins.length > 0 && (
              <div className="space-y-2.5 border-t border-border pt-4" data-testid="combat-rule-pins">
                <h3 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                  {l('固定对照栏', 'Pinned Comparison')}
                </h3>
                {pins.map(pin => {
                  const summary = combatActionSummary(pin, character, zh)
                  return (
                    <div key={pin.id} className="rounded-md border border-border bg-recess p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          className="font-semibold text-foreground underline underline-offset-4 hover:text-brass"
                          onClick={() => openActionDrawer(pin.id, 'rules')}
                        >
                          {zh ? pin.name : pin.nameEn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPinIds(prev => prev.filter(id => id !== pin.id))}
                          aria-label={l('取消固定', 'Unpin')}
                          className="rounded p-1 text-muted-foreground hover:bg-muted"
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <p className="v4-mono mt-1 text-muted-foreground">
                        {[summary.timing, summary.range, summary.roll, summary.damage].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {drawer?.kind === 'cast' && activeCast && (
          <SpellCastRecord
            character={character}
            castId={activeCast.id}
            zh={zh}
            busy={busy}
            onAction={onAction}
            compact={drawer.compact}
          />
        )}

        {drawer?.kind === 'effects' && (
          <div id="combat-effects" className="space-y-4">
            <SelfEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} />
            {damageSettings}
            {state.turnMode === 'tracked' && (
              <details className="v3-dock-card">
                <summary className="v3-disclosure">{l('旧版回合追踪', 'Legacy turn tracking')}</summary>
                <div className="mt-2 space-y-3">
                  <ClassTurnControl character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />
                  <AttackActions character={character} zh={zh} busy={busy} onAction={onAction} />
                </div>
              </details>
            )}
            <AdvancedCombatTools
              character={character}
              originalCharacter={originalCharacter}
              zh={zh}
              busy={busy}
              onAction={onAction}
              onReincarnation={onReincarnation}
            />
          </div>
        )}

        {drawer?.kind === 'rest' && <div id="combat-rest">{rest}</div>}

        {drawer?.kind === 'saves' && (
          <div id="combat-saves">
            <SavingThrows character={character} zh={zh} busy={busy} onAction={onAction} offlineRuling />
          </div>
        )}
      </SlideOverDrawer>

      {/* Modals for Advanced Roller & Preset Editor */}
      {selectedForRoller && selection && (
        <ActionRoller
          key={selectedForRoller.id}
          action={selectedForRoller}
          initialKind={selection.kind}
          initialSetup={selection.setup}
          character={character}
          zh={zh}
          busy={busy}
          onClose={() => setSelection(null)}
          onAction={onAction}
          onRecord={record => save({ ...state, history: [record, ...state.history].slice(0, 20) })}
          onSavePreset={(enabled, copy, options) => configurePreset(selectedForRoller, enabled, copy, options)}
        />
      )}

      {editing && (
        <PresetEditor
          initial={editing}
          source={editSource}
          character={character}
          zh={zh}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={savePreset}
          onDelete={
            state.presets.some(p => p.id === editing.id)
              ? () =>
                  save({
                    ...state,
                    presets: state.presets.filter(p => p.id !== editing.id),
                    favorites: state.favorites.filter(id => id !== `preset:${editing.id}`),
                  })
              : undefined
          }
        />
      )}
    </section>
  )
}
