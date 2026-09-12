import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { ClassCombatSelection } from '../../../shared/class-combat';
import { readCombatState } from '../../../shared/combat';
import { specialNames, specialStatuses } from '../../../shared/druid-specials';
import { whelmCapacity } from '../../../shared/druid-special-effects';
import type { DruidSpecial } from '../../../shared/druid-special-state';
import { naturalDamage } from '../../../shared/natural-dice';
import { TargetCheck, type CheckInput } from './DruidTargetResults';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary, combatFocusSpacing } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type Mitigation = { resistant: boolean; vulnerable: boolean; immune: boolean };
const emptyMitigation: Mitigation = { resistant: false, vulnerable: false, immune: false };
const diceFrom = (text: string) => text.trim() ? text.trim().split(/[\s,，]+/).map(Number) : undefined;
function DamageFlags({ zh, flags, set }: { zh: boolean; flags: Mitigation; set: (value: Mitigation) => void }) {
  return <div className="flex flex-wrap gap-x-4">{(['resistant', 'vulnerable', 'immune'] as const).map(key => <label key={key} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={flags[key]} onChange={e => set({ ...flags, [key]: e.target.checked })} />{({ resistant: ['此伤害抗性', 'Resistance to this damage'], vulnerable: ['此伤害易伤', 'Vulnerability to this damage'], immune: ['此伤害免疫', 'Immunity to this damage'] })[key][zh ? 0 : 1]}</label>)}</div>;
}
function DamageResult({ result, zh }: { result: NonNullable<DruidSpecial['result']>; zh: boolean }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  return <div className="rounded border border-[#d6d0c7] p-2" data-testid="special-damage-result"><p>{result.formula} [{result.dice.join(', ')}] = {result.raw} → <strong>{result.total}</strong> {({ acid: ['强酸', 'acid'], fire: ['火焰', 'fire'], bludgeoning: ['钝击', 'bludgeoning'] })[result.damageType][zh ? 0 : 1]}</p><p>{result.applied ? l('此伤害已落实', 'This damage is already applied') : l('此伤害待落实', 'This damage awaits application')}{result.half && l(' · 豁免成功减半', ' · half on successful save')}</p></div>;
}
export function DruidSpecialResults(props: Props) {
  const effects = readCombatState(props.character.combat_state_json).classState.druid.specials;
  if (!effects.length) return null;
  return <section className={`min-w-0 space-y-4 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4 ${combatFocusSpacing}`} data-testid="druid-special-results"><h3 className="font-semibold">{props.zh ? '形态 · 特殊效果与持续伤害' : 'Forms · special effects and ongoing damage'}</h3>{effects.map(effect => <SpecialTarget key={effect.id} {...props} effect={effect} />)}</section>;
}
function SpecialTarget({ character, zh, busy, onAction, effect }: Props & { effect: DruidSpecial }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const run = (selection: ClassCombatSelection) => void resolution.run(selection);
  const [flags, setFlags] = useState(emptyMitigation), [grappleImmune, setGrappleImmune] = useState(false), [restrainedImmune, setRestrainedImmune] = useState(false), [proneImmune, setProneImmune] = useState(false), [waterBreathing, setWaterBreathing] = useState(false);
  const [physical, setPhysical] = useState(''), [turnConfirmed, setTurnConfirmed] = useState(false), [actionConfirmed, setActionConfirmed] = useState(false), [helperWithin5, setHelperWithin5] = useState(false);
  const [method, setMethod] = useState<'athletics' | 'acrobatics' | 'pull-strength'>('athletics');
  const dice = diceFrom(physical), values = naturalDamage(effect.formula), validDice = !dice || (dice.length === values.count && dice.every(n => Number.isInteger(n) && n >= 1 && n <= values.sides));
  const active = effect.status === 'active', sourcePresent = effect.shapeId === combat.classState.druid.shape?.id;
  const tickTurn = effect.kind === 'burn' ? combat.classState.turn : effect.pendingTurns[0];
  const tickAvailable = effect.kind === 'burn' ? active && !combat.classState.ownTurn && effect.lastTickTurn < combat.classState.turn && turnConfirmed : !!tickTurn;
  const event = combat.classState.events.find(e => e.id === resolution.lastId);
  return <article className="min-w-0 space-y-3 border-t border-[#d6d0c7] pt-3 text-sm" data-testid="druid-special-effect">
    <div><p className="break-words font-semibold">{effect.target} · {specialNames[effect.kind][zh ? 0 : 1]}</p><p>{effect.kind === 'whirlwind' && effect.status === 'ended' ? l('旋风伤害与抛飞已结算', 'Whirlwind damage and fling resolved') : specialStatuses[effect.status][zh ? 0 : 1]}</p></div>
    {effect.kind === 'swallow' && active && <p>{l('吞入，对形态外部的攻击和效果具有全身掩护。', 'Swallowed, with total cover from attacks and effects outside this form.')}{effect.blinded && l(' 当前目盲。', ' Currently blinded.')}{effect.restrained && l(' 当前束缚。', ' Currently restrained.')} {effect.formula} {l('强酸伤害在形态每个回合开始时触发。', 'acid damage triggers at the start of each of the form’s turns.')}</p>}
    {effect.status === 'needs-release' && <p>{l('形态已结束，停止触发新酸伤。请由 DM 裁定目标如何脱离及落点，已有待结算伤害保留。', 'The form ended and triggers no new acid damage. Have the DM adjudicate how and where the target exits; already triggered damage remains due.')}</p>}
    {effect.kind === 'whelm' && active && <p>{l('抓抱', 'Grappled')}{effect.restrained && l('、束缚', ', restrained')} · {effect.waterBreathing ? l('目标可水下呼吸', 'Target can breathe water') : l('目标无法呼吸；另行跟踪窒息时间', 'Target cannot breathe; track suffocation timing separately')} · {l('挣脱 DC 14', 'Escape DC 14')}</p>}
    {effect.prone && <p>{l('结果使主目标倒地；在倒地记录中跟踪起身。', 'The result knocked the primary target prone; track standing up in its knockdown record.')}</p>}
    {effect.check && <p data-testid="special-check-result">{effect.check.reported ? l('录入实际结果', 'Reported result') : `${effect.check.dice.join(', ')} ${effect.check.bonus >= 0 ? '+' : ''}${effect.check.bonus} = ${effect.check.total}`} · {effect.check.passed ? l('成功', 'Passed') : l('失败', 'Failed')}</p>}
    {effect.result && <DamageResult result={effect.result} zh={zh} />}
    {effect.status === 'pending-save' && <>
      <p>{l('共同原始伤害', 'Shared raw damage')} {effect.formula} = {effect.initial?.raw} · {l('力量', 'STR')} DC {effect.dc}</p>
      <DamageFlags zh={zh} flags={flags} set={setFlags} />
      {effect.kind === 'whelm' ? <div className="space-y-1"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={grappleImmune} onChange={e => setGrappleImmune(e.target.checked)} />{l('目标免疫抓抱', 'Target immune to grappled')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={restrainedImmune} onChange={e => setRestrainedImmune(e.target.checked)} />{l('目标免疫束缚', 'Target immune to restrained')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={waterBreathing} onChange={e => setWaterBreathing(e.target.checked)} />{l('目标可水下呼吸', 'Target can breathe water')}</label></div> : <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={proneImmune} onChange={e => setProneImmune(e.target.checked)} />{l('目标免疫倒地', 'Target immune to prone')}</label>}
      <TargetCheck key="save" zh={zh} busy={busy} escape={false} immune={false} dc={effect.dc} run={input => run({ ability: 'wild-shape-special-save', id: effect.id, ...input, ...flags, grappleImmune, restrainedImmune, proneImmune, waterBreathing })} />
    </>}
    {effect.status === 'choose-capture' && <><p>{l('最多卷入一个大型，或两个中型及更小生物。多目标失败时，先选择占用容量的目标。', 'Contain one Large or up to two Medium or smaller creatures. If several fail, choose which fill that capacity first.')}</p><div className="flex flex-wrap gap-2"><button className={combatPrimary} disabled={busy || !effect.applied || !sourcePresent || !whelmCapacity(combat, effect)} onClick={() => run({ ability: 'wild-shape-whelm-capture', id: effect.id, capture: true })}>{l('卷入此目标', 'Contain this target')}</button><button className={combatButton} disabled={busy || !effect.applied || whelmCapacity(combat, effect)} onClick={() => run({ ability: 'wild-shape-whelm-capture', id: effect.id, capture: false })}>{l('容量已满，此目标未卷入', 'Capacity occupied; leave this target out')}</button></div></>}
    {effect.status !== 'pending-save' && <button className={combatButton} data-testid="apply-special-result" disabled={busy || effect.applied} onClick={() => run({ ability: 'wild-shape-special-apply', id: effect.id })}>{effect.applied ? l('目标记录已同步', 'Target record updated') : l('确认待落实伤害与状态', 'Confirm pending damage and state')}</button>}
    {(effect.pendingTurns.length > 0 || (effect.kind === 'burn' && active)) && <div className="space-y-2 border-t border-[#d6d0c7] pt-2" data-testid="special-tick">
      <p>{effect.kind === 'burn' ? l('目标回合开始：1d10 火焰伤害', 'Target turn start: 1d10 fire damage') : l(`有 ${effect.pendingTurns.length} 次形态回合开始的伤害待结算；先结算回合 ${tickTurn}。`, `${effect.pendingTurns.length} source-turn damage triggers remain; resolve turn ${tickTurn} first.`)}</p>
      {effect.kind === 'burn' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={turnConfirmed} onChange={e => setTurnConfirmed(e.target.checked)} />{l('当前记录的回合是该目标回合开始', 'The recorded turn is now this target’s turn start')}</label>}
      {effect.kind === 'burn' && combat.classState.ownTurn && <p>{l('先用“下一回合”切换到目标的回合，再确认其回合开始。', 'Use “Next turn” to move to the target’s turn, then confirm its turn start.')}</p>}
      <input className={combatInput} aria-label={l('持续伤害实体骰', 'Physical ongoing damage dice')} placeholder={`${effect.formula} · ${l('留空自动', 'blank to roll')}`} value={physical} onChange={e => setPhysical(e.target.value)} />
      <DamageFlags zh={zh} flags={flags} set={setFlags} />
      <button className={combatPrimary} disabled={busy || !effect.applied || !tickAvailable || !validDice} onClick={() => { run({ ability: 'wild-shape-special-tick', id: effect.id, triggerTurn: tickTurn!, targetTurnConfirmed: turnConfirmed, damageRolls: dice, ...flags }); setTurnConfirmed(false); }}>{l('结算持续伤害', 'Resolve ongoing damage')}</button>
    </div>}
    {effect.kind === 'whelm' && active && <div className="space-y-2 border-t border-[#d6d0c7] pt-2"><select className={combatInput} aria-label={l('淹没挣脱方式', 'Whelm escape method')} value={method} onChange={e => { setMethod(e.target.value as typeof method); setActionConfirmed(false); }}><option value="athletics">{l('目标运动检定', 'Target Athletics')}</option><option value="acrobatics">{l('目标体操检定', 'Target Acrobatics')}</option><option value="pull-strength">{l('援助者力量检定拉出', 'Helper Strength check to pull out')}</option></select>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={actionConfirmed} onChange={e => setActionConfirmed(e.target.checked)} />{l('目标或援助者已使用动作', 'The target or helper used an action')}</label>
      {method === 'pull-strength' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={helperWithin5} onChange={e => setHelperWithin5(e.target.checked)} />{l('援助者在元素 5 尺内', 'Helper is within 5 ft. of the elemental')}</label>}
      <TargetCheck key="escape" zh={zh} busy={busy || !actionConfirmed || (method === 'pull-strength' && !helperWithin5)} escape immune={false} dc={14} run={input => { run({ ability: 'wild-shape-whelm-escape', id: effect.id, ...input, method, actionConfirmed: true, helperWithin5 }); setActionConfirmed(false); }} />
    </div>}
    {effect.status === 'awaiting-impact' && <WhirlwindImpact effect={effect} zh={zh} busy={busy || !effect.applied} run={run} />}
    {effect.impact && <div className="space-y-2"><p>{l('抛飞', 'Flung')} {effect.impact.distance} {l('尺', 'ft.')} · {effect.impact.direction} · {effect.impact.kind === 'none' ? l('无碰撞', 'No collision') : effect.impact.kind === 'object' ? l('撞上物件', 'Struck an object') : `${l('撞向', 'Thrown at')} ${effect.impact.target}`}</p>{effect.impact.prone && <p>{effect.impact.target} · {l('倒地', 'Prone')}</p>}{effect.impact.result && <DamageResult result={effect.impact.result} zh={zh} />}</div>}
    {effect.reason && <p>{({ 'pushed-out': ['豁免成功，被推出元素空间', 'Save passed; pushed out of the elemental’s space'], saved: ['豁免成功', 'Save passed'], 'not-contained': ['未被抓抱或形态已结束', 'Not grappled, or form ended'], capacity: ['容量由其他目标占用', 'Other targets occupy the capacity'], 'contact-only': ['仅接触伤害，未点燃目标', 'Contact damage only; target not ignited'], 'form-ended': ['原形态已结束', 'Original form ended'], incapacitated: ['形态失能，抓抱结束', 'Form incapacitated; grapple ended'], escaped: ['目标已挣脱', 'Target escaped'], 'pulled-out': ['援助者已拉出目标', 'Helper pulled the target out'], doused: ['已使用动作扑灭火焰', 'An action was used to douse the fire'], released: ['已释放', 'Released'], external: ['外部效果解除', 'Ended externally'], 'source-ended': ['已按裁定脱离形态', 'Exited the form as adjudicated'], flung: ['抛飞及碰撞已记录', 'Fling and collision recorded'] }[effect.reason] ?? [effect.reason, effect.reason])[zh ? 0 : 1]}</p>}
    {(active || effect.status === 'needs-release') && <div className="space-y-2">
      {effect.kind === 'burn' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={actionConfirmed} onChange={e => setActionConfirmed(e.target.checked)} />{l('一名生物已使用动作扑灭火焰', 'A creature used an action to douse the fire')}</label>}
      <button className={combatButton} disabled={busy || (effect.kind === 'burn' && !actionConfirmed)} onClick={() => run({ ability: 'wild-shape-special-end', id: effect.id, reason: effect.kind === 'burn' ? 'doused' : effect.status === 'needs-release' ? 'source-ended' : effect.kind === 'whelm' ? 'released' : 'external', actionConfirmed })}>{effect.kind === 'burn' ? l('记录火焰已扑灭', 'Record fire doused') : effect.status === 'needs-release' ? l('已按 DM 裁定脱离形态', 'Target exited as the DM adjudicated') : effect.kind === 'whelm' ? l('释放淹没目标', 'Release Whelm target') : l('目标通过外部效果脱离', 'Target escaped via an external effect')}</button>
    </div>}
    {effect.status === 'ended' && <button className={combatButton} disabled={busy || !!effect.pendingTurns.length || !effect.applied} onClick={() => run({ ability: 'close-wild-shape-special', id: effect.id })}>{l('关闭已结算特殊效果', 'Close resolved special effect')}</button>}
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('未保存；检查当前阶段、待落实结果、实体骰和回合。', 'Not saved; check the current stage, unapplied results, physical dice and turn.')}</p>}
  </article>;
}
function WhirlwindImpact({ effect, zh, busy, run }: { effect: DruidSpecial; zh: boolean; busy: boolean; run: (selection: ClassCombatSelection) => void }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const [kind, setKind] = useState<'none' | 'object' | 'creature'>('none'), [distance, setDistance] = useState('20'), [direction, setDirection] = useState(''), [target, setTarget] = useState(''), [physical, setPhysical] = useState(''), [proneImmune, setProneImmune] = useState(false), [flags, setFlags] = useState(emptyMitigation);
  const feet = Number(distance), dice = diceFrom(physical), count = Math.floor(feet / 10);
  const valid = direction.trim() && distance !== '' && Number.isInteger(feet) && feet >= 0 && feet <= 20 && (kind !== 'creature' || target.trim()) && (!dice || (dice.length === count && dice.every(n => Number.isInteger(n) && n >= 1 && n <= 6)));
  const submit = (check?: CheckInput) => run({ ability: 'wild-shape-whirlwind-impact', id: effect.id, distance: feet, direction, kind, target, damageRolls: kind === 'none' ? undefined : dice, ...check, ...flags, proneImmune });
  return <div className="space-y-2 border-t border-[#d6d0c7] pt-2" data-testid="whirlwind-impact"><p>{l('按桌面实际结果记录最多 20 尺的随机抛飞；碰撞每 10 尺增加 1d6。', 'Record the actual random fling, up to 20 ft.; collision adds 1d6 per 10 ft. thrown.')}</p>
    <input className={combatInput} aria-label={l('实际抛飞距离', 'Actual fling distance')} type="number" min="0" max="20" value={distance} onChange={e => setDistance(e.target.value)} />
    <input className={combatInput} aria-label={l('实际随机方向', 'Actual random direction')} placeholder={l('例如东北；由桌面随机结果决定', 'For example NE; use the table’s random result')} value={direction} onChange={e => setDirection(e.target.value)} />
    <select className={combatInput} aria-label={l('抛飞碰撞类型', 'Fling collision type')} value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="none">{l('无碰撞', 'No collision')}</option><option value="object">{l('撞上物件或地面', 'Struck an object or surface')}</option><option value="creature">{l('撞向另一个生物', 'Thrown at another creature')}</option></select>
    {kind !== 'none' && <><input className={combatInput} aria-label={l('碰撞伤害实体骰', 'Physical collision damage dice')} value={physical} onChange={e => setPhysical(e.target.value)} placeholder={l(`${count} 颗 d6；留空自动`, `${count} d6; blank to roll`)} /><DamageFlags zh={zh} flags={flags} set={setFlags} /></>}
    {kind === 'creature' ? <><input className={combatInput} aria-label={l('被撞生物', 'Creature struck')} value={target} onChange={e => setTarget(e.target.value)} /><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={proneImmune} onChange={e => setProneImmune(e.target.checked)} />{l('被撞生物免疫倒地', 'Creature struck is immune to prone')}</label><TargetCheck zh={zh} busy={busy || !valid} escape={false} immune={false} dc={13} ability="DEX" run={submit} /></> : <button className={combatPrimary} disabled={busy || !valid} onClick={() => submit()}>{l('记录抛飞结果', 'Record fling result')}</button>}
  </div>;
}
