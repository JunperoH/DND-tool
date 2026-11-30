import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import type { nathairControls } from '../../../shared/spell-nathair-mischief';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = {
  character: CharacterRecord; zh: boolean; busy: boolean; castId: string;
  flow: NonNullable<ReturnType<typeof nathairControls>>;
  onAction: (action: CharacterAction) => Promise<boolean>;
};

export function NathairMischiefArea({ character, zh, busy, castId, flow, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const lang = zh ? 0 : 1, { pulse, effect } = flow;
  const resolution = useCombatResolution(character, busy, onAction);
  const [center, setCenter] = useState(''), [distance, setDistance] = useState('5');
  const [move, setMove] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [name, setName] = useState(''), [inCube, setInCube] = useState(false);
  const feet = Number(distance);
  const moving = !!pulse && move;
  const needsCenter = !pulse || moving;
  const ready = confirmed && (!needsCenter || !!center.trim()) && (!moving || Number.isInteger(feet) && feet >= 1 && feet <= 10);
  return <fieldset className="space-y-2 rounded border border-border p-3" disabled={busy} data-testid="nathair-area">
    <legend className="font-semibold">{l('恶作剧区域 · 20 尺方体', 'Mischief area · 20-ft cube')}</legend>
    {pulse && effect && <div aria-live="polite" className="space-y-1">
      <p>{l('区域中心', 'Cube center')} · {pulse.center}{pulse.movement > 0 && l(` · 移动 ${pulse.movement} 尺`, ` · Moved ${pulse.movement} ft`)}</p>
      <p>{(!flow.active || flow.newTurn) && `${l('已记录的效果', 'Recorded effect')} · `}d4 = {pulse.face} · {effect.label[lang]}</p>
      <p>{effect.result[lang]}</p>
    </div>}
    {flow.pending && <p>{l('请先处理本次区域豁免。', 'Settle the current area saves first.')}</p>}
    {flow.canRoll && <>
      {pulse && <label className="flex items-center gap-2"><input type="checkbox" checked={move} onChange={e => { setMove(e.target.checked); setConfirmed(false); }} />{l('掷骰前移动区域', 'Move the cube before rolling')}</label>}
      {needsCenter && <label className="block">{l(pulse ? '新的区域中心' : '区域中心', pulse ? 'New cube center' : 'Cube center')}
        <input className={combatInput} value={center} maxLength={120} onChange={e => { setCenter(e.target.value); setConfirmed(false); }} />
      </label>}
      {moving && <label className="block">{l('移动距离（尺）', 'Distance moved (ft)')}
        <input className={combatInput} type="number" min={1} max={10} value={distance} onChange={e => { setDistance(e.target.value); setConfirmed(false); }} />
      </label>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        {pulse ? l('确认我的回合开始，且区域位置已确定', 'Confirm your turn started and the cube position is set') : l('确认方体在本次施法射程内且可见', 'Confirm the cube is visible and within casting range')}
      </label>
      <button type="button" className={combatPrimary} disabled={!ready} onClick={() => {
        if (!ready) return;
        const event = !pulse ? { kind: 'place' as const, center: center.trim(), visibleInRange: true as const }
          : moving ? { kind: 'move' as const, center: center.trim(), feet, turnStarted: true as const }
            : { kind: 'stay' as const, turnStarted: true as const };
        void resolution.run({ ability: 'spell-nathair-pulse', castId, number: (pulse?.number ?? 0) + 1, event });
      }}>{pulse ? l('回合开始 · 掷 d4', 'Start of turn · Roll d4') : l('放置区域 · 掷 d4', 'Place cube · Roll d4')}</button>
    </>}
    {flow.canRegister && pulse && <div className="space-y-2 border-t border-border pt-2">
      <label className="block">{l('区域内的生物', 'Creature in the cube')}
        <input className={combatInput} value={name} maxLength={100} onChange={e => { setName(e.target.value); setInCube(false); }} />
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={inCube} onChange={e => setInCube(e.target.checked)} />
        {l('确认该生物在本次 d4 掷出时位于区域内', 'Confirm this creature was inside when this d4 was rolled')}
      </label>
      <button type="button" className={combatButton} disabled={!name.trim() || !inCube} onClick={() => {
        void resolution.run({ ability: 'spell-nathair-target', castId, number: pulse.number, name: name.trim(), inCube: true, confirmed: true })
          .then(saved => { if (saved) { setName(''); setInCube(false); } });
      }}>{l('登记区域目标', 'Register area target')}</button>
      {flow.targets.filter(target => target.removable).map(target => <button type="button" className={combatButton} key={target.name} onClick={() => {
        void resolution.run({ ability: 'spell-nathair-target', castId, number: pulse.number, name: target.name, inCube: false, confirmed: true });
      }}>{l(`移除 ${target.name}`, `Remove ${target.name}`)}</button>)}
    </div>}
    {resolution.error && <p role="alert">{l('区域记录未保存，请核对当前回合。', 'The area record was not saved. Check the current turn.')}</p>}
  </fieldset>;
}
