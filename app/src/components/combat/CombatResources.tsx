import { useState, type ReactNode } from 'react'
import { ChevronDown, Minus, Plus, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CharacterAction } from '../../../shared/character-action'
import type { CharacterRecord } from '../../../shared/character-document'
import type { CharacterResourceState } from '../../../shared/character-runtime'
import { SORCERY_POINTS } from '../../../shared/sorcerer-combat'
import { parseJson } from '@/engine/types'
import { combatSlotLabel, combatSlotPool, combatSlots, spendCombatSlot } from '@/lib/combat-costs'
import { SpellSlotSpendingNotice } from './SpellSlotSpendingNotice'
import { combatInput } from './styles'

function positiveInteger(value: string) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 ? number : 0
}

function ResourceBalance({ label, name, remaining, total, testId, id, zh, spent, blocked, inactive, onSpend, onReturn }: {
  label: ReactNode; name: string; remaining: number; total: number; testId?: string; id: string; zh: boolean;
  spent: number; blocked: boolean; inactive?: boolean; onSpend: () => void; onReturn: () => void;
}) {
  const spendLabel = zh ? `使用 1 次 · ${name}` : `Use 1 · ${name}`
  const returnLabel = zh ? `返还 1 次 · ${name}` : `Return 1 · ${name}`
  return <div className="v3-resource-balance">
    <span>{label}</span>
    {total > 0 && <meter aria-label={name} min={0} max={total} value={remaining} />}
    <div className="v3-resource-stepper">
      <button type="button" aria-label={spendLabel} title={spendLabel} data-testid={`spend-${id}`} disabled={blocked || inactive || !remaining}
        onClick={event => { if (event.detail < 2) onSpend() }}><Minus size={15} aria-hidden="true" /></button>
      <strong data-testid={testId} data-empty={remaining === 0 || undefined} aria-live="polite">{remaining} / {total}</strong>
      <button type="button" aria-label={returnLabel} title={returnLabel} data-testid={`return-${id}`} disabled={blocked || !spent}
        onClick={event => { if (event.detail < 2) onReturn() }}><Plus size={15} aria-hidden="true" /></button>
    </div>
  </div>
}

export function CombatResources({ character, zh, busy, managing, onToggle, onAction, sorceryUses }: {
  character: CharacterRecord; zh: boolean; busy: boolean; managing: boolean; onToggle: () => void;
  onAction: (action: CharacterAction) => Promise<boolean>; sorceryUses: ReactNode;
}) {
  const { t } = useTranslation()
  const l = (cn: string, en: string) => zh ? cn : en
  const [pointsOpen, setPointsOpen] = useState(false)
  const [draft, setDraft] = useState({ id: '', name: '', max: '1', reset: 'short' as 'short' | 'long' })
  const [editing, setEditing] = useState(false)
  const slots = combatSlots(character, 0)
  const hasPactSlots = slots.some(slot => slot.pact)
  const resources = Object.entries(parseJson<Record<string, CharacterResourceState>>(character.feature_resources_json, {}))
  const regular: number[] = []
  for (const slot of slots) {
    if (!slot.pact && !slot.created) regular[slot.level - 1] = slot.total
  }
  const used = parseJson<number[]>(character.spell_slots_used_json, [])
  const dead = character.life_status === 'dead'
  const button = 'v3-small-button'

  function newResource() {
    setDraft({ id: '', name: '', max: '1', reset: 'short' })
    setEditing(true)
  }

  async function saveResource() {
    const max = positiveInteger(draft.max)
    const name = draft.name.trim()
    if (busy || !max || !name) return
    if (await onAction({ type: 'configureResource', resourceId: draft.id || `custom-${crypto.randomUUID()}`, name, max, reset: draft.reset })) setEditing(false)
  }

  return <section id="combat-resources" tabIndex={-1} className="v3-dock-card v3-sidebar-resources" data-testid="combat-sidebar-resources">
    <header>
      <h2><Wallet size={16} aria-hidden="true" />{l('资源', 'Resources')}</h2>
      <button type="button" className="v3-sidebar-link v3-card-toggle" data-testid="toggle-combat-resources" aria-expanded={managing}
        aria-controls="combat-resource-balances" onClick={onToggle}>{managing ? l('收起管理', 'Close management') : l('管理', 'Manage')}<ChevronDown size={16} aria-hidden="true" /></button>
    </header>
    <div id="combat-resource-balances">
      {!slots.length && !resources.some(([, resource]) => !resource.inactive && resource.max > 0) && <p className="v3-empty">{l('暂无次数型资源', 'No tracked pools')}</p>}
      <ul>
        {slots.map(slot => {
          const pool = combatSlotPool(slot)
          const key = pool === 'pact' ? 'pact' : `${pool}-${slot.level}`
          const remainingId = pool === 'pact' ? 'pact-remaining' : `${pool}-remaining-${slot.level}`
          const levelLabel = t('charView.levelSlot', { level: slot.level })
          const label = slot.pact ? t('charView.pactSlot', { level: slot.level }) : slot.created
            ? l(`临时 ${slot.level} 环`, `Created · L${slot.level}`) : hasPactSlots ? `${combatSlotLabel(slot, zh)} ${levelLabel}` : levelLabel
          return <li key={slot.id} data-testid={slot.created ? 'created-spell-slot' : undefined}>
            <ResourceBalance id={key} name={label} label={label} total={slot.total} remaining={slot.remaining} testId={remainingId} zh={zh}
              spent={slot.total - slot.remaining} blocked={busy || dead} onSpend={() => void onAction(spendCombatSlot(slot))}
              onReturn={() => void onAction(pool === 'pact' ? { type: 'returnSpellSlot', pool } : { type: 'returnSpellSlot', pool, level: slot.level })} />
            {slot.created && managing && <small className="text-muted-foreground">{l('短休保留，长休消失', 'Vanishes on a long rest')}</small>}
          </li>
        })}
        {resources.map(([id, resource]) => {
          const label = (zh ? resource.name : resource.nameEn || resource.name) || id
          const remaining = Math.max(0, resource.max - resource.used)
          const isSorcery = id === SORCERY_POINTS && !resource.inactive
          return <li key={id} data-testid={`resource-${id}`} hidden={!managing && (resource.inactive || resource.max <= 0)}>
            <ResourceBalance id={id} name={label} label={isSorcery ? <button type="button" className="v3-resource-name v3-card-toggle"
              aria-label={l('术法点用途', 'Sorcery point uses')} aria-expanded={pointsOpen} aria-controls="combat-sorcery-uses"
              onClick={() => setPointsOpen(open => !open)}>{label}<ChevronDown size={13} aria-hidden="true" /></button> : label}
              total={resource.max} remaining={remaining} zh={zh} spent={resource.used} blocked={busy || dead} inactive={resource.inactive}
              onSpend={() => void onAction({ type: 'useFeatureResource', resourceId: id, amount: 1 })}
              onReturn={() => void onAction({ type: 'returnFeatureResource', resourceId: id, amount: 1 })} />
            {isSorcery && <div id="combat-sorcery-uses" className="v3-resource-details" hidden={!pointsOpen}>{sorceryUses}</div>}
            <div className="v3-resource-details" hidden={!managing}>
              <small>{resource.reset === 'short' ? t('charView.shortRest') : t('charView.longRest')} · {resource.sourceId ? l('规则资源', 'Rule resource') : l('自定义', 'Custom')}
                {resource.inactive && l(' · 当前不可用，保留已用次数', ' · Unavailable; spending retained')}
                {resource.used > resource.max && l(` · 已用 ${resource.used}，上限变更不返还`, ` · ${resource.used} spent; capacity changes do not refund uses`)}</small>
              {!resource.sourceId && <div className="v3-resource-actions">
                  <button type="button" className={button} disabled={busy} onClick={() => {
                    setDraft({ id, name: resource.name ?? id, max: String(resource.max), reset: resource.reset }); setEditing(true)
                  }}>{l('修改', 'Edit')}</button>
                  <button type="button" className={button} disabled={busy} onClick={() => void onAction({ type: 'removeResource', resourceId: id })}>{t('charView.remove')}</button>
              </div>}
            </div>
          </li>
        })}
      </ul>
      <div hidden={!managing} className="v3-resource-footer">
        <SpellSlotSpendingNotice regular={regular} used={used} pactTotal={slots.find(slot => slot.pact)?.total ?? 0} pactUsed={character.pact_slots_used} zh={zh} />
        {!editing && <button type="button" className={button} disabled={busy} onClick={newResource}>{t('charView.addResource')}</button>}
        {editing && <form className="v3-resource-editor" onSubmit={event => { event.preventDefault(); void saveResource() }}>
          <input className={combatInput} aria-label={t('charView.resourceName')} placeholder={t('charView.resourceName')} value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.target.value })} />
          <div className="v3-resource-actions">
            <input className={combatInput} type="number" min="1" step="1" aria-label={t('charView.maxUses')} value={draft.max}
              onChange={event => setDraft({ ...draft, max: event.target.value })} />
            <select className={combatInput} aria-label={l('恢复时机', 'Recovery timing')} value={draft.reset}
              onChange={event => setDraft({ ...draft, reset: event.target.value as 'short' | 'long' })}>
              <option value="short">{t('charView.shortRest')}</option><option value="long">{t('charView.longRest')}</option>
            </select>
          </div>
          <div className="v3-resource-actions">
            <button className={button} disabled={busy || !draft.name.trim() || !positiveInteger(draft.max)}>{draft.id ? l('保存修改', 'Save changes') : t('charView.addResource')}</button>
            <button type="button" className={button} disabled={busy} onClick={() => setEditing(false)}>{l('取消', 'Cancel')}</button>
          </div>
        </form>}
      </div>
    </div>
  </section>
}
