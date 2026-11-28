import { useState } from 'react'
import { AlertTriangle, Backpack, Coins, Minus, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CharacterAction, CharacterRecord } from '@/lib/api'
import { CharacterInventoryControls } from '@/components/CharacterInventoryControls'
import { useToast } from '@v4/context/ToastContext'

interface InventoryTabV4Props {
  character: CharacterRecord
  totalWeight: number
  carryingCapacity: number | null
  zh: boolean
  busy: boolean
  onAction: (action: CharacterAction) => Promise<boolean>
}

export function InventoryTabV4({
  character,
  totalWeight,
  carryingCapacity,
  zh,
  busy,
  onAction,
}: InventoryTabV4Props) {
  const { t } = useTranslation()
  const { pushToast } = useToast()
  const l = (cn: string, en: string) => (zh ? cn : en)
  const [direction, setDirection] = useState<'income' | 'expense'>('income')
  const [delta, setDelta] = useState({ gold: '0', silver: '0', copper: '0' })
  const [correction, setCorrection] = useState<Record<'gold' | 'silver' | 'copper', string> | null>(null)

  const overload = carryingCapacity !== null && totalWeight > carryingCapacity
  const ratio = carryingCapacity && carryingCapacity > 0 ? Math.min(1, totalWeight / carryingCapacity) : 0
  const weightState = overload ? 'critical' : ratio >= 0.75 ? 'bloodied' : 'healthy'

  const balanceCp = character.gold * 100 + character.silver * 10 + character.copper

  const quickCoin = async (coin: 'gold' | 'silver' | 'copper', diff: number) => {
    const stepCp = (coin === 'gold' ? 100 : coin === 'silver' ? 10 : 1) * Math.abs(diff)
    if (diff < 0 && balanceCp < stepCp) {
      pushToast({ title: l('余额不足', 'Insufficient funds'), tone: 'warning' })
      return
    }
    const ok = await onAction({
      type: 'adjustCurrency',
      direction: diff > 0 ? 'income' : 'expense',
      gold: coin === 'gold' ? Math.abs(diff) : 0,
      silver: coin === 'silver' ? Math.abs(diff) : 0,
      copper: coin === 'copper' ? Math.abs(diff) : 0,
    })
    if (ok) {
      const unit = coin === 'gold' ? 'gp' : coin === 'silver' ? 'sp' : 'cp'
      pushToast({
        title: `${diff > 0 ? '+' : ''}${diff} ${unit}`,
        tone: diff > 0 ? 'success' : 'info',
        durationMs: 2200,
      })
    }
  }

  const fields = ['gold', 'silver', 'copper'] as const
  const isNonNegInt = (v: string) => v.trim() !== '' && Number.isSafeInteger(Number(v)) && Number(v) >= 0
  const deltaAmount = Number(delta.gold) * 100 + Number(delta.silver) * 10 + Number(delta.copper)
  const nextBalance = balanceCp + (direction === 'income' ? deltaAmount : -deltaAmount)
  const txValid = fields.every(k => isNonNegInt(delta[k])) && deltaAmount > 0 && nextBalance >= 0
  const totals = correction ?? { gold: String(character.gold), silver: String(character.silver), copper: String(character.copper) }

  return (
    <div id="character-panel-equipment" role="tabpanel" aria-labelledby="character-tab-equipment" className="space-y-4">
      {/* Top Row: Encumbrance Gauge + Metallic Coin Treasury */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
        {/* Encumbrance Card */}
        <section
          className={`v4-panel flex flex-col justify-between gap-3 p-4 ${overload ? 'border-danger-edge bg-danger-surface' : ''}`}
          data-overload={overload || undefined}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              {overload ? <AlertTriangle size={16} className="text-destructive" /> : <Backpack size={16} className="text-brass" />}
              {l('负重与承载', 'Encumbrance')}
            </h2>
            <span className="v4-mono text-sm font-bold" data-testid="inventory-weight-summary">
              {totalWeight} <span className="font-normal text-muted-foreground">/ {carryingCapacity ?? '?'} lb</span>
            </span>
          </div>
          <div className="v4-hp-track !h-2">
            <div className="v4-hp-fill" data-state={weightState} style={{ width: `${Math.round(ratio * 100)}%` }} />
          </div>
          <p className={`text-xs ${overload ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>
            {overload
              ? l('已超出承载能力，移动速度与行动可能受限！', 'Over carrying capacity — movement may be impaired!')
              : l(`已携带 ${character.inventory.length} 件物品，占承载上限 ${Math.round(ratio * 100)}%。`, `${character.inventory.length} items carried (${Math.round(ratio * 100)}% of capacity).`)}
          </p>
        </section>

        {/* Metallic Coin Treasury */}
        <section className="v4-panel space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Coins size={16} className="text-brass" aria-hidden="true" />
              {t('charView.currency')}
            </h2>
            <span className="v4-mono text-xs text-muted-foreground" data-testid="currency-summary">
              {character.gold} gp · {character.silver} sp · {character.copper} cp
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {([
              ['gold', 'gp', l('金币', 'Gold'), character.gold],
              ['silver', 'sp', l('银币', 'Silver'), character.silver],
              ['copper', 'cp', l('铜币', 'Copper'), character.copper],
            ] as const).map(([coin, abbr, label, value]) => (
              <div key={coin} className="v4-coin-card">
                <div className="flex items-center gap-2.5">
                  <span className="v4-coin-medallion" data-coin={abbr}>{abbr.toUpperCase()}</span>
                  <div>
                    <span className="block text-[11px] text-muted-foreground">{label}</span>
                    <strong className="v4-mono text-base font-bold text-foreground">{value}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || balanceCp < (coin === 'gold' ? 100 : coin === 'silver' ? 10 : 1)}
                    onClick={() => void quickCoin(coin, -1)}
                    aria-label={`-1 ${abbr}`}
                    className="v4-btn v4-btn--sm !min-h-7 !min-w-7 !p-0"
                  >
                    <Minus size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void quickCoin(coin, 1)}
                    aria-label={`+1 ${abbr}`}
                    className="v4-btn v4-btn--sm !min-h-7 !min-w-7 !p-0"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-4 border-t border-border pt-2">
            <details className="flex-1 min-w-[14rem]">
              <summary className="v3-disclosure">{l('记录大额收支', 'Record transaction')}</summary>
              <fieldset disabled={busy} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
                <select
                  className="min-h-9 rounded border border-input bg-recess px-2 text-foreground"
                  value={direction}
                  onChange={e => setDirection(e.target.value as 'income' | 'expense')}
                >
                  <option value="income">{l('获得', 'Income')}</option>
                  <option value="expense">{l('花费', 'Expense')}</option>
                </select>
                {fields.map(key => (
                  <label key={key} className="grid gap-1 text-muted-foreground">
                    {t(`charView.${key}`)}
                    <input
                      data-testid={`delta-${key}`}
                      type="number"
                      min="0"
                      value={delta[key]}
                      onChange={e => setDelta({ ...delta, [key]: e.target.value })}
                      className="v4-hp-custom-input !w-16 !min-h-9"
                    />
                  </label>
                ))}
                <button
                  type="button"
                  data-testid="adjust-currency"
                  disabled={!txValid}
                  className="v4-btn v4-btn--primary v4-btn--sm"
                  onClick={() =>
                    void onAction({
                      type: 'adjustCurrency',
                      direction,
                      gold: Number(delta.gold),
                      silver: Number(delta.silver),
                      copper: Number(delta.copper),
                    }).then(ok => {
                      if (ok) {
                        setDelta({ gold: '0', silver: '0', copper: '0' })
                        pushToast({ title: l('货币收支已记录', 'Transaction recorded'), tone: 'success' })
                      }
                    })
                  }
                >
                  {l('记账', 'Apply')}
                </button>
              </fieldset>
            </details>

            <details className="flex-1 min-w-[14rem]" data-testid="currency-correction">
              <summary className="v3-disclosure">{l('直接校正总额', 'Set exact totals')}</summary>
              <fieldset disabled={busy} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
                {fields.map(key => (
                  <label key={key} className="grid gap-1 text-muted-foreground">
                    {t(`charView.${key}`)}
                    <input
                      data-testid={`currency-${key}`}
                      type="number"
                      min="0"
                      value={totals[key]}
                      onChange={e => setCorrection({ ...totals, [key]: e.target.value })}
                      className="v4-hp-custom-input !w-16 !min-h-9"
                    />
                  </label>
                ))}
                <button
                  type="button"
                  data-testid="save-currency"
                  disabled={!fields.every(k => isNonNegInt(totals[k]))}
                  className="v4-btn v4-btn--sm"
                  onClick={() =>
                    void onAction({
                      type: 'setCurrency',
                      gold: Number(totals.gold),
                      silver: Number(totals.silver),
                      copper: Number(totals.copper),
                    }).then(ok => {
                      if (ok) {
                        setCorrection(null)
                        pushToast({ title: l('货币总额已更新', 'Currency totals saved'), tone: 'success' })
                      }
                    })
                  }
                >
                  {t('charView.saveCurrency')}
                </button>
              </fieldset>
            </details>
          </div>
        </section>
      </div>

      {/* Inventory Controls */}
      <section className="v4-panel p-4 sm:p-5">
        <CharacterInventoryControls key={character.id} character={character} busy={busy} onAction={onAction} />
      </section>
    </div>
  )
}
