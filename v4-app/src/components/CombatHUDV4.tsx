import { Popover } from '@base-ui/react/popover'
import {
  Activity,
  ChevronRight,
  Ellipsis,
  Focus,
  Footprints,
  HeartPulse,
  Minus,
  Plus,
  Shield,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CharacterAction } from '@shared/character-action'
import type { CharacterRecord } from '@shared/character-document'
import type { CombatState } from '@shared/combat'
import { CHECK_ABILITIES } from '@shared/ability-check-state'
import { combatSaveBreakdown } from '@shared/combat-character'
import { pendingConcentrationCheck } from '@shared/concentration-checks'
import { activeConditions, automaticallyFailsSave } from '@shared/conditions'
import { conditionLabels } from '@shared/effect-state'
import { MAJESTY_FOCUS } from '@shared/glamour-state'
import { FAVORED_FOE } from '@shared/ranger-feature-choice'
import { saveModifierLimit, savingThrowMode } from '@shared/saving-throws'
import { useCombatResolution } from '@/components/combat/useCombatResolution'
import { SpellTempHpResults } from '@/components/combat/SpellTempHp'
import { signed } from '@/lib/combat-presets'
import { parseSaveModifier } from '@/lib/saving-throw-input'
import { useToast } from '@v4/context/ToastContext'

type SaveAbility = (typeof CHECK_ABILITIES)[number]

export interface VitalsSummary {
  hp: number
  maxHp: number | null
  tempHp: number
  armorClass: number | null
  initiative: number | null
  speed: number | null
  speedDetail?: string
  lifeStatus: string
  isDead: boolean
}

interface CombatHUDV4Props {
  character: CharacterRecord
  state: CombatState
  vitals: VitalsSummary
  zh: boolean
  busy: boolean
  isCombatTab: boolean
  hpAmount: string
  onHpAmountChange: (v: string) => void
  onDamage: (amount: number) => Promise<void>
  onHeal: (amount: number) => Promise<void>
  onGainTempHp: (amount: number) => Promise<void>
  onClearTempHp: () => Promise<void>
  onAction: (action: CharacterAction) => Promise<boolean>
  onInitiative: () => void
  onOpenConcentration: () => void
  onOpenEffects: () => void
  onOpenMoreSaves: () => void
}

export function CombatHUDV4({
  character,
  state,
  vitals,
  zh,
  busy,
  isCombatTab,
  hpAmount,
  onHpAmountChange,
  onDamage,
  onHeal,
  onGainTempHp,
  onClearTempHp,
  onAction,
  onInitiative,
  onOpenConcentration,
  onOpenEffects,
  onOpenMoreSaves,
}: CombatHUDV4Props) {
  const l = (cn: string, en: string) => (zh ? cn : en)
  const { pushToast } = useToast()
  const [tempOpen, setTempOpen] = useState(false)
  const [tempInput, setTempInput] = useState('')

  const ratio = vitals.maxHp && vitals.maxHp > 0 ? Math.min(1, Math.max(0, vitals.hp / vitals.maxHp)) : 0
  const hpState = ratio <= 0.25 ? 'critical' : ratio <= 0.5 ? 'bloodied' : 'healthy'
  const parsedCustom = Number(hpAmount)
  const validCustom = Number.isInteger(parsedCustom) && parsedCustom > 0
  const parsedTemp = Number(tempInput)
  const validTemp = Number.isInteger(parsedTemp) && parsedTemp > 0

  const spell = character.spells.find(entry => entry.spell_id === state.concentration)
  const concentrationLabel = state.concentration === MAJESTY_FOCUS
    ? l('统御光环', 'Mantle of Majesty')
    : state.concentration === FAVORED_FOE
      ? l('宿怨', 'Favored Foe')
      : spell
        ? (zh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh)
        : state.concentration
          ? l('专注中', 'Active')
          : l('未专注', 'None')

  const pendingConc = pendingConcentrationCheck(state)
  const conditions = [...activeConditions(character, state)]
  const conditionNames = conditions.map(c => conditionLabels[c][zh ? 0 : 1])

  return (
    <div className="v4-hud-wrap" data-testid="combat-overview">
      <div className="v4-hud-inner">
        <div className="v4-hud-main-row">
          {/* HP and adjustments */}
          <div className="v4-hp-module" data-state={hpState}>
            <div className="v4-hp-readout">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold leading-none text-muted-foreground">
                  <HeartPulse size={12} className={hpState === 'critical' ? 'text-destructive' : 'text-success'} aria-hidden="true" />
                  {l('生命', 'HP')}
                </span>
                <div className="v4-hp-numbers" aria-live="polite">
                  <strong data-testid="hp-current" className={hpState === 'critical' ? 'text-destructive' : ''}>
                    {vitals.hp}
                  </strong>
                  <span>/{vitals.maxHp ?? '—'}</span>
                </div>
                {vitals.tempHp > 0 && (
                  <button
                    type="button"
                    onClick={() => setTempOpen(o => !o)}
                    className="v4-pill v4-pill--arcane !px-1.5 !py-0 !text-[10px]"
                    title={l('点击调整临时生命', 'Click to adjust temp HP')}
                  >
                    +{vitals.tempHp}
                  </button>
                )}
              </div>
              <div className="v4-hp-track mt-1.5">
                <div className="v4-hp-fill" data-state={hpState} style={{ width: `${Math.round(ratio * 100)}%` }} />
              </div>
            </div>

            {isCombatTab && (
              <div className="flex flex-wrap items-center gap-1.5 border-l border-border pl-2.5">
                <input
                  data-testid="hp-amount"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={hpAmount}
                  onChange={e => onHpAmountChange(e.target.value)}
                  disabled={busy}
                  aria-label={l('生命变动数值', 'HP delta amount')}
                  className="v4-hp-custom-input"
                />
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="take-damage"
                    disabled={!validCustom || busy || vitals.isDead}
                    onClick={() => validCustom && void onDamage(parsedCustom)}
                    className="v4-btn v4-btn--danger v4-btn--sm"
                    title={l('扣减输入伤害值', 'Take entered damage')}
                  >
                    <Minus size={13} aria-hidden="true" />{l('伤', 'Dmg')}
                  </button>
                  <button
                    type="button"
                    data-testid="heal"
                    disabled={!validCustom || busy || vitals.isDead}
                    onClick={() => validCustom && void onHeal(parsedCustom)}
                    className="v4-btn v4-btn--success v4-btn--sm"
                    title={l('恢复输入治疗值', 'Heal entered HP')}
                  >
                    <Plus size={13} aria-hidden="true" />{l('治', 'Heal')}
                  </button>
                </div>
                {/* Collapsible Temp HP Trigger */}
                {!tempOpen ? (
                  <button
                    type="button"
                    onClick={() => setTempOpen(true)}
                    disabled={vitals.isDead}
                    className="v4-btn v4-btn--ghost v4-btn--sm !px-2 text-xs text-arcane"
                    title={l('临时生命值', 'Temporary HP')}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    {vitals.tempHp > 0 ? l('调临命', 'Temp') : l('+临命', '+Temp')}
                  </button>
                ) : (
                  <div className="flex items-center gap-1 rounded-md border border-arcane-edge bg-arcane-surface px-1.5 py-0.5">
                    <input
                      data-testid="temp-hp-amount"
                      type="number"
                      min={1}
                      inputMode="numeric"
                      value={tempInput}
                      onChange={e => setTempInput(e.target.value)}
                      placeholder={l('临命', 'Tmp')}
                      aria-label={l('临时生命值', 'Temp HP')}
                      className="v4-hp-custom-input !w-12 !min-h-7 !text-xs"
                    />
                    <button
                      type="button"
                      data-testid="gain-temp-hp"
                      disabled={!validTemp || busy || vitals.isDead}
                      onClick={() => {
                        if (!validTemp) return
                        void onGainTempHp(parsedTemp).then(() => {
                          setTempInput('')
                          setTempOpen(false)
                        })
                      }}
                      className="v4-btn v4-btn--primary v4-btn--sm !min-h-7 !px-2"
                    >
                      <Plus size={12} />
                    </button>
                    {vitals.tempHp > 0 && (
                      <button
                        type="button"
                        data-testid="clear-temp-hp"
                        disabled={busy}
                        onClick={() => void onClearTempHp().then(() => setTempOpen(false))}
                        className="v4-btn v4-btn--ghost v4-btn--sm !min-h-7 !px-1.5 text-destructive"
                        title={l('清除临时生命', 'Clear temp HP')}
                      >
                        <X size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTempOpen(false)}
                      className="v4-btn v4-btn--ghost v4-btn--sm !min-h-7 !px-1"
                      aria-label={l('收起', 'Close')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Core Stat Tiles */}
          <div className="v4-vital-strip">
            <div className="v4-vital-tile">
              <Shield size={15} className="text-brass" aria-hidden="true" />
              <div>
                <span className="v4-vital-tile-label">{l('护甲 AC', 'AC')}</span>
                <span className="v4-vital-tile-value" data-testid="stat-armorClass">{vitals.armorClass ?? '—'}</span>
              </div>
            </div>

            <button type="button" className="v4-vital-tile" data-testid="open-initiative" onClick={onInitiative}>
              <Swords size={15} className="text-brass" aria-hidden="true" />
              <div className="text-left">
                <span className="v4-vital-tile-label">{l('先攻', 'Init')}</span>
                <span className="v4-vital-tile-value">
                  {vitals.initiative === null ? '—' : signed(vitals.initiative)}
                </span>
              </div>
              <ChevronRight size={13} className="text-muted-foreground" aria-hidden="true" />
            </button>

            <div className="v4-vital-tile">
              <Footprints size={15} className="text-muted-foreground" aria-hidden="true" />
              <div>
                <span className="v4-vital-tile-label">{l('速度', 'Speed')}</span>
                <span className="v4-vital-tile-value">
                  {vitals.speed ?? '—'}<span className="ml-0.5 text-[11px] font-normal text-muted-foreground">ft</span>
                </span>
              </div>
              {vitals.speedDetail && <span className="v4-pill hidden xl:inline-flex">{vitals.speedDetail}</span>}
            </div>

            <button
              type="button"
              className="v4-vital-tile"
              data-active={Boolean(state.concentration) && !pendingConc}
              data-alert={Boolean(pendingConc)}
              onClick={onOpenConcentration}
            >
              <Focus size={15} className={pendingConc ? 'text-warning' : state.concentration ? 'text-success' : 'text-muted-foreground'} aria-hidden="true" />
              <div className="max-w-[9.5rem] text-left">
                <span className="v4-vital-tile-label">{l('专注', 'Concentration')}</span>
                <span className="block truncate text-xs font-semibold text-foreground">{concentrationLabel}</span>
              </div>
            </button>

            <button
              type="button"
              className="v4-vital-tile"
              data-alert={conditions.length > 0}
              onClick={onOpenEffects}
            >
              <Activity size={15} className={conditions.length > 0 ? 'text-warning' : 'text-muted-foreground'} aria-hidden="true" />
              <div className="max-w-[9.5rem] text-left">
                <span className="v4-vital-tile-label">{l('状态', 'Conditions')}</span>
                <span className="block truncate text-xs font-semibold text-foreground">
                  {conditionNames.length > 0 ? conditionNames.join(' · ') : l('正常', 'Clear')}
                </span>
              </div>
            </button>
          </div>
        </div>

        {isCombatTab && tempOpen && <SpellTempHpResults {...{ character, zh, busy, onAction }} />}

        {/* Saving Throw Ribbon (Combat tab only) */}
        {isCombatTab && (
          <SavesRibbonV4
            character={character}
            state={state}
            busy={busy}
            zh={zh}
            active={isCombatTab}
            onAction={onAction}
            onMore={onOpenMoreSaves}
            onRolled={(name, total) => {
              pushToast({
                title: `${name} · ${total}`,
                tone: 'info',
              })
            }}
          />
        )}

        {/* Pending Concentration Alert Banner */}
        {pendingConc && (
          <button
            type="button"
            data-testid="pending-concentration-badge"
            onClick={onOpenConcentration}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-warning-edge bg-warning-surface px-3 py-1.5 text-left text-xs font-bold text-warning transition-colors hover:brightness-110"
          >
            <span className="inline-flex items-center gap-2">
              <ShieldAlert size={15} aria-hidden="true" />
              {l(`受伤触发待处理专注豁免 · DC ${pendingConc.dc}`, `Pending concentration save · DC ${pendingConc.dc}`)}
            </span>
            <span className="inline-flex items-center gap-1">
              {l('立即结算', 'Resolve now')} <ChevronRight size={14} />
            </span>
          </button>
        )}
      </div>
    </div>
  )
}

function SavesRibbonV4({
  character,
  state,
  busy,
  zh,
  active,
  onAction,
  onMore,
  onRolled,
}: {
  character: CharacterRecord
  state: CombatState
  busy: boolean
  zh: boolean
  active: boolean
  onAction: (action: CharacterAction) => Promise<boolean>
  onMore: () => void
  onRolled: (name: string, total: number) => void
}) {
  const root = useRef<HTMLDivElement>(null)

  const [selected, setSelected] = useState<SaveAbility | null>(null)
  const lastSave = useRef<{ save: SaveAbility; otherModifier: number } | null>(null)
  const { run, lastId, error } = useCombatResolution(character, busy, onAction)
  const announcedId = useRef<string | null>(null)
  const result = state.history.find(entry => entry.id === lastId)
  const names = zh ? ['力量', '敏捷', '体质', '智力', '感知', '魅力'] : ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']

  useEffect(() => {
    if (result && result.id !== announcedId.current) {
      announcedId.current = result.id
      const name = zh ? result.name : result.nameEn || result.name
      onRolled(name, result.total)
    }
  }, [result, zh, onRolled])

  async function roll(save: SaveAbility, otherModifier = 0) {
    if (await run({ ability: 'roll-saving-throw', save, otherModifier })) {
      lastSave.current = { save, otherModifier }
      setSelected(curr => (curr === save ? null : curr))
    }
  }
  const repeatRoll = useEffectEvent((previous: NonNullable<typeof lastSave.current>) => {
    void roll(previous.save, previous.otherModifier)
  })

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        !active ||
        selected ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !/^[1-6r]$/i.test(event.key) ||
        (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], dialog')) ||
        document.querySelector('dialog[open]')
      ) {
        return
      }
      const previous = event.key.toLowerCase() === 'r' ? lastSave.current : null
      const key = previous ? CHECK_ABILITIES.indexOf(previous.save) + 1 : event.key
      const button = root.current?.querySelector<HTMLButtonElement>(`[data-save-key="${key}"]`)
      if (button && !button.disabled) {
        event.preventDefault()
        if (previous) repeatRoll(previous)
        else button.click()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, selected])

  return (
    <div ref={root} className="v4-saves-ribbon" data-testid="saving-throw-strip">
      <span className="v4-saves-ribbon-label" title={zh ? '快捷键 1–6 掷对应豁免，R 重掷上次' : 'Keys 1–6 roll saves; R repeats last'}>
        <Shield size={13} aria-hidden="true" />
        {zh ? '豁免' : 'Saves'}
      </span>

      <div className="flex flex-wrap items-center gap-1.5">
        {CHECK_ABILITIES.map((save, index) => (
          <SaveChipV4
            key={save}
            save={save}
            name={names[index]}
            index={index}
            zh={zh}
            breakdown={combatSaveBreakdown(character, save)}
            fails={automaticallyFailsSave(character, save, state)}
            mode={selected === save ? savingThrowMode(character, state, save) : 'normal'}
            busy={busy}
            dead={character.life_status === 'dead'}
            open={selected === save}
            error={selected === save && error}
            onOpenChange={open => setSelected(curr => (open ? save : curr === save ? null : curr))}
            onRoll={otherModifier => void roll(save, otherModifier)}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={onMore}
        className="v4-btn v4-btn--ghost v4-btn--sm ml-auto !px-2 text-xs"
        title={zh ? '更多豁免与职业选项' : 'More save options'}
      >
        <Ellipsis size={14} aria-hidden="true" />
        <span className="hidden sm:inline">{zh ? '高级豁免' : 'Advanced'}</span>
      </button>
    </div>
  )
}

function SaveChipV4({
  save,
  name,
  index,
  zh,
  breakdown,
  fails,
  mode,
  busy,
  dead,
  open,
  error,
  onOpenChange,
  onRoll,
}: {
  save: SaveAbility
  name: string
  index: number
  zh: boolean
  breakdown: ReturnType<typeof combatSaveBreakdown>
  fails: boolean
  mode: ReturnType<typeof savingThrowMode>
  busy: boolean
  dead: boolean
  open: boolean
  error: boolean
  onOpenChange: (open: boolean) => void
  onRoll: (otherModifier?: number) => void
}) {
  const chip = useRef<HTMLDivElement>(null)
  const modifierInput = useRef<HTMLInputElement>(null)
  const [modifierText, setModifierText] = useState('')

  const l = (cn: string, en: string) => (zh ? cn : en)
  const { total, modifier, proficiency, formAdjustment } = breakdown
  const otherModifier = parseSaveModifier(modifierText)
  const canRoll = !busy && !dead && !fails

  return (
    <Popover.Root open={open} onOpenChange={nextOpen => {
      if (nextOpen) setModifierText('')
      onOpenChange(nextOpen)
    }}>
      <div
        ref={chip}
        className="v4-save-chip-wrap"
        data-proficient={proficiency !== null || undefined}
        data-auto-fail={fails || undefined}
      >
        <button
          type="button"
          className="v4-save-roll-btn"
          data-save-key={index + 1}
          data-testid={`v3-save-${save}`}
          disabled={busy || fails || dead}
          aria-label={`${l('掷', 'Roll ')}${name} ${signed(total)}`}
          onClick={() => onRoll()}
        >
          <span className="v4-save-keycap hidden md:inline">{index + 1}</span>
          <span>{name}</span>
          <strong>{signed(total)}</strong>
          {proficiency !== null && <span className="v4-save-pip" aria-hidden="true" />}
        </button>
        <Popover.Trigger className="v4-save-opt-btn" aria-label={`${name} ${l('豁免明细', 'save details')}`}>
          <Ellipsis size={13} aria-hidden="true" />
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Positioner anchor={chip} side="bottom" align="start" sideOffset={8} positionMethod="fixed" collisionPadding={8} className="v3-save-positioner">
          <Popover.Popup className="v3-save-popover" data-testid="v3-save-popover" initialFocus={interaction => (interaction === 'touch' ? false : modifierInput.current)}>
            <Popover.Arrow className="v3-save-arrow" />
            <header>
              <Popover.Title>
                {l(`${name}豁免`, `${name} Save`)} <strong>{signed(total + (otherModifier ?? 0))}</strong>
              </Popover.Title>
              <Popover.Close aria-label={l('关闭', 'Close')} className="rounded p-1 hover:bg-muted">
                <X size={14} />
              </Popover.Close>
            </header>
            <dl>
              <div><dt>{l('属性调整', 'Ability mod')}</dt><dd>{signed(modifier)}</dd></div>
              <div><dt>{l('熟练加值', 'Proficiency')}</dt><dd>{proficiency === null ? '—' : signed(proficiency)}</dd></div>
              {formAdjustment !== 0 && <div><dt>{l('形态调整', 'Form mod')}</dt><dd>{signed(formAdjustment)}</dd></div>}
            </dl>
            {fails && <p className="mb-2 text-xs text-destructive">{l('当前状态使此豁免自动失败。', 'Auto-fails due to current condition.')}</p>}
            {!fails && mode !== 'normal' && (
              <p className="mb-2 text-xs text-warning">
                {mode === 'advantage' ? l('优势 · 2d20 取高', 'Advantage · keep higher') : l('劣势 · 2d20 取低', 'Disadvantage · keep lower')}
              </p>
            )}
            <form
              onSubmit={e => {
                e.preventDefault()
                if (canRoll && otherModifier !== undefined) onRoll(otherModifier)
              }}
            >

              <div className="v3-save-popover-controls">
                <label className="text-xs text-muted-foreground">
                  {l('其他调整', 'Other modifier')}
                  <input ref={modifierInput} type="text" value={modifierText} onChange={event => setModifierText(event.target.value)} placeholder="0" aria-invalid={otherModifier === undefined} disabled={busy} />
                </label>
                <button type="submit" disabled={!canRoll || otherModifier === undefined}>
                  {l('掷骰', 'Roll')}
                </button>
              </div>
            </form>
            {otherModifier === undefined && <p role="status" className="mt-2 text-xs text-destructive">{l(`请输入 −${saveModifierLimit} 到 +${saveModifierLimit} 的整数。`, `Enter a whole number from −${saveModifierLimit} to +${saveModifierLimit}.`)}</p>}
            {error && <p role="alert" className="mt-2 text-xs text-destructive">{l('保存失败，请重试。', 'Failed to record save.')}</p>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
