import { ChevronDown, ChevronRight, History, Plus } from 'lucide-react'
import { useState } from 'react'
import type { CombatState } from '../../../shared/combat'
import { combatTimelineEntries } from '../../lib/combat-timeline'
import { CombatDialog } from './CombatDialog'

const filters = [
  ['all', '全部记录', 'All activity'], ['roll', '掷骰', 'Rolls'], ['save', '豁免', 'Saves'],
  ['cast', '施法', 'Casts'], ['event', '结算', 'Results'], ['note', '备注', 'Notes'],
] as const
type Filter = typeof filters[number][0]

export function CombatTimeline({ state, zh, busy, onSave, onSpell }: {
  state: CombatState; zh: boolean; busy: boolean; onSave: (state: CombatState) => Promise<boolean>
  onSpell: (castId: string, trigger: HTMLButtonElement) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [logging, setLogging] = useState(false)
  const [note, setNote] = useState('')
  const [saveError, setSaveError] = useState(false)
  const l = (cn: string, en: string) => zh ? cn : en
  const entries = combatTimelineEntries(state)
  const visible = expanded
    ? entries.filter(entry => filter === 'all' || (filter === 'save' ? entry.savingThrow : entry.kind === filter))
    : entries.filter(entry => entry.kind === 'roll' || entry.kind === 'cast').slice(0, 3)

  return <section id="combat-history" className="v3-dock-card v3-timeline" data-testid="combat-history">
    <header>
      <h2><History size={16} aria-hidden="true" />{l('近期掷骰与施法', 'Recent rolls & casts')}</h2>
      <button type="button" className="v3-sidebar-link v3-card-toggle" data-testid="toggle-combat-history"
        aria-expanded={expanded} aria-controls="combat-history-details" onClick={() => setExpanded(!expanded)}>
        {expanded ? l('收起记录', 'Hide activity') : l('查看记录', 'View activity')}<ChevronDown size={15} aria-hidden="true" />
      </button>
    </header>
    <div id="combat-history-details" hidden={!expanded} className="space-y-2">
      <div className="v3-chips v3-timeline-filters" role="group" aria-label={l('筛选记录', 'Filter activity')}>
        {filters.map(([value, cn, en]) => <button type="button" key={value} aria-pressed={value === filter} onClick={() => setFilter(value)}>{l(cn, en)}</button>)}
      </div>
      <button type="button" className="v3-small-button v3-timeline-add" onClick={() => { setSaveError(false); setLogging(true) }}>
        <Plus size={16} aria-hidden="true" />{l('写备注', 'Add a note')}
      </button>
    </div>
    {!visible.length && <p className="v3-empty">{expanded ? l('暂无这类记录。', 'No activity in this filter.') : l('掷骰或施法后显示结果。', 'Results appear after a roll or cast.')}</p>}
    <ol className="v3-timeline-list" data-testid="class-action-log" aria-label={l('战斗记录，最新在前', 'Combat activity, latest first')}>
      {visible.map(entry => <li key={`${entry.kind}:${entry.id}`} data-kind={entry.kind} data-save={entry.savingThrow || undefined}>
        <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString(zh ? 'zh-CN' : 'en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</time>
        {entry.kind === 'roll' && <div className="v3-timeline-result">
          <strong>{l(entry.name, entry.nameEn)}</strong>
          <span> · {l(entry.detail, entry.detailEn)} <b>{entry.total}</b></span>
          {expanded && entry.extended && <span> · {l(entry.extended, entry.extendedEn || entry.extended)}</span>}
        </div>}
        {entry.kind === 'cast' && (
          <button type="button" className="v3-timeline-cast" aria-controls="spell-cast-workspace" aria-label={l(`施法记录 · ${entry.name}`, `Cast record · ${entry.nameEn}`)}
            onClick={event => onSpell(entry.id, event.currentTarget)}>
            <span className="v3-timeline-result"><strong>{l(entry.name, entry.nameEn)}</strong>
              <span> · {l(entry.detail, entry.detailEn)}</span>
            </span>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        )}
        {entry.kind === 'event' && <div><strong>{l(entry.name, entry.nameEn)}</strong><p>{l(entry.detail, entry.detailEn)}</p></div>}
        {entry.kind === 'note' && <p className="whitespace-pre-wrap">{entry.text}</p>}
      </li>)}
    </ol>
    {logging && <CombatDialog title={l('战斗备注', 'Combat note')} closeLabel={l('关闭备注', 'Close note')} onClose={() => setLogging(false)}>
      <form className="space-y-3" onSubmit={async event => {
        event.preventDefault()
        if (busy || !note.trim()) return
        setSaveError(false)
        if (await onSave({ ...state, notes: [{ id: crypto.randomUUID(), at: new Date().toISOString(), text: note.trim() }, ...(state.notes ?? [])].slice(0, 20) })) {
          setNote(''); setLogging(false); setFilter('all')
        } else setSaveError(true)
      }}>
        <label className="block">{l('战斗备注', 'Combat note')}<textarea className="v3-note" maxLength={300} value={note} onChange={event => setNote(event.target.value)} /></label>
        {saveError && <p role="alert">{l('备注未保存，草稿已保留。', 'Could not save the note. Your draft is still here.')}</p>}
        <button className="v3-small-button" disabled={busy || !note.trim()}>{l('保存备注', 'Save note')}</button>
      </form>
    </CombatDialog>}
  </section>
}
