import { useTranslation } from 'react-i18next'

export function WizardSelectionFilter({ selectedOnly, onChange }: {
  selectedOnly: boolean
  onChange: (selectedOnly: boolean) => void
}) {
  const { i18n } = useTranslation()
  const zh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh')

  return <div className="wizard-selection-filter" role="group" aria-label={zh ? '按选择状态筛选' : 'Filter by selection'}>
    <button type="button" aria-pressed={!selectedOnly} onClick={() => onChange(false)}>
      {zh ? '全部' : 'All'}
    </button>
    <button type="button" aria-pressed={selectedOnly} onClick={() => onChange(true)}>
      {zh ? '已选' : 'Selected'}
    </button>
  </div>
}
