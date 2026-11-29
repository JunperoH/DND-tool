import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { spellWeaponControls } from '../../../shared/spell-weapon-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = {
  castId: string; weapon: NonNullable<ReturnType<typeof spellWeaponControls>>; character: CharacterRecord;
  zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
};
type TargetKind = 'creature' | 'object' | 'structure';
const newTarget = () => ({name:'', kind:'creature' as TargetKind, confirmed:false});

export function SpellWeaponControls({castId, weapon, character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [location, setLocation] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [feet, setFeet] = useState('0'), [seconds, setSeconds] = useState('6');
  const [count, setCount] = useState(1), [targets, setTargets] = useState(() => [newTarget(), newTarget()]);
  const selected = targets.slice(0, count);
  const moving = !weapon.canInitial && Number(feet) > 0;
  const distance = Number(feet), elapsed = Number(seconds);
  const place = {location:location.trim(), eligible:true as const};
  const finalTargets = selected.map(row => ({name:weapon.boundTarget ?? row.name.trim(), kind:row.kind, withinFiveFeet:true as const}));
  const valid = selected.every(row => (weapon.boundTarget || row.name.trim()) && row.confirmed);
  const reason = {elapsed:l('持续时间结束','Duration expired'), recast:l('已重新施放','Recast'), concentration:l('专注结束','Concentration ended'), ended:l('法术效果已解除','Effect ended')};
  const placeLabel = weapon.unoccupied ? l('位置在射程内、可见且未被占据', 'Position is visible, unoccupied and within range') : l('位置在法术射程内','Position is within the spell’s range');
  const moveLabel = weapon.unoccupied ? l('目的地可见且未被占据','Destination is visible and unoccupied') :
    weapon.visible ? l('能够看见移动目的地','Destination is visible') : l('确认移动目的地','Confirm the destination');
  function update(index: number, change: Partial<ReturnType<typeof newTarget>>) {
    setTargets(rows => rows.map((row, i) => i === index ? {...row,...change} : row));
  }
  function reset() {
    setFeet('0'); setLocation(''); setConfirmed(false); setTargets([newTarget(), newTarget()]); setCount(1);
  }

  return <fieldset data-testid="spell-weapon" disabled={busy} className="min-w-0 space-y-2 rounded border border-success-edge p-3">
    <legend className="font-semibold">{l('浮空武器 · 攻击与移动','Floating weapon · attacks and movement')}</legend>
    {weapon.position && <p>{l('当前位置','Current position')} · {weapon.position.location}</p>}
    <p role="status">{weapon.seconds ? l(`剩余 ${weapon.seconds} 秒`,`${weapon.seconds} seconds remaining`) : weapon.reason && reason[weapon.reason]}{weapon.critical === 18 && ' · ' + l('18–20 重击 · 12d12 力场','18–20 critical · 12d12 force')}</p>
    {weapon.canPlace && <>
      <label className="block">{l('出现位置','Appearance position')}<input className={combatInput} maxLength={120} value={location} onChange={event => {setLocation(event.target.value);setConfirmed(false);}} /></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{placeLabel}</label>
      <button className={combatPrimary} disabled={!place.location || !confirmed} onClick={async () => {
        if (await resolution.run({ability:'spell-weapon-place',castId,position:place})) reset();
      }}>{l('确认出现位置','Confirm appearance position')}</button>
    </>}
    {(weapon.canInitial || weapon.canRepeat) && <fieldset className="min-w-0 space-y-2 rounded border p-3">
      <legend>{weapon.canInitial ? l('施法时攻击','Attacks on casting') : l('附赠动作 · 移动与攻击','Bonus action · move and attack')}</legend>
      {weapon.canRepeat && <>
        <label className="block">{l(`移动距离（0–${weapon.move} 尺）`,`Move distance (0–${weapon.move} feet)`)}
          <input className={combatInput} type="number" min={0} max={weapon.move} value={feet} onChange={event => {setFeet(event.target.value);setConfirmed(false);}} />
        </label>
        {moving && <>
          <label className="block">{l('移动目的地','Destination')}<input className={combatInput} maxLength={120} value={location} onChange={event => {setLocation(event.target.value);setConfirmed(false);}} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{moveLabel}</label>
        </>}
      </>}
      <label className="block">{l('本次攻击次数','Number of attacks')}
        <select className={combatInput} value={count} onChange={event => setCount(Number(event.target.value))}>
          {[0,1,2].slice(0,weapon.attacks + 1).map(value => <option key={value} value={value}>{value || l('本次不攻击','No attacks')}</option>)}
        </select>
      </label>
      {selected.map((row, index) => <div key={index} className="space-y-2 border-t pt-2">
        {weapon.boundTarget ? <p>{l(`第 ${index + 1} 击目标`,`Attack ${index + 1} target`)} · {weapon.boundTarget}</p> :
          <label className="block">{l(`第 ${index + 1} 击目标`,`Attack ${index + 1} target`)}<input className={combatInput} maxLength={100} value={row.name} onChange={event => update(index,{name:event.target.value,confirmed:false})} /></label>}
        {!weapon.creaturesOnly && !weapon.boundTarget && <label className="block">{l(`第 ${index + 1} 击目标类型`,`Attack ${index + 1} target type`)}
          <select className={combatInput} value={row.kind} onChange={event => update(index,{kind:event.target.value as TargetKind,confirmed:false})}>
            <option value="creature">{l('生物','Creature')}</option><option value="object">{weapon.critical === 18 ? l('未被携带的物件','Loose object') : l('物件','Object')}</option><option value="structure">{l('建筑','Structure')}</option>
          </select>
        </label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={row.confirmed} onChange={event => update(index,{confirmed:event.target.checked})} />{l(`第 ${index + 1} 击目标在武器 5 尺内`,`Attack ${index + 1} target is within 5 feet of the weapon`)}</label>
      </div>)}
      <button className={combatPrimary} disabled={!valid || (weapon.canRepeat && (!feet.trim() || !Number.isInteger(distance) || distance < 0 || distance > weapon.move || (moving ? !place.location || !confirmed : !count)))}
        onClick={async () => {
          const fields = {castId,targets:finalTargets};
          if (await resolution.run(weapon.canInitial ? {ability:'spell-weapon-initial',...fields} : {
            ability:'spell-weapon-bonus',...fields,move:moving ? {...place,feet:distance} : undefined,
          })) reset();
        }}>{weapon.canInitial ? count ? l('确认首次攻击','Confirm initial attacks') : l('跳过首次攻击','Skip initial attacks') : l('使用附赠动作','Use bonus action')}</button>
    </fieldset>}
    {!!weapon.seconds && weapon.position && !weapon.canInitial && !weapon.canRepeat && !weapon.pending && <p>{l('在自己的回合且有可用附赠动作时继续。','Continue on your turn with a bonus action available.')}</p>}
    {!!weapon.seconds && <details><summary className="v3-disclosure">{l('持续时间与消失','Duration and ending')}</summary>
      <label className="block">{l('推进游戏时间（秒）','Advance game time (seconds)')}<input className={combatInput} type="number" min={1} max={120} value={seconds} onChange={event => setSeconds(event.target.value)} /></label>
      <button className={combatButton} disabled={!Number.isInteger(elapsed) || elapsed < 1 || elapsed > 120} onClick={() => void resolution.run({ability:'spell-weapon-time',castId,seconds:elapsed})}>{l('推进时间','Advance time')}</button>
      <button className={combatButton} onClick={() => void resolution.run({ability:'spell-weapon-end',castId,confirmed:true})}>{l('登记武器消失','Record that the weapon disappeared')}</button>
    </details>}
    {resolution.error && <p role="alert">{l('操作未保存，请核对当前回合和目标。','Check the current turn and targets. The action was not saved.')}</p>}
  </fieldset>;
}
