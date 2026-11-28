import { ChevronRight, Sparkles, Star, Swords, Zap } from 'lucide-react';
import type { ComponentProps } from 'react';
import { CombatActionRow } from './CombatActionRow';
import { combatActionSummary } from '../../lib/combat-action-summary';
import { SpellCardSlot } from './SpellCardCasting';
import { canUseCombatAction } from '@/lib/combat-presets';

const ACTION_GLYPHS = { spell: Sparkles, weapon: Swords, ability: Zap };

type Props = ComponentProps<typeof CombatActionRow> & {
  open: boolean; castingOpen: boolean; onInspect: () => void; onUse: () => void;
  slot: string; onSlot: (slot: string) => void;
};

export function CombatActionCard({ open, castingOpen, onInspect, onUse, slot, onSlot, ...row }: Props) {
  const { action, character, zh, busy, favorite, onFavorite } = row;
  const l = (cn: string, en: string) => zh ? cn : en;
  const name = zh ? action.name : action.nameEn;
  const summary = combatActionSummary(action, character, zh);
  const usable = canUseCombatAction(action, character);
  const kind = action.spell ? 'spell' : action.weapon ? 'weapon' : 'ability';
  const Glyph = ACTION_GLYPHS[kind];
  return <article data-combat-ability={action.classAbility} data-action-kind={kind} data-cantrip={action.spell?.level === 0 || undefined} id={`combat-card-${action.id}`} data-testid={`${action.spell ? 'combat-spell-card' : 'combat-action-card'}-${action.id}`} className="v3-action-card" data-selected={open || undefined}>
    <button type="button" onClick={onInspect} data-testid={`inspect-action-${action.id}`} aria-pressed={open} aria-label={l(`查看 ${name} 规则`, `Read ${name} rules`)} className="v3-action-name">
      <span className="v3-action-title flex flex-wrap items-center gap-x-2"><span className="v3-action-glyph" aria-hidden="true"><Glyph size={13} strokeWidth={1.65} /></span><strong className="text-sm [overflow-wrap:anywhere]">{name}</strong><span className="text-xs text-muted-foreground">{summary.timing}</span>{summary.concentration && <span className="rounded bg-success-surface px-1 text-xs text-success">{l('专注', 'Concentration')}</span>}{summary.availability && <span className="text-xs font-semibold text-destructive">{summary.availability}</span>}</span>
      <span className="v3-action-data mt-1 block text-sm tabular-nums [overflow-wrap:anywhere]">{[summary.range, summary.roll, summary.damage].filter(Boolean).join(' · ') || l('查看说明与触发条件', 'Read rules & triggers')}</span>
      {summary.cost && <span className="v3-action-cost mt-1 block text-xs text-muted-foreground [overflow-wrap:anywhere]">{summary.cost}</span>}
    </button>
    {action.spell && <SpellCardSlot {...{ action, character, zh, busy }} choice={slot} onChoice={onSlot} />}
    {usable && <button type="button" data-testid={`${action.spell ? 'open-spell' : 'open-action'}-${action.id}`}
      className={`v3-card-use${action.spell ? ' v3-primary' : ''}`} disabled={!!action.spell && busy}
      aria-expanded={action.spell ? castingOpen : undefined} aria-controls={action.spell ? 'combat-inspector' : undefined} onClick={onUse}>
      {action.spell ? <><Zap size={16} aria-hidden="true" />{l('施放', 'Cast')}</>
        : <>{action.weapon ? l('攻击', 'Attack') : l('使用', 'Use')}<ChevronRight size={16} aria-hidden="true" /></>}
    </button>}
    <button type="button" disabled={busy} aria-pressed={favorite} aria-label={l(`${favorite ? '取消收藏' : '收藏'} ${name}`, `${favorite ? 'Unfavorite' : 'Favorite'} ${name}`)} onClick={onFavorite} className="v3-card-star v3-card-favorite"><Star className={`size-4 ${favorite ? 'fill-current' : ''}`} /></button>
  </article>;
}
