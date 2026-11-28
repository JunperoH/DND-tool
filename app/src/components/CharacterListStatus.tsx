import { HeartPulse, ShieldAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CharacterSummary } from '@/lib/character-list'

export function CharacterListStatus({ status }: { status: CharacterSummary['status'] }) {
  const { t } = useTranslation()
  if (!status) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-secondary-foreground">
      <span className={`inline-flex items-center gap-1.5 tabular-nums ${status.maxHp && status.hp / status.maxHp <= .25 ? 'text-warning' : ''}`}>
        <HeartPulse size={15} className="text-brass" aria-hidden="true" />
        <span className="sr-only">{t('character.hp')} </span>
        {status.hp} / {status.maxHp ?? '—'}
        {status.tempHp > 0 && <span className="text-muted-foreground">+{status.tempHp} {t('charactersPage.tempHp')}</span>}
      </span>
      {status.life !== 'alive' && <span className="text-destructive">{t(`charView.life.${status.life}`)}</span>}
      {status.concentrationDc !== null && <span className="inline-flex items-center gap-1 text-warning">
        <ShieldAlert size={15} aria-hidden="true" />
        {t('charactersPage.pendingConcentration', { dc: status.concentrationDc })}
      </span>}
    </div>
  )
}
