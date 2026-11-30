import { useState } from 'react'
import type { spellHealingHitDicePools, SpellHealingHitDieTarget } from '../../../shared/spell-healing'
import { combatButton, combatInput, combatPrimary } from './styles'

const sizes = [4, 6, 8, 10, 12] as const
type Choice = { id: string; die: (typeof sizes)[number]; remaining: number; label: string }

export function SpellHitDiceFields({ zh, busy, pools, limit, onRoll }: {
  zh: boolean; busy: boolean; pools: ReturnType<typeof spellHealingHitDicePools>; limit: number
  onRoll: (target: SpellHealingHitDieTarget) => void
}) {
  const l = (cn: string, en: string) => zh ? cn : en
  const [self, setSelf] = useState(false)
  const [target, setTarget] = useState('')
  const [dice, setDice] = useState<string[]>([])
  const [eligible, setEligible] = useState(false)
  const options: Choice[] = self ? pools.flatMap(pool => {
    const die = sizes.find(size => size === pool.die)
    return die ? [{ ...pool, die, label: l(pool.name, pool.nameEn) }] : []
  }) : sizes.map(die => ({ id: String(die), die, remaining: limit, label: '' }))
  const used = (id: string) => dice.filter(die => die === id).length
  const selected = dice.flatMap(id => options.filter(choice => choice.id === id))
  const allowed = selected.length === dice.length && dice.length > 0 && dice.length <= limit
    && selected.every(choice => used(choice.id) <= choice.remaining)
  const reset = () => { setEligible(false); setDice([]) }

  return <fieldset disabled={busy} className="space-y-2" data-testid="spell-hit-dice">
    <label className="block">{l('治疗对象', 'Healing recipient')}
      <select className={combatInput} value={self ? 'self' : 'other'} onChange={event => { setSelf(event.target.value === 'self'); reset() }}>
        <option value="other">{l('其他生物', 'Another creature')}</option>
        <option value="self">{l('自己', 'Self')}</option>
      </select>
    </label>
    {!self && <label className="block">{l('治疗目标', 'Healing target')}
      <input className={combatInput} maxLength={100} value={target} onChange={event => { setTarget(event.target.value); reset() }} />
    </label>}
    {self && !options.length && <p>{l('本体当前没有可用的已分配生命骰。', 'There are no allocated, unspent Hit Dice for this body.')}</p>}
    <div className="flex flex-wrap gap-2">
      {options.map(({id, die, label, remaining}) => <button
        key={id} type="button" className={combatButton}
        disabled={dice.length >= limit || used(id) >= remaining} onClick={() => setDice([...dice, id])}
      >{self ? `+ ${label} · d${die} · ${remaining - used(id)}` : `+ d${die}`}</button>)}
    </div>
    {dice.length > 0 && <div className="flex flex-wrap gap-2">
      {dice.map((id, index) => <button key={`${id}:${index}`} type="button" className={combatButton}
        onClick={() => setDice(dice.filter((_, i) => i !== index))}
        aria-label={l(`移除第 ${index + 1} 枚生命骰`, `Remove Hit Die ${index + 1}`)}
      >d{options.find(choice => choice.id === id)?.die ?? '—'} ×</button>)}
    </div>}
    <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={eligible} onChange={event => setEligible(event.target.checked)} />
      {l('目标在本次法术范围内，并同意消耗所选未用生命骰', 'The target is in the spell area and agrees to spend these unspent Hit Dice')}
    </label>
    <button type="button" className={combatPrimary} disabled={!eligible || !allowed || !self && !target.trim()}
      onClick={() => onRoll(self ? { kind: 'self', pools: dice } : { kind: 'other', name: target.trim(), sides: selected.map(choice => choice.die) })}
    >{l('掷生命骰治疗', 'Roll Hit Dice healing')}</button>
  </fieldset>
}
