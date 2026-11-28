import { ChevronRight, Sparkles, Star, Swords, Zap } from 'lucide-react'
import type { CharacterRecord } from '@shared/character-document'
import { canUseCombatAction, type CombatAction } from '@/lib/combat-presets'
import { combatActionSummary } from '@/lib/combat-action-summary'
import { SpellCardSlot } from '@/components/combat/SpellCardCasting'

const ACTION_GLYPHS = { spell: Sparkles, weapon: Swords, ability: Zap }

interface ActionCardV4Props {
  action: CombatAction
  character: CharacterRecord
  zh: boolean
  busy: boolean
  favorite: boolean
  open: boolean
  slot: string
  onSlot: (slot: string) => void
  onInspect: () => void
  onUse: () => void
  onFavorite: () => void
}

export function ActionCardV4({
  action,
  character,
  zh,
  busy,
  favorite,
  open,
  slot,
  onSlot,
  onInspect,
  onUse,
  onFavorite,
}: ActionCardV4Props) {
  const l = (cn: string, en: string) => (zh ? cn : en)
  const name = zh ? action.name : action.nameEn
  const summary = combatActionSummary(action, character, zh)
  const usable = canUseCombatAction(action, character)
  const kind = action.spell ? 'spell' : action.weapon ? 'weapon' : 'ability'
  const Glyph = ACTION_GLYPHS[kind]

  return (
    <article
      id={`combat-card-${action.id}`}
      data-action-kind={kind}
      data-economy={action.category}
      data-selected={open || undefined}
      data-testid={`${action.spell ? 'combat-spell-card' : 'combat-action-card'}-${action.id}`}
      className="v4-action-card"
    >
      <button
        type="button"
        onClick={onInspect}
        data-testid={`inspect-action-${action.id}`}
        aria-pressed={open}
        aria-label={l(`查看 ${name} 规则`, `Read ${name} rules`)}
        className="v4-action-main-btn"
      >
        {/* Row 1: Title & Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-grid size-5 shrink-0 place-items-center rounded border ${
              kind === 'spell'
                ? 'border-arcane-edge bg-arcane-surface text-arcane'
                : kind === 'weapon'
                  ? 'border-frame bg-accent text-brass'
                  : 'border-warning-edge bg-warning-surface text-warning'
            }`}
            aria-hidden="true"
          >
            <Glyph size={12} strokeWidth={2} />
          </span>
          <strong className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{name}</strong>
          {summary.timing && <span className="v4-pill">{summary.timing}</span>}
          {summary.concentration && <span className="v4-pill v4-pill--emerald">{l('专注', 'Conc')}</span>}
          {summary.availability && <span className="v4-pill v4-pill--danger">{summary.availability}</span>}
        </div>

        {/* Row 2: Key Combat Numbers as Scannable Pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {summary.roll && (
            <span className="v4-mono rounded border border-frame bg-accent px-1.5 py-0.5 font-bold text-accent-foreground">
              {summary.roll}
            </span>
          )}
          {summary.damage && (
            <span className="v4-mono rounded border border-danger-edge bg-danger-surface px-1.5 py-0.5 font-semibold text-destructive">
              {summary.damage}
            </span>
          )}
          {summary.range && (
            <span className="text-muted-foreground">{summary.range}</span>
          )}
          {!summary.roll && !summary.damage && !summary.range && (
            <span className="text-muted-foreground">{l('点击查看规则与触发条件', 'Click to read rules & triggers')}</span>
          )}
          {summary.cost && !action.spell && (
            <span className="text-muted-foreground">· {summary.cost}</span>
          )}
        </div>
      </button>

      {/* Right Controls: Slot Picker + Cast/Attack CTA + Star */}
      <div className="v4-action-controls">
        {action.spell && <SpellCardSlot action={action} character={character} zh={zh} busy={busy} choice={slot} onChoice={onSlot} />}
        {usable && (
          <button
            type="button"
            data-testid={`${action.spell ? 'open-spell' : 'open-action'}-${action.id}`}
            disabled={!!action.spell && busy}
            onClick={onUse}
            className={`v4-btn v4-btn--sm ${action.spell ? 'v4-btn--primary' : ''}`}
          >
            {action.spell ? (
              <>
                <Zap size={13} aria-hidden="true" />
                {l('施放', 'Cast')}
              </>
            ) : (
              <>
                {action.weapon ? l('攻击', 'Attack') : l('使用', 'Use')}
                <ChevronRight size={13} aria-hidden="true" />
              </>
            )}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          aria-pressed={favorite}
          aria-label={l(`${favorite ? '取消收藏' : '收藏'} ${name}`, `${favorite ? 'Unfavorite' : 'Favorite'} ${name}`)}
          onClick={onFavorite}
          className={`v4-btn v4-btn--ghost v4-btn--icon !min-h-8 !min-w-8 ${favorite ? 'text-brass' : ''}`}
        >
          <Star size={15} className={favorite ? 'fill-current' : ''} aria-hidden="true" />
        </button>
      </div>
    </article>
  )
}
