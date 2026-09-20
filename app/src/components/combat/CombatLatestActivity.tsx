import type { CombatState } from '../../../shared/combat';
import { rollKindLabel } from '../../../shared/combat';

export function CombatLatestActivity({ state, zh }: { state: CombatState; zh: boolean }) {
  const roll = state.history[0];
  const event = state.classState.events[0];
  const l = (cn: string, en: string) => zh ? cn : en;
  const time = (at: string) => new Date(at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const latestIsEvent = event && (!roll || Date.parse(event.at) >= Date.parse(roll.at));
  const preview = latestIsEvent ? `${zh ? event.name : event.nameEn} · ${zh ? event.summary : event.summaryEn}`
    : roll ? `${zh ? roll.name : roll.nameEn || roll.name} · ${rollKindLabel(roll, zh)} ${roll.total}`
    : l('行动完成后显示掷骰结果与结算记录。', 'Rolls and resolutions appear here after an action.');
  return <details data-testid="combat-latest" aria-label={l('最近操作摘要', 'Latest activity')} className="rounded-lg border border-[#c9c2b8] border-l-4 border-l-[#355a50] bg-[#fffdfa] px-4 lg:col-span-2">
    <summary className="min-h-11 cursor-pointer py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a81f2b]"><strong>{l('最近操作', 'Latest activity')}</strong><span className="ml-2 text-xs text-[#615c54]">{l('展开详情', 'Expand details')}</span><span aria-live="polite" className="mt-1 block [overflow-wrap:anywhere]">{preview}</span></summary>
    <div className="grid gap-3 border-t border-[#ded9d0] py-3 text-sm sm:grid-cols-2">
      {roll && <p className="min-w-0 [overflow-wrap:anywhere]"><span className="text-xs text-[#615c54]">{l('最近掷骰', 'Last roll')} · {time(roll.at)}</span><span className="mt-1 block"><strong>{zh ? roll.name : roll.nameEn || roll.name}</strong> · {rollKindLabel(roll, zh)} <strong className="ml-1 text-xl tabular-nums">{roll.total}</strong></span></p>}
      {event && <p className="min-w-0 [overflow-wrap:anywhere]"><span className="text-xs text-[#615c54]">{l('最近结算', 'Last resolution')} · {time(event.at)}</span><span className="mt-1 block"><strong>{zh ? event.name : event.nameEn}</strong> · {zh ? event.summary : event.summaryEn}</span></p>}
      {!roll && !event && <p className="text-[#615c54] sm:col-span-2">{l('行动完成后，这里显示最近的掷骰结果与结算记录。', 'Your latest roll and resolution will appear here after an action.')}</p>}
      <a href="#combat-history" onClick={() => { const history = document.getElementById('combat-history'); if (history instanceof HTMLDetailsElement) history.open = true; }} className="inline-flex min-h-11 items-center rounded text-sm text-[#355a50] underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-[#a81f2b]">{l('查看完整记录', 'View full history')}</a>
    </div>
  </details>;
}
