import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { BookOpen, Pin, X } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import { canUseCombatAction, type CombatAction } from '../../lib/combat-presets';
import { combatActionSummary } from '../../lib/combat-action-summary';
import { CombatRulesContent } from './CombatRulesPopover';
import { combatButton, combatPrimary } from './styles';

type Props = {
  action?: CombatAction; character: CharacterRecord; zh: boolean; mode: 'rules' | 'use';
  pins: CombatAction[]; controls: ReactNode; utilities: ReactNode; utilityTitle?: string; suspended: boolean;
  onInspect: (id: string) => void; onUse: (id: string) => void; onPin: (id: string) => void; onClose: () => void;
};

export function CombatInspector({ action, character, zh, mode, pins, controls, utilities, utilityTitle, suspended, onInspect, onUse, onPin, onClose }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef<Record<string, number>>({});
  const active = !!action || !!utilityTitle;
  const viewKey = utilityTitle || `${action?.id ?? 'empty'}:${mode}`;
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = scrollPositions.current[viewKey] ?? 0;
  }, [viewKey]);
  return <section id="combat-inspector" tabIndex={-1} data-testid="combat-inspector" aria-label={l('规则与行动工作区', 'Rules and action workspace')}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
    hidden={!active || suspended} className="v3-workspace">
    <div className="shrink-0 border-b border-border px-3 py-2">
      <div className="flex items-center justify-between gap-2"><h2 className="flex min-w-0 items-center gap-2 font-bold [overflow-wrap:anywhere]"><BookOpen className="size-4 shrink-0 text-success" />{utilityTitle || (action ? (zh ? action.name : action.nameEn) : l('规则查阅', 'Rules reference'))}</h2>
        <button type="button" onClick={onClose} aria-label={l('关闭查阅栏', 'Close reference')} className="flex size-11 shrink-0 items-center justify-center rounded hover:bg-recess focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"><X className="size-4" /></button>
      </div>
      {action && !utilityTitle && <div className="flex flex-wrap gap-2">
        <button className={mode === 'rules' ? combatPrimary : combatButton} aria-pressed={mode === 'rules'} onClick={() => onInspect(action.id)}>
          {action.spell ? l('法术说明', 'Spell description') : l('规则', 'Rules')}
        </button>
        {canUseCombatAction(action, character) && <button className={mode === 'use' ? combatPrimary : combatButton} data-testid="inspector-use" aria-pressed={mode === 'use'} onClick={() => onUse(action.id)}>
          {action.spell ? l('施放', 'Cast') : l('使用与记录', 'Use & records')}
        </button>}
        <button className={combatButton} data-testid="pin-combat-rule" aria-pressed={pins.some(pin => pin.id === action.id)} onClick={() => onPin(action.id)}><Pin className="size-4" />{l('固定', 'Pin')}</button>
      </div>}
      {action && utilityTitle && <button className="v3-small-button" data-testid="inspector-use" onClick={() => mode === 'use' ? onUse(action.id) : onInspect(action.id)}>
        {l('返回', 'Back to')} · {zh ? action.name : action.nameEn}
      </button>}
    </div>
    <div ref={bodyRef} onScroll={event => { scrollPositions.current[viewKey] = event.currentTarget.scrollTop; }} data-testid="combat-inspector-body" className="min-h-0 overflow-y-auto overscroll-contain p-3">
      {mode === 'rules' && action && !utilityTitle && <CombatRulesContent action={action} character={character} zh={zh} />}
      {controls}
      {utilities}
      {!!pins.length && !utilityTitle && <div data-testid="combat-rule-pins" className="mt-4 space-y-3 border-t border-border pt-3"><h3 className="text-sm font-semibold">{l('固定对照', 'Pinned comparison')}</h3>{pins.map(pin => {
        const summary = combatActionSummary(pin, character, zh);
        return <div key={pin.id} className="rounded border border-border bg-recess p-2 text-sm"><div className="flex items-center justify-between gap-2"><button className="min-h-11 text-left font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onInspect(pin.id)}>{zh ? pin.name : pin.nameEn}</button><button aria-label={l(`取消固定 ${pin.name}`, `Unpin ${pin.nameEn}`)} className="flex size-11 shrink-0 items-center justify-center rounded hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onPin(pin.id)}><X className="size-4" /></button></div><p className="tabular-nums [overflow-wrap:anywhere]">{[summary.timing, summary.range, summary.roll, summary.damage, summary.duration, summary.concentration ? l('专注', 'Concentration') : ''].filter(Boolean).join(' · ')}</p><p className="mt-1 text-xs text-muted-foreground">{summary.cost}</p></div>;
      })}</div>}
    </div>
  </section>;
}
