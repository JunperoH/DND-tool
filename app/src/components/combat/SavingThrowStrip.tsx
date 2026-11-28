import { Popover } from '@base-ui/react/popover'
import { Ellipsis, Shield, X } from 'lucide-react'
import { CHECK_ABILITIES } from '../../../shared/ability-check-state'
import { readCombatState } from '../../../shared/combat'
import { combatSaveBreakdown } from '../../../shared/combat-character'
import { automaticallyFailsSave } from '../../../shared/conditions'
import { savingThrowMode } from '../../../shared/saving-throws'
import type { CharacterRecord } from '../../../shared/character-document'
import type { CharacterAction } from '../../../shared/character-action'
import { useEffect, useRef, useState } from 'react'
import { useCombatResolution } from './useCombatResolution'
import { signed } from '@/lib/combat-presets'

type SaveAbility = typeof CHECK_ABILITIES[number]

export function SavingThrowStrip({ character, busy, zh, onAction, active, onMore }: {
  character: CharacterRecord; busy: boolean; zh: boolean; active: boolean
  onAction: (command: CharacterAction) => Promise<boolean>; onMore: () => void
}) {
  const root = useRef<HTMLDivElement>(null)

  const [selected, setSelected] = useState<SaveAbility | null>(null)
  const [savedDc, setSavedDc] = useState<Partial<Record<SaveAbility, number>>>({})
  const lastSave = useRef<SaveAbility | null>(null)
  const state = readCombatState(character.combat_state_json)
  const { run, lastId, error } = useCombatResolution(character, busy, onAction)
  const result = state.history.find(entry => entry.id === lastId)
  const resultDc = result?.geniusSaveWindow?.dc
  const names = zh ? ['力量', '敏捷', '体质', '智力', '感知', '魅力'] : ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']

  async function roll(save: SaveAbility, dc?: number) {
    if (await run({ ability: 'roll-saving-throw', save, dc })) {
      lastSave.current = save
      setSavedDc(previous => ({ ...previous, [save]: dc }))
      setSelected(current => current === save ? null : current)
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!active || selected || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !/^[1-6r]$/i.test(event.key) || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], dialog')) ||
          document.querySelector('dialog[open]')) return
      const key = event.key.toLowerCase() === 'r' && lastSave.current ? CHECK_ABILITIES.indexOf(lastSave.current) + 1 : event.key
      const button = root.current?.querySelector<HTMLButtonElement>(`[data-save-key="${key}"]`)
      if (button && !button.disabled) { event.preventDefault(); button.click() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, selected])

  return <div ref={root} className="v3-saves" data-testid="saving-throw-strip">
    <span className="v3-saves-label" title={zh ? '1–6 掷豁免，R 重掷上次快速豁免' : '1–6: roll a save. R: repeat the last quick save.'}><Shield size={15} aria-hidden="true" />{zh ? '自身豁免' : 'Saving throws'}</span>
    <button type="button" className="v3-sidebar-link v3-save-more" aria-label={zh ? '更多豁免选项' : 'More save options'}
      title={zh ? '更多豁免选项' : 'More save options'} onClick={onMore}><Ellipsis size={16} aria-hidden="true" /></button>
    <div className="v3-save-list">
      {CHECK_ABILITIES.map((save, index) => <SavingThrowChip key={save} save={save} name={names[index]} index={index} zh={zh}
        breakdown={combatSaveBreakdown(character, save)} fails={automaticallyFailsSave(character, save, state)}
        mode={selected === save ? savingThrowMode(character, state, save) : 'normal'}
        busy={busy} dead={character.life_status === 'dead'} dc={savedDc[save]} open={selected === save}
        error={selected === save && error}
        onOpenChange={open => setSelected(current => open ? save : current === save ? null : current)}
        onRoll={dc => void roll(save, dc)} />)}
    </div>
    {(result || error) && <small className="v3-save-result" role="status">{error ? (zh ? '豁免保存失败' : 'Save roll could not be saved') : <>
      {zh ? result?.name : result?.nameEn || result?.name} <strong>{result?.total}</strong>
      {resultDc != null && result && <> / DC {resultDc} · {result.total >= resultDc ? (zh ? '成功' : 'Success') : (zh ? '失败' : 'Failure')}</>}
    </>}</small>}
  </div>
}

function SavingThrowChip({ save, name, index, zh, breakdown, fails, mode, busy, dead, dc, open, error, onOpenChange, onRoll }: {
  save: SaveAbility; name: string; index: number; zh: boolean
  breakdown: ReturnType<typeof combatSaveBreakdown>; fails: boolean; mode: ReturnType<typeof savingThrowMode>
  busy: boolean; dead: boolean; dc?: number; open: boolean; error: boolean
  onOpenChange: (open: boolean) => void; onRoll: (dc?: number) => void
}) {
  const chip = useRef<HTMLDivElement>(null)
  const dcInput = useRef<HTMLInputElement>(null)
  const l = (cn: string, en: string) => zh ? cn : en
  const { total, modifier, proficiency, formAdjustment } = breakdown

  return <Popover.Root open={open} onOpenChange={onOpenChange}>
    <div ref={chip} className="v3-save-chip" data-auto-fail={fails || undefined}>
      <button type="button" data-save-key={index + 1} data-testid={`v3-save-${save}`} disabled={busy || fails || dead}
        aria-label={`${l('掷', 'Roll ')}${name} ${signed(total)}${proficiency !== null ? l('（熟练）', ' (proficient)') : ''}`}
        onClick={() => onRoll(dc)}>
        {name} <strong>{signed(total)}</strong>{proficiency !== null && <span className="v3-proficient" aria-hidden="true">●</span>}
      </button>
      <Popover.Trigger aria-label={`${name} ${l('豁免选项', 'save options')}`}><Ellipsis size={14} aria-hidden="true" /></Popover.Trigger>
    </div>
    <Popover.Portal>
      <Popover.Positioner anchor={chip} side="bottom" align="start" sideOffset={8} positionMethod="fixed" collisionPadding={8}
        className="v3-save-positioner">
        <Popover.Popup className="v3-save-popover" data-testid="v3-save-popover"
          initialFocus={interaction => interaction === 'touch' ? false : dcInput.current}>
          <Popover.Arrow className="v3-save-arrow" />
          <header>
            <Popover.Title>{l(`${name}豁免`, `${name} save`)} <strong>{signed(total)}</strong></Popover.Title>
            <Popover.Close aria-label={l('关闭豁免明细', 'Close save details')}><X size={15} aria-hidden="true" /></Popover.Close>
          </header>
          <dl>
            <div><dt>{l('属性调整', 'Ability modifier')}</dt><dd>{signed(modifier)}</dd></div>
            <div><dt>{l('熟练加值', 'Proficiency bonus')}</dt><dd>{proficiency === null ? '—' : signed(proficiency)}</dd></div>
            <div><dt>{formAdjustment ? l('形态调整', 'Form adjustment') : l('其他调整', 'Other modifiers')}</dt><dd>{signed(formAdjustment)}</dd></div>
          </dl>
          {fails && <p>{l('当前状态使此豁免自动失败。', 'Your current condition automatically fails this save.')}</p>}
          {!fails && mode !== 'normal' && <p>{mode === 'advantage' ? l('优势 · 2d20 取高', 'Advantage · keep the higher d20') : l('劣势 · 2d20 取低', 'Disadvantage · keep the lower d20')}</p>}
          <SavePopoverForm inputRef={dcInput} {...{ zh, busy, dead, fails, dc, onRoll }} />
          {error && <p role="alert">{l('豁免未保存，请重试。', 'Save could not be recorded. Try again.')}</p>}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
}

function SavePopoverForm({ inputRef, zh, busy, dead, fails, dc, onRoll }: {
  inputRef: React.RefObject<HTMLInputElement | null>
  zh: boolean; busy: boolean; dead: boolean; fails: boolean
  dc?: number; onRoll: (dc?: number) => void
}) {

  const canRoll = !busy && !dead && !fails
  return <form onSubmit={event => {
    event.preventDefault()
    if (!canRoll || !inputRef.current?.validity.valid) return
    const value = inputRef.current.value
    onRoll(value === '' ? undefined : Number(value))
  }}>

    <div className="v3-save-popover-controls">
      <label>DC <input ref={inputRef} type="number" min={1} max={1000} inputMode="numeric" defaultValue={dc} placeholder="—" disabled={busy} /></label>
      <button type="submit" disabled={!canRoll}>{zh ? '掷骰' : 'Roll'}</button>
    </div>
  </form>
}
