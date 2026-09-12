import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { TargetMark } from '../../../shared/target-mark-state';
import { CHECK_ABILITIES, type AbilityCheck } from '../../../shared/ability-check-state';
import { checkLabels } from '../../../shared/ability-checks';
import { hexTargetCheckMode } from '../../../shared/mark-checks';
import { AbilityCheckResults } from './AbilityChecks';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

export function TargetMarkChecks({ character, mark, active, zh, busy, onAction }: {
  character: CharacterRecord; mark: TargetMark; active: boolean; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const [attribute, setAttribute] = useState<AbilityCheck['attribute']>(mark.hexAbility ?? 'wis');
  const [modifier, setModifier] = useState(''), [dc, setDc] = useState(''), [possible, setPossible] = useState(false);
  const [otherMode, setOtherMode] = useState<AbilityCheck['mode'] | 'both'>('normal');
  const [physical, setPhysical] = useState(false), [raw, setRaw] = useState('');
  const resolution = useCombatResolution(character, busy, onAction);
  const mode = hexTargetCheckMode(attribute, mark.hexAbility ?? 'wis', otherMode), count = mode === 'normal' ? 1 : 2;
  const dice = raw.trim().split(/[，,\s]+/).map(Number);
  const valid = modifier.trim() !== '' && Number.isInteger(Number(modifier)) && Math.abs(Number(modifier)) <= 1000
    && (!dc.trim() || (Number.isInteger(Number(dc)) && Number(dc) >= 1 && Number(dc) <= 1000))
    && (!physical || (dice.length === count && dice.every(value => Number.isInteger(value) && value >= 1 && value <= 20)));
  return <div className="min-w-0 space-y-2 border-t border-[#c8d5d0] pt-2" data-testid="target-mark-checks">
    {mark.cast.spellId === 'hunters-mark' ? <>
      <a className={combatButton} href="#ability-checks">{l('寻找目标：进行察觉／求生检定', 'Find target: make a Perception/Survival check')}</a>
      <p>{l('在检定表中确认“本次正在寻找标记目标”，自动应用优势。', 'In the check form, confirm that you are finding the marked target to apply advantage.')}</p>
    </> : <fieldset disabled={busy || !active} className="min-w-0 space-y-2">
      <legend className="font-semibold">{l('被诅咒目标的检定', 'Hexed target’s check')} · {mark.target}</legend>
      <label className="block">{l('目标本次使用属性', 'Target ability for this check')}<select aria-label={l('目标本次使用属性', 'Target ability for this check')} className={combatInput} value={attribute} onChange={e => setAttribute(e.target.value as AbilityCheck['attribute'])}>{CHECK_ABILITIES.map(value => <option key={value} value={value}>{checkLabels[value][zh ? 0 : 1]}</option>)}</select></label>
      <label className="block">{l('目标的检定总加值', 'Target’s total check modifier')}<input className={combatInput} inputMode="numeric" value={modifier} onChange={e => setModifier(e.target.value)} /></label>
      <p>{l('从目标数据或主持人裁定填写加值，不使用你的属性、熟练或最低骰值特性。', 'Use the target’s modifier or the DM’s ruling, including proficiency. Your attributes and minimum-die features do not apply.')}</p>
      <label className="block">{l('其他优势／劣势', 'Other advantage or disadvantage')}<select aria-label={l('其他优势／劣势', 'Other advantage or disadvantage')} className={combatInput} value={otherMode} onChange={e => setOtherMode(e.target.value as typeof otherMode)}><option value="normal">{l('没有其他来源', 'No other source')}</option><option value="advantage">{l('另有优势', 'Other advantage')}</option><option value="disadvantage">{l('另有劣势', 'Other disadvantage')}</option><option value="both">{l('其他优势和劣势同时存在', 'Both other advantage and disadvantage')}</option></select></label>
      <label className="block">{l('目标检定 DC（可留空）', 'Target check DC (optional)')}<input className={combatInput} inputMode="numeric" value={dc} onChange={e => setDc(e.target.value)} /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={possible} onChange={e => setPossible(e.target.checked)} />{l('确认目标能进行本次属性检定，且不是攻击或豁免', 'Confirm the target can make this ability check; it is not an attack or save')}</label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={physical} onChange={e => setPhysical(e.target.checked)} />{l('录入目标实体骰', 'Enter target physical dice')}</label>
      {physical && <label className="block">{l('目标原始 d20', 'Target raw d20')}<input className={combatInput} value={raw} onChange={e => setRaw(e.target.value)} /></label>}
      <p data-testid="hex-check-preview">{count}d20{mode === 'advantage' ? 'kh1' : mode === 'disadvantage' ? 'kl1' : ''} {Number(modifier) >= 0 ? '+' : ''}{modifier || '—'}</p>
      <button className={combatPrimary} data-testid="roll-hex-check" disabled={!valid || !possible} onClick={e => { if (e.detail < 2) void resolution.run({ ability: 'roll-hex-target-check', castId: mark.cast.id, target: mark.target, attribute,
        targetModifier: Number(modifier), targetCanCheck: true, otherMode, ...(dc.trim() ? { dc: Number(dc) } : {}), ...(physical ? { rolls: dice } : {}) }); }}>{l('记录目标检定', 'Record target check')}</button>
    </fieldset>}
    <AbilityCheckResults character={character} zh={zh} busy={busy} onAction={onAction} markCastId={mark.cast.id} />
    {resolution.error && <p role="alert">{l('目标检定未保存，请核对标记身份、目标及原始骰点。', 'Target check not saved; verify the active mark, target and raw dice.')}</p>}
  </div>;
}
