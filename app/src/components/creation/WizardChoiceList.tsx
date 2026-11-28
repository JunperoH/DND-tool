import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

interface ChoiceAction {
  selected: boolean
  disabled?: boolean
  testId: string
  toggle: () => void
}

interface WizardChoiceItem {
  id: string
  name: string
  subtitle?: string
  meta?: string
  action?: ChoiceAction
  details: () => ReactNode
}

export function WizardChoiceList({ label, groups, selectedOnly = false }: {
  label: string
  groups: { id: string; heading?: string; items: WizardChoiceItem[] }[]
  selectedOnly?: boolean
}) {
  const { i18n } = useTranslation()
  const zh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh')
  const [previewId, setPreviewId] = useState<string>()
  const detailId = useId()
  const detailPanel = useRef<HTMLElement>(null)
  const visibleGroups = selectedOnly
    ? groups.map(group => ({ ...group, items: group.items.filter(item => item.action?.selected) })).filter(group => group.items.length)
    : groups
  const items = visibleGroups.flatMap(group => group.items)
  const active = items.find(item => item.id === previewId) ?? items.find(item => item.action?.selected) ?? items[0]
  useLayoutEffect(() => {
    if (detailPanel.current) detailPanel.current.scrollTop = 0
  }, [active?.id])
  if (!active) return null

  const activeAction = active.action
  const actionText = (action: ChoiceAction) => {
    if (action.disabled) return action.selected ? (zh ? '已获得' : 'Granted') : (zh ? '不可选择' : 'Unavailable')
    return action.selected ? (zh ? '取消选择' : 'Remove') : (zh ? '选择' : 'Choose')
  }

  return <div className="wizard-choice-layout" data-testid="wizard-choice-layout">
    <div className="wizard-choice-list" role="group" aria-label={label}>
      {visibleGroups.map(group => <div key={group.id} className="wizard-choice-group">
        {group.heading && <h4 className="wizard-choice-section">{group.heading}</h4>}
        <ul className="wizard-choice-rows">
          {group.items.map(item => {
            const action = item.action
            return <li key={item.id} className="wizard-choice-row" data-active={item.id === active.id || undefined}>
              <button type="button" className="wizard-choice-preview" aria-current={item.id === active.id || undefined}
                aria-controls={detailId} onClick={() => setPreviewId(item.id)}>
                <span className="wizard-choice-identity">
                  <span className="wizard-choice-name">{item.name}</span>
                  {item.subtitle && <small className="wizard-choice-subtitle">{item.subtitle}</small>}
                </span>
                {item.meta && <span className="wizard-choice-meta">{item.meta}</span>}
                {!action && <ChevronRight className="size-3.5 shrink-0 text-brass" aria-hidden="true" />}
              </button>
              {action && <button type="button" className="wizard-choice-pick" data-testid={action.testId}
                aria-pressed={action.selected} aria-label={`${actionText(action)} · ${item.name}`}
                title={actionText(action)} disabled={action.disabled}
                onClick={() => { setPreviewId(item.id); action.toggle() }}>
                {action.selected ? <Check size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
              </button>}
            </li>
          })}
        </ul>
      </div>)}
    </div>
    <section ref={detailPanel} id={detailId} className="wizard-choice-detail" aria-labelledby={`${detailId}-title`} data-testid="wizard-choice-detail">
      <header className="wizard-choice-detail-header">
        <div className="min-w-0 space-y-1">
          <h4 id={`${detailId}-title`}>{active.name}</h4>
          {active.meta && <div className="wizard-choice-detail-meta">{active.meta}</div>}
        </div>
        {activeAction && <Button type="button" className="min-h-10 shrink-0" size="sm" variant={activeAction.selected ? 'outline' : 'default'}
          disabled={activeAction.disabled} onClick={activeAction.toggle}>
          {actionText(activeAction)}
        </Button>}
      </header>
      <div className="space-y-3" key={active.id}>{active.details()}</div>
    </section>
  </div>
}
