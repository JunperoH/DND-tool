import { useRef, useState } from 'react'
import { readCombatState } from '../../../shared/combat'
import { cannotMakeCheck } from '../../../shared/ability-checks'
import { currentInitiative, initiativePlan } from '../../../shared/initiative'
import type { CharacterAction } from '../../../shared/character-action'
import type { CharacterRecord } from '../../../shared/character-document'
import { CombatDialog } from './CombatDialog'
import { ClassTurnControl } from './ClassActionControls'
import { InitiativeControls } from './InitiativeControls'
import { useCombatResolution } from './useCombatResolution'
import { combatInput, combatPrimary } from './styles'

export function QuickInitiative({ character, zh, busy, onAction, onClose, onOpenRest }: {
  character: CharacterRecord
  zh: boolean
  busy: boolean
  onAction: (action: CharacterAction) => Promise<boolean>
  onClose: () => void
  onOpenRest: () => void
}) {
  const l = (cn: string, en: string) => zh ? cn : en
  const label = l('先攻', 'Initiative')
  const state = readCombatState(character.combat_state_json)

  const [otherMode, setOtherMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal')

  const first = useRef<HTMLSelectElement>(null)
  const resolution = useCombatResolution(character, busy, onAction)
  const result = state.history.find(entry => entry.id === resolution.lastId)
  const selection = { ability: 'roll-initiative', newCombat: true, tabletopOnly: true, surprised: false, otherMode } as const
  const plan = initiativePlan(character, state, selection)
  const count = plan.mode === 'normal' ? 1 : 2
  const expression = count === 1 ? '1d20' : plan.mode === 'advantage' ? '2d20kh1' : '2d20kl1'
  const advanced = <>
    <InitiativeControls {...{ character, zh, busy, onAction, onOpenRest }} />
    {currentInitiative(state)?.surprise === 'active' && <ClassTurnControl {...{ character, zh, busy, onAction }} />}
  </>

  return (
    <CombatDialog title={label} closeLabel={l('关闭先攻', 'Close initiative')} onClose={onClose} initialFocusRef={state.turnMode === 'manual' ? first : undefined}>
      {state.turnMode === 'manual' ? <>
        <form className="space-y-3" onSubmit={event => {
          event.preventDefault()
          if (busy || cannotMakeCheck(character, state)) return
          void resolution.run(selection)
        }}>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 text-sm">{l('额外优势或劣势', 'Additional advantage or disadvantage')}
              <select ref={first} className={combatInput} value={otherMode} onChange={event => setOtherMode(event.target.value as typeof otherMode)}>
                <option value="normal">{l('无', 'None')}</option>
                <option value="advantage">{l('优势', 'Advantage')}</option>
                <option value="disadvantage">{l('劣势', 'Disadvantage')}</option>
              </select>
            </label>

          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="tabular-nums text-muted-foreground">{expression} {plan.bonus < 0 ? '−' : '+'} {Math.abs(plan.bonus)}</p>
            <button type="submit" data-testid="quick-initiative-roll" disabled={busy || cannotMakeCheck(character, state)} className={combatPrimary}>
              {l('掷先攻', 'Roll initiative')}
            </button>
          </div>
          {result && <p role="status" className="border border-success-edge bg-success-surface p-3 text-success">{label} <strong className="text-xl tabular-nums">{result.total}</strong></p>}
          {resolution.error && <p role="alert" className="text-destructive">{l('先攻未保存，请重试。', 'Could not save the roll. Try again.')}</p>}
        </form>
        <details className="border-t border-border">
          <summary className="v3-disclosure">{l('突袭与场景选项', 'Surprise & encounter options')}</summary>
          {advanced}
        </details>
      </> : advanced}
    </CombatDialog>
  )
}
