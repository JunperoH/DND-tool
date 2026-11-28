import type { CharacterRecord } from '../../../shared/character-document'
import { combatSlotAvailability, combatSlotLabel } from '@/lib/combat-costs'
import type { CombatAction } from '@/lib/combat-presets'
import { quickSpellOptions, rememberedSpellSlot } from '@/lib/quick-spell'

export function SpellCardSlot({ action, character, busy, zh, choice, onChoice }: {
  action: CombatAction; character: CharacterRecord; busy: boolean; zh: boolean
  choice: string; onChoice: (slot: string) => void
}) {
  const l = (cn: string, en: string) => zh ? cn : en
  const spell = action.spell!
  const options = quickSpellOptions(character, action)
  if (!options || !(spell.level ?? 0)) return null
  const { slots, defaultSlot } = options
  if (!defaultSlot) return <p className="v3-card-slot">{l('无可用法术位', 'No slots available')}</p>
  const remembered = rememberedSpellSlot(character.id, spell.spell_id)
  const slotId = choice || slots.find(slot => slot.id === remembered)?.id || defaultSlot.id
  return <div className="v3-card-slot">
    <select aria-label={l('法术位', 'Spell slot')} value={slotId} disabled={busy} onChange={event => onChoice(event.target.value)}>
      {!slots.some(slot => slot.id === slotId) && <option value={slotId} disabled>{l('查看施放选项', 'See cast options')}</option>}
      {slots.map(slot => <option key={slot.id} value={slot.id} disabled={slot.remaining === 0}>{combatSlotLabel(slot, zh)} · {l(`${slot.level} 环`, `L${slot.level}`)} · {combatSlotAvailability(slot, zh)}</option>)}
    </select>
  </div>
}
