import { useState, type ComponentProps } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Star, X } from 'lucide-react';
import { combatSpellMethods, combatSlotLabel, combatSlotAvailability, combatResource } from '../../lib/combat-costs';
import { CombatActionRow } from './CombatActionRow';
import { localizeSpellRange } from '../../lib/spell-presentation';

type Props = ComponentProps<typeof CombatActionRow> & { open: boolean; onOpenChange: (open: boolean) => void };

export function CombatActionCard({ open, onOpenChange, ...props }: Props) {
  const { action, character, zh, busy, favorite, onFavorite } = props;
  const [visited, setVisited] = useState(false);
  const l = (cn: string, en: string) => zh ? cn : en;
  const name = zh ? action.name : action.nameEn;
  const spell = action.spell;
  const resource = combatResource(character, action);
  const methods = spell ? combatSpellMethods(character, spell.spell_id, spell.level ?? 0) : [];
  const regular = methods.filter(method => !method.pact && !method.created && !method.wizardCasting && !method.psionicSorcery && !method.shadowDarkness);
  const alternatives = methods.filter(method => !regular.includes(method));
  const costs = [
    ...(regular.length ? [l('普通法术位', 'Spell slots') + ` ${regular.reduce((sum, method) => sum + method.remaining, 0)}/${regular.reduce((sum, method) => sum + method.total, 0)}`] : []),
    ...alternatives.map(method => `${combatSlotLabel(method, zh)}${method.pact || method.created ? l(`（${method.level}环）`, ` (L${method.level})`) : ''} ${combatSlotAvailability(method, zh)}`),
  ];
  const cost = action.unavailable ? l('来源已失效', 'Source unavailable')
    : !spell ? [resource ? l(`剩余 ${resource.remaining}/${resource.max} 次`, `${resource.remaining}/${resource.max} uses left`) : '', action.attackBonus !== undefined ? l(`命中 ${action.attackBonus >= 0 ? '+' : ''}${action.attackBonus}`, `Attack ${action.attackBonus >= 0 ? '+' : ''}${action.attackBonus}`) : '', action.range ? localizeSpellRange(action.range, zh ? 'zh' : 'en') : ''].filter(Boolean).join(' · ') || l('查看规则与操作', 'View rules & controls')
    : !spell.level ? l('戏法，不消耗法术位', 'Cantrip · no spell slot')
    : spell.casting_origin === 'feature' && !spell.spellcasting_source ? l('特性施法，查看来源消耗', 'Feature spell · check source cost')
    : costs.length ? costs.slice(0, 3).join(' · ') + (costs.length > 3 ? l(' · 更多方式', ' · More options') : '')
    : l('暂无可用法术位，查看施法详情', 'No eligible slots · view casting details');
  const timing = ({ action: l('动作', 'Action'), bonus: l('附赠', 'Bonus'), reaction: l('反应', 'Reaction'), other: l('其他', 'Other') })[action.category];

  return <Popover.Root open={open} onOpenChange={next => { if (next) setVisited(true); onOpenChange(next); }}>
    <article data-testid={`${spell ? "combat-spell-card" : "combat-action-card"}-${action.id}`} className={`flex min-w-0 items-start rounded border bg-[#faf8f3] ${open ? 'border-[#a81f2b] ring-1 ring-[#a81f2b]' : 'border-[#c9c2b8] hover:border-[#8b8172]'}`}>
      <Popover.Trigger data-testid={`${spell ? "open-spell" : "open-action"}-${action.id}`} className="min-h-24 min-w-0 flex-1 rounded p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#a81f2b] sm:p-4">
        <span className="flex flex-wrap items-center gap-2"><strong className="text-base [overflow-wrap:anywhere]">{name}</strong><span className="text-xs text-[#615c54]">{timing}</span></span>
        <span className="mt-1 block text-sm leading-5 text-[#615c54] [overflow-wrap:anywhere]">{spell && <span className="font-semibold">{l('施放：', 'Cast: ')}</span>}{cost}</span>
        <span className="mt-1 block text-xs text-[#355a50]">{spell ? l('施法与记录', 'Cast & records') : l('操作与记录', 'Actions & records')} ↗</span>
      </Popover.Trigger>
      <button type="button" disabled={busy} aria-pressed={favorite} aria-label={l(`${favorite ? '取消收藏' : '收藏'} ${name}`, `${favorite ? 'Unfavorite' : 'Favorite'} ${name}`)} onClick={onFavorite} className="m-1 flex size-11 shrink-0 items-center justify-center rounded text-[#8b691f] hover:bg-[#efe6d1] focus-visible:ring-2 focus-visible:ring-[#a81f2b] disabled:opacity-40"><Star className={`size-4 ${favorite ? 'fill-current' : ''}`} /></button>
    </article>
    {visited && <Popover.Portal keepMounted>
      <Popover.Positioner side="bottom" align="start" sideOffset={8} collisionPadding={12} collisionAvoidance={{ side: 'shift', align: 'shift' }} className="z-[60]">
        <Popover.Popup data-testid={spell ? "combat-spell-popover" : "combat-action-popover"} className="max-h-[min(70dvh,36rem)] w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-[#b9b3a9] bg-[#fffdfa] text-[#242320] shadow-xl outline-none">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#ded9d0] bg-[#fffdfa] px-4 py-2">
            <Popover.Title className="min-w-0 font-bold [overflow-wrap:anywhere]">{name} · {spell ? l('施法与记录', 'Cast & records') : l('操作与记录', 'Actions & records')}</Popover.Title>
            <Popover.Close aria-label={spell ? l('关闭法术气泡', 'Close spell popup') : l('关闭行动气泡', 'Close action popup')} className="flex size-11 shrink-0 items-center justify-center rounded hover:bg-[#f4f0e8] focus-visible:ring-2 focus-visible:ring-[#a81f2b]"><X className="size-4" /></Popover.Close>
          </div>
          <CombatActionRow {...props}
            onDetails={(kind, setup) => { onOpenChange(false); props.onDetails(kind, setup); }}
            onConfigure={(enabled, options) => { onOpenChange(false); props.onConfigure(enabled, options); }} />
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>}
  </Popover.Root>;
}
