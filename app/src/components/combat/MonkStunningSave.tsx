import { useState } from 'react';
import type { CombatState } from '../../../shared/combat';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

type Stun = CombatState['classState']['monk']['stuns'][number];
export function MonkStunningSave({stun, character, onAction, zh, busy}: {
  stun: Stun; character: CharacterRecord; onAction: (action: CharacterAction) => Promise<boolean>; zh: boolean; busy: boolean;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [bonus, setBonus] = useState('0');
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal');
  const modifier = Number(bonus);
  const valid = !!bonus.trim() && Number.isInteger(modifier) && Math.abs(modifier) <= 100;
  return <fieldset disabled={busy} className="space-y-2 border-t border-success-edge pt-2" data-testid="monk-stunning-save">
    <legend className="font-semibold">{l('震慑拳', 'Stunning Strike')}</legend>
    <p><strong>{stun.target}</strong> · {l(`体质 DC ${stun.dc}`, `CON DC ${stun.dc}`)}</p>
    {stun.roll && <p className="tabular-nums">d20 · {stun.roll.dice.join(' / ')} · {stun.roll.total}</p>}
    <p>{l('豁免失败时，目标震慑至你的下一回合结束。', 'On a failed save, the target is stunned until the end of your next turn.')}</p>
    {stun.save === 'pending' && <>
      <label className="block space-y-1">{l('目标投掷方式', 'Target roll mode')}
        <select className={combatInput} value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
          <option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option>
        </select>
      </label>
      <label className="block space-y-1">{l('目标体质豁免加值', 'Target Constitution save modifier')}
        <input type="number" className={combatInput} min={-100} max={100} value={bonus} onChange={event => setBonus(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={combatPrimary} disabled={!valid} onClick={() => void resolution.run({ability: 'monk-stun-save', effectId: stun.id, save: 'roll', mode, bonus: modifier})}>{l('掷目标体质豁免', 'Roll target Constitution save')}</button>
        {(['passed', 'failed'] as const).map(save => <button key={save} className={combatButton} onClick={() => void resolution.run({ability: 'monk-stun-save', effectId: stun.id, save})}>{save === 'passed' ? l('目标豁免成功', 'Target saved') : l('目标豁免失败', 'Target failed save')}</button>)}
      </div>
    </>}
    {resolution.error && <p role="alert">{l('更新未完成，请刷新后重试。', 'Update failed. Refresh and retry.')}</p>}
  </fieldset>;
}
