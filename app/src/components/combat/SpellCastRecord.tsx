import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { SpellRollResults } from './SpellRollResults';
import { SpellSaveResults } from './SpellSaveResults';
import { combatSpellCasts, spellCastCost } from '../../lib/combat-costs';
import { SpellCastReceipt } from './MetamagicControls';
import { MagicFollowupAttack } from './AttackActions';
import { SpellTempHpResults } from './SpellTempHp';
import { ClipboardList, X } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function SpellCastWorkspace({ castId, title, closeLabel, children, onClose }: {
  castId?: string; title: string; closeLabel: string; children: ReactNode; onClose: () => void;
}) {
  const workspace = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!castId) return;
    if (body.current) body.current.scrollTop = 0;
    workspace.current?.focus({ preventScroll: true });
  }, [castId]);

  return <section id="spell-cast-workspace" ref={workspace} className="v3-workspace"
    data-testid="spell-cast-dialog" tabIndex={-1} aria-labelledby="spell-cast-title" hidden={!castId}>
    <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
      <h2 id="spell-cast-title" className="flex min-w-0 items-center gap-2 font-bold [overflow-wrap:anywhere]">
        <ClipboardList className="size-4 shrink-0 text-success" aria-hidden="true" />{title}
      </h2>
      <button type="button" onClick={onClose} aria-label={closeLabel}
        className="flex size-11 shrink-0 items-center justify-center rounded hover:bg-recess focus-visible:ring-2 focus-visible:ring-ring">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
    <div ref={body} className="min-h-0 overflow-y-auto overscroll-contain p-3">{children}</div>
  </section>;
}

export function SpellCastRecord({ character, castId, zh, busy, onAction, compact }: {
  character: CharacterRecord; castId: string; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>; compact?: boolean;
}) {
  const combat = readCombatState(character.combat_state_json);
  const cast = combatSpellCasts(combat).find(entry => entry.id === castId);
  if (!cast) return <p role="status">{zh ? '这条施法记录已不可用。' : 'This cast record is no longer available.'}</p>;
  const cost = spellCastCost(cast, zh);
  const castLabel = zh ? '已施放' : 'Cast';
  const hasSaveDamage = combat.classState.spellRolls.some(session => session.cast.id === castId && session.profile.kind !== 'attack')
    && combat.classState.spellSaves.some(session => session.cast.id === castId && session.profile.hasDamage);
  const rolls = <SpellRollResults {...{ character, castId, zh, busy, onAction, compact }} spellId={cast.spellId} inCastWorkspace />;
  return <div className="v3-cast-record" data-testid="exact-cast-record" data-cast-id={cast.id}>
    <header className={compact ? 'v3-cast-receipt' : undefined}>
      <p role={compact ? 'status' : undefined} data-testid={compact ? 'spell-cast-receipt' : undefined}>
        {compact && cost ? `${castLabel} · ${cost}` : cost || castLabel}
      </p>
    </header>
    <SpellTempHpResults {...{ character, castId, zh, busy, onAction }} />
    {cast.spellId === 'mass-polymorph' && <p>{zh ? '群体变形术的临时生命等于每个目标所选新形态的生命值，在确认变形结果后随形态结算。' : 'Each Mass Polymorph target gains temporary hit points equal to its new form’s hit points. Resolve them with the confirmed transformation.'}</p>}
    {!hasSaveDamage && rolls}
    <SpellSaveResults {...{ character, castId, zh, busy, onAction, compact }} damageRolls={hasSaveDamage ? rolls : undefined} inCastWorkspace />
    <MagicFollowupAttack {...{ character, castId, zh, busy, onAction }} />
    <SpellCastReceipt character={character} spellId={cast.spellId} castId={cast.id} zh={zh} />
  </div>;
}
