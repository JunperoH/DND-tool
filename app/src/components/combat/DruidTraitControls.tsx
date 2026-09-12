import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { cannotAct } from '../../../shared/conditions';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary, combatFocusSpacing } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function DruidInkAction({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape!;
  const action = shape.form.actions.find(a => a.nameEn === 'Ink Cloud')!;
  const [underwater, setUnderwater] = useState(false), [location, setLocation] = useState(''), [source, setSource] = useState<'normal' | 'surge'>('normal');
  const resolution = useCombatResolution(character, busy, onAction), spent = !!shape.spentActions[action.id];
  return <div className={`${combatFocusSpacing} space-y-2 py-3`} data-testid="druid-ink-action"><strong>{l('墨云 · 动作', 'Ink Cloud · action')}</strong>
    <p>{l(`水下形成半径 ${shape.form.id === 'octopus' ? 5 : 20} 尺的重度遮蔽区域，持续 1 分钟；本回合可再用附赠动作疾走。`, `Underwater, create a heavily obscured area with a ${shape.form.id === 'octopus' ? 5 : 20}-ft. radius for 1 minute; Dash as a bonus action this turn.`)}</p>
    <input className={combatInput} aria-label={l('墨云位置', 'Ink Cloud location')} value={location} maxLength={100} onChange={e => setLocation(e.target.value)} placeholder={l('记录释放时的位置', 'Location where the ink is released')} />
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={underwater} onChange={e => setUnderwater(e.target.checked)} />{l('当前在水下', 'Currently underwater')}</label>
    <select className={combatInput} aria-label={l('墨云动作来源', 'Ink Cloud action source')} value={source} onChange={e => setSource(e.target.value as typeof source)}><option value="normal">{l('本回合动作', 'Normal action')}</option>{combat.classState.attacks.surgeAvailable && <option value="surge">{l('动作如潮', 'Action Surge')}</option>}</select>
    <button className={combatPrimary} disabled={busy || spent || !underwater || !location.trim() || !combat.classState.ownTurn || cannotAct(character, combat) || (source === 'normal' ? combat.classState.attacks.normalUsed : !combat.classState.attacks.surgeAvailable)} onClick={() => void resolution.run({ ability: 'wild-shape-ink', shapeId: shape.id, underwater: true, location, source })}>{l('释放墨云', 'Release Ink Cloud')}</button>
    <p>{spent ? l('已用；短休或长休恢复', 'Spent; recharges after a short or long rest') : l('可用；短休或长休恢复', 'Ready; recharges after a short or long rest')}</p>
    {resolution.error && <p role="alert">{l('未保存；检查动作、充能和水下条件。', 'Not saved; check the action, recharge and underwater requirement.')}</p>}
  </div>;
}

export function DruidEnvironment({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, shape = readCombatState(character.combat_state_json).classState.druid.shape!;
  const [cause, setCause] = useState<'moved' | 'splashed'>('moved'), [units, setUnits] = useState('1'), [confirmed, setConfirmed] = useState(false);
  const [resistant, setResistant] = useState(false), [vulnerable, setVulnerable] = useState(false), [immune, setImmune] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  if (shape.form.id === 'water-elemental') return <div className="space-y-2 border-t pt-3" data-testid="druid-freeze"><strong>{l('受冷冻结', 'Freeze')}</strong><p>{shape.freeze ? l('部分冻结：各移动速度降低 20 尺，至自身下回合结束。', 'Partially frozen: each speed is reduced by 20 ft. until the end of your next turn.') : l('受到实际寒冷伤害时自动降低速度；在受伤结算中选择寒冷类型。', 'Cold damage automatically reduces speed. Select cold in damage received.')}</p></div>;
  if (shape.form.id !== 'fire-elemental') return null;
  return <div className={`${combatFocusSpacing} space-y-2 border-t pt-3`} data-testid="druid-water"><strong>{l('遇水受伤 · 寒冷', 'Water Susceptibility · cold')}</strong>
    <p>{l('水中每移动 5 尺，或每被泼 1 加仑水，受到 1 点寒冷伤害；直接结算形态生命及溢出伤害。', 'Every 5 ft. moved in water or gallon splashed causes 1 cold damage, applied to form HP with overflow.')}</p>
    <select className={combatInput} aria-label={l('遇水原因', 'Water exposure cause')} value={cause} onChange={e => { setCause(e.target.value as typeof cause); setConfirmed(false); }}><option value="moved">{l('水中移动（每份 5 尺）', 'Moving in water (5 ft. per unit)')}</option><option value="splashed">{l('被泼水（加仑）', 'Water splashed (gallons)')}</option></select>
    <input className={combatInput} aria-label={l('遇水份数', 'Water exposure units')} type="number" min="1" max="10000" value={units} onChange={e => setUnits(e.target.value)} />
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{l('上述遇水实际发生，尚未扣除生命', 'This exposure occurred and its HP loss has not been applied')}</label>
    <div className="flex flex-wrap gap-3">{[[l('寒冷抗性', 'Cold resistance'), resistant, setResistant], [l('寒冷易伤', 'Cold vulnerability'), vulnerable, setVulnerable], [l('寒冷免疫', 'Cold immunity'), immune, setImmune]].map(([label, checked, set]) => <label key={String(label)} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={checked as boolean} onChange={e => (set as (value: boolean) => void)(e.target.checked)} />{String(label)}</label>)}</div>
    <button className={combatPrimary} disabled={busy || !confirmed || !Number.isInteger(Number(units)) || Number(units) < 1 || Number(units) > 10000} onClick={() => { void resolution.run({ ability: 'wild-shape-water', shapeId: shape.id, cause, units: Number(units), confirmed: true, resistant, vulnerable, immune }); setConfirmed(false); }}>{l('结算遇水伤害', 'Apply water exposure damage')}</button>
    {resolution.error && <p role="alert">{l('未保存；检查形态和遇水份数。', 'Not saved; check the form and exposure units.')}</p>}
  </div>;
}
