import { useState } from 'react';
import { symbolEffects } from '../../../shared/spell-symbol';
import type { SpellSaveSession } from '../../../shared/spell-save-state';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { combatButton, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

export function SpellSymbolArea({session, character, busy, zh, onAction}: {
  session: SpellSaveSession; character: CharacterRecord; busy: boolean; zh: boolean;
  onAction: (command: CharacterAction) => Promise<boolean>;
}) {
  const {cast, symbolArea: area} = session;
  const resolution = useCombatResolution(character, busy, onAction);
  const [confirmed, setConfirmed] = useState(false);
  if (!cast.symbol || !area) return null;
  const l = (cn: string, en: string) => zh ? cn : en;
  const effect = symbolEffects[cast.symbol.effect];
  const time = area.phase === 'active' ? `${Math.floor(area.seconds / 60)}:${String(area.seconds % 60).padStart(2, '0')}` : '';
  const end = (reason: 'elapsed' | 'dispelled' | 'moved') => void resolution.run({ability: 'spell-symbol-end', castId: cast.id, reason, confirmed: true});
  return <section className="space-y-2 rounded border border-border p-2" data-testid="symbol-area">
    <h4 className="font-semibold">{effect.label[zh ? 0 : 1]}</h4>
    <p>{cast.symbol.medium === 'object' ? l('可闭合物件', 'Closable object') : l('表面', 'Surface')} · {cast.symbol.location}</p>
    <p>{l('触发条件', 'Trigger')} · {cast.symbol.trigger}</p>
    <p>{area.phase === 'inscribed' ? l('等待触发', 'Awaiting trigger') : area.phase === 'active' ? l(`持续中 · ${time} · 60 尺半径`, `Active · ${time} · 60-foot radius`) : l('徽记已结束', 'Symbol ended')}</p>
    {area.phase === 'inscribed' && <div className="space-y-1">
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{l('确认刻画时设定的条件已实际发生', 'Confirm the inscribed trigger has occurred')}</label>
      <button className={combatPrimary} disabled={busy || !confirmed} onClick={() => void resolution.run({ability: 'spell-symbol-activate', castId: cast.id, triggerOccurred: true})}>{l('触发徽记', 'Activate symbol')}</button>
    </div>}
    {area.phase !== 'ended' && <div className="flex flex-wrap gap-2">
      {area.phase === 'active' && <button className={combatButton} disabled={busy} onClick={() => end('elapsed')}>{l('10 分钟已过', '10 minutes have passed')}</button>}
      {area.phase === 'inscribed' && cast.symbol.medium === 'object' && <button className={combatButton} disabled={busy} onClick={() => end('moved')}>{l('物件已移动超过 10 尺', 'Object moved over 10 feet')}</button>}
      <button className={combatButton} disabled={busy} onClick={() => end('dispelled')}>{l('徽记已被解除', 'Symbol was dispelled')}</button>
    </div>}
    {resolution.error && <p role="alert">{l('未更新徽记状态，请刷新后重试。', 'Symbol status was not updated. Refresh and retry.')}</p>}
  </section>;
}
