import { useState } from 'react';
import { symbolEffects, symbolInscriptionSchema } from '../../../shared/spell-symbol';
import type { SpellSaveSession } from '../../../shared/spell-save-state';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

export function useSymbolInscription(spellId: string | undefined, zh: boolean, disabled: boolean) {
  const [effect, setEffect] = useState('');
  const [medium, setMedium] = useState('surface');
  const [location, setLocation] = useState('');
  const [trigger, setTrigger] = useState('');
  if (spellId !== 'symbol') return { blocked: false };
  const l = (cn: string, en: string) => zh ? cn : en;
  const choice = symbolInscriptionSchema.safeParse({effect, medium, location, trigger});
  return { blocked: !choice.success, choice: choice.data, control: <fieldset className="space-y-2" disabled={disabled} data-testid="symbol-inscription">
    <legend className="font-semibold">{l('刻画徽记', 'Inscribe a symbol')}</legend>
    <label className="block">{l('徽记效果', 'Symbol effect')}
      <select className={combatInput} value={effect} onChange={event => setEffect(event.target.value)}>
        <option value="">{l('选择徽记效果', 'Choose an effect')}</option>
        {Object.entries(symbolEffects).map(([id, row]) => <option key={id} value={id}>{row.label[zh ? 0 : 1]}</option>)}
      </select>
    </label>
    <label className="block">{l('刻画介质', 'Inscription medium')}
      <select className={combatInput} value={medium} onChange={event => setMedium(event.target.value)}>
        <option value="surface">{l('表面', 'Surface')}</option><option value="object">{l('可闭合物件', 'Closable object')}</option>
      </select>
    </label>
    <label className="block">{l('刻画位置', 'Inscription location')}
      <input className={combatInput} maxLength={120} value={location} onChange={event => setLocation(event.target.value)} />
    </label>
    <label className="block">{l('触发条件与例外', 'Trigger and exceptions')}
      <textarea className={combatInput} maxLength={240} value={trigger} onChange={event => setTrigger(event.target.value)} />
    </label>
    <p>{medium === 'object' ? l('物件移动超过 10 尺会破坏未触发的徽记。', 'Moving the object more than 10 feet breaks the dormant symbol.')
      : l('刻画范围不超过 10 尺直径。', 'The inscription covers up to 10 feet in diameter.')}</p>
  </fieldset> };
}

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
