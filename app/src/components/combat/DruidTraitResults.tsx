import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState, type CombatState } from '../../../shared/combat';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { sorceryBonusUsed } from '../../../shared/sorcerer-combat';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary, combatFocusSpacing } from './styles';
type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type Ink = CombatState['classState']['druid']['inkClouds'][number];
type Drain = CombatState['classState']['druid']['drains'][number];
function InkResult({ character, zh, busy, onAction, ink }: Props & { ink: Ink }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const [seconds, setSeconds] = useState('6'), [current, setCurrent] = useState(false);
  const dashReady = combat.classState.ownTurn && !cannotAct(character, combat) && ink.shapeId === combat.classState.druid.shape?.id && ink.dashTurn === combat.classState.turn && !ink.dashUsed && !sorceryBonusUsed(combat);
  return <div className={`${combatFocusSpacing} space-y-3 border-t border-[#c9c2b8] pt-3`} data-testid="druid-ink-result"><strong>{ink.location} · {l('墨云', 'Ink Cloud')}</strong>
    <p>{ink.active ? l(`半径 ${ink.radius} 尺，重度遮蔽；剩余 ${ink.remainingSeconds} 秒`, `${ink.radius}-ft. radius, heavily obscured; ${ink.remainingSeconds} seconds left`) : ink.reason === 'current' ? l('强水流已驱散', 'Dispersed by a significant current') : l('一分钟时限已到', 'One-minute duration expired')}</p>
    <p>{l('位置固定在释放处；受影响生物的视线和隐匿由桌面位置与感官判定。', 'The cloud stays where released. Resolve sight and hiding from creature positions and senses.')}</p>
    <button className={combatButton} disabled={busy || !dashReady} onClick={() => void resolution.run({ ability: 'wild-shape-ink-dash', id: ink.id })}>{ink.dashUsed ? l('附赠疾走已用', 'Bonus Dash used') : l('墨云后附赠疾走', 'Bonus Dash after ink')}</button>
    {ink.active && <><div className="flex flex-wrap gap-2"><input className={`${combatInput} min-w-0 flex-1`} aria-label={l('墨云经过秒数', 'Seconds elapsed for ink')} type="number" min="1" max="86400" value={seconds} onChange={e => setSeconds(e.target.value)} /><button className={combatButton} disabled={busy || !Number.isInteger(Number(seconds)) || Number(seconds) < 1 || Number(seconds) > 86400} onClick={() => void resolution.run({ ability: 'wild-shape-ink-time', seconds: Number(seconds) })}>{l('推进时间', 'Advance time')}</button></div>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={current} onChange={e => setCurrent(e.target.checked)} />{l('强水流实际驱散了此墨云', 'A significant current actually dispersed this cloud')}</label>
      <button className={combatButton} disabled={busy || !current} onClick={() => void resolution.run({ ability: 'wild-shape-ink-dispersed', id: ink.id, currentConfirmed: true })}>{l('记录水流驱散', 'Record dispersal')}</button></>}
    <button className={combatButton} data-testid="apply-trait-result" disabled={busy || ink.applied} onClick={() => void resolution.run({ ability: 'wild-shape-trait-apply', kind: 'ink', id: ink.id })}>{ink.applied ? l('区域记录已落实', 'Area record confirmed') : l('确认区域记录已落实', 'Confirm area record')}</button>
    {!ink.active && <button className={combatButton} disabled={busy || !ink.applied} onClick={() => void resolution.run({ ability: 'close-wild-shape-trait', kind: 'ink', id: ink.id })}>{l('关闭墨云记录', 'Close Ink Cloud')}</button>}
    {resolution.error && <p role="alert">{l('未保存；检查当前时机与记录状态。', 'Not saved; check timing and record state.')}</p>}
  </div>;
}
function DrainResult({ character, zh, busy, onAction, drain }: Props & { drain: Drain }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const [roll, setRoll] = useState(''), [method, setMethod] = useState<'self' | 'creature-action' | 'target-dead'>('self'), [confirmed, setConfirmed] = useState(false);
  const conditions = activeConditions(character, combat);
  const selfReady = combat.classState.ownTurn && !cannotAct(character, combat) && drain.shapeId === combat.classState.druid.shape?.id && !conditions.has('grappled') && !conditions.has('restrained');
  const reasons: Record<string, [string, string]> = { self: ['已花 5 尺移动脱离', 'Detached using 5 ft. of movement'], 'creature-action': ['生物用动作移除', 'Removed by a creature’s action'], 'target-dead': ['目标已死亡', 'Target died'], 'form-ended': ['形态结束，附着结束', 'Form ended; attachment ended'] };
  return <div className={`${combatFocusSpacing} space-y-3 border-t border-[#c9c2b8] pt-3`} data-testid="druid-drain-result"><strong>{drain.target} · {l('吸血', 'Blood Drain')}</strong>
    <p>{drain.attached ? l('已附着；不能攻击', 'Attached; cannot attack') : (reasons[drain.reason]?.[zh ? 0 : 1] ?? drain.reason)}</p>
    <p>{l(`累计后续失血 ${drain.drained} HP；达到 10 或目标死亡时，应花 5 尺移动脱离。`, `Ongoing blood loss: ${drain.drained} HP. Spend 5 ft. of movement to detach after draining 10 HP or when the target dies.`)}</p>
    <p>{l('后续 1d4+3 直接流失生命，不是穿刺伤害，不套用伤害抗性、临时生命或暴击；在目标卡落实。', 'Ongoing 1d4+3 is direct HP loss, without damage resistance, temporary HP or critical dice. Apply it on the target’s sheet.')}</p>
    {drain.result && <div className="rounded border border-[#d6d0c7] p-3" data-testid="drain-hp-loss">1d4+3 [{drain.result.die}] = <strong>{drain.result.total} HP</strong><p>{drain.result.applied ? l('此生命流失已落实', 'This HP loss is already applied') : l('此生命流失待落实', 'This HP loss is pending')}</p></div>}
    {drain.pendingTurns.length > 0 && <><p>{l(`待结算 ${drain.pendingTurns.length} 次回合开始失血`, `${drain.pendingTurns.length} turn-start blood loss result(s) pending`)}</p><input className={combatInput} aria-label={l('吸血实体 d4', 'Physical Blood Drain d4')} value={roll} onChange={e => setRoll(e.target.value)} placeholder={l('1d4；留空自动', '1d4; blank to roll')} /><button className={combatPrimary} disabled={busy || !drain.applied || (!!roll && (!Number.isInteger(Number(roll)) || Number(roll) < 1 || Number(roll) > 4))} onClick={() => void resolution.run({ ability: 'wild-shape-drain-tick', id: drain.id, triggerTurn: drain.pendingTurns[0], roll: roll ? Number(roll) : undefined })}>{l('结算回合开始失血', 'Resolve turn-start blood loss')}</button></>}
    <button className={combatButton} data-testid="apply-trait-result" disabled={busy || drain.applied} onClick={() => void resolution.run({ ability: 'wild-shape-trait-apply', kind: 'drain', id: drain.id })}>{drain.applied ? l('目标记录已落实', 'Target record confirmed') : l('确认目标记录已落实', 'Confirm target record')}</button>
    {drain.attached && <><select className={combatInput} aria-label={l('吸血脱离方式', 'Blood Drain detachment')} value={method} onChange={e => { setMethod(e.target.value as typeof method); setConfirmed(false); }}><option value="self">{l('自身花 5 尺移动', 'Spend 5 ft. of movement')}</option><option value="creature-action">{l('生物使用动作移除', 'A creature uses its action')}</option><option value="target-dead">{l('目标死亡', 'Target died')}</option></select>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{l('脱离条件实际发生，已落实对应移动或动作', 'The detachment occurred and its movement or action is accounted for')}</label>
      <button className={combatButton} disabled={busy || !confirmed || (method === 'self' && !selfReady)} onClick={() => void resolution.run({ ability: 'wild-shape-drain-detach', id: drain.id, method, confirmed: true })}>{l('记录脱离', 'Record detachment')}</button></>}
    {!drain.attached && <button className={combatButton} disabled={busy || !drain.applied || drain.pendingTurns.length > 0} onClick={() => void resolution.run({ ability: 'close-wild-shape-trait', kind: 'drain', id: drain.id })}>{l('关闭吸血记录', 'Close Blood Drain')}</button>}
    {resolution.error && <p role="alert">{l('未保存；先确认上次结果，并检查触发回合和脱离条件。', 'Not saved; confirm the previous result and check the trigger or detachment.')}</p>}
  </div>;
}
export function DruidTraitResults(props: Props) {
  const druid = readCombatState(props.character.combat_state_json).classState.druid;
  if (!druid.inkClouds.length && !druid.drains.length) return null;
  return <section className="space-y-3 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4"><h3 className="font-semibold">{props.zh ? '形态区域与吸血' : 'Form areas & Blood Drain'}</h3>{druid.inkClouds.map(ink => <InkResult {...props} key={ink.id} ink={ink} />)}{druid.drains.map(drain => <DrainResult {...props} key={drain.id} drain={drain} />)}</section>;
}
