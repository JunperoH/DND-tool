import { combatSlotLabel } from '../../lib/combat-costs';
import { useState, useId, cloneElement } from 'react';
import type { ReactNode, ReactElement } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { creationLimits, dancingAttackBonus, type CreationAbility } from '../../../shared/bard-creation';
import { creationSizes, dancingCannotMove, dancingIncapacitated, type DancingItem } from '../../../shared/creation-state';
import { cannotAct } from '../../../shared/conditions';
import { CONDITIONS, conditionLabels, type Condition } from '../../../shared/effect-state';
import { combatProficiency, parseCombatJson } from '../../../shared/combat-character';
import { combatSlots } from '../../lib/combat-costs';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type Size = typeof creationSizes[number];
const sizeLabels = { tiny: ['微型', 'Tiny'], small: ['小型', 'Small'], medium: ['中型', 'Medium'], large: ['大型', 'Large'], huge: ['巨型', 'Huge'] };
const names = (value: string) => value.split(/[,，\n]/).map((name) => name.trim()).filter(Boolean);
function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) { const id = useId(); return <div className="min-w-0 space-y-1"><label className="block" htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>; }
function Check({ children, checked, onChange }: { children: ReactNode; checked: boolean; onChange: (value: boolean) => void }) { return <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{children}</span></label>; }
function Notice({ resolution, character, zh }: { resolution: ReturnType<typeof useCombatResolution>; character: CharacterRecord; zh: boolean }) {
  const event = readCombatState(character.combat_state_json).classState.events.find((entry) => entry.id === resolution.lastId);
  return <>{event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p role="alert">{zh ? '未结算，请检查资源、目标和当前回合。' : 'Not resolved; check resources, targets and the current turn.'}</p>}</>;
}

export function CreationControls({ ability, ...props }: Props & { ability: CreationAbility }) {
  const { character, zh, busy, onAction } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), limits = creationLimits(character);
  const [items, setItems] = useState([{ name: '', size: 'small' as Size, value: '' }]);
  const [removeIds, setRemoveIds] = useState<string[]>([]), [sourceId, setSourceId] = useState('');
  const [paymentId, setPaymentId] = useState('free'), [confirmed, setConfirmed] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  const animate = ability === 'animating-performance', slots = combatSlots(character, animate ? 3 : 2);
  const resource = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})[`rule:bard:${ability}`];
  const left = Math.max(0, (resource?.max ?? 0) - (resource?.used ?? 0)), slot = slots.find((entry) => entry.id === paymentId);
  const payment = paymentId === 'free' ? { pool: 'free' as const } : slot?.pact ? { pool: 'pact' as const } : { pool: slot?.created ? 'created' as const : 'regular' as const, level: slot?.level ?? 0 };
  const source = combat.classState.bard.creation.items.find((entry) => entry.id === sourceId);
  const allowedSizes = creationSizes.slice(0, animate ? 4 : creationSizes.indexOf(limits.size) + 1);
  const selected = animate && source ? [{ name: source.name, size: source.size, value: String(source.value) }] : items;
  const retained = animate || limits.count === 1 ? [] : combat.classState.bard.creation.items.filter((entry) => !removeIds.includes(entry.id));
  const invalid = busy || cannotAct(character, combat) || !combat.classState.ownTurn || !confirmed || (paymentId === 'free' ? !left : !slot?.remaining)
    || (animate && !!sourceId && !source) || selected.some((entry) => !entry.name.trim() || !allowedSizes.includes(entry.size) || (!animate && (!entry.value.trim() || !Number.isFinite(Number(entry.value)) || Number(entry.value) < 0 || (limits.value !== null && Number(entry.value) > limits.value))))
    || (!animate && (retained.length + selected.length > limits.count || [...retained, ...selected].filter((entry) => creationSizes.indexOf(entry.size) > 1).length > 1));
  async function submit() {
    if (invalid) return;
    const succeeded = await resolution.run(animate ? { ability, name: selected[0].name, size: selected[0].size, sourceItemId: sourceId || undefined, eligibleItemWithin30: true, payment }
      : { ability, items: selected.map((item) => ({ name: item.name, size: item.size, value: Number(item.value) })), removeIds, supportedSpaceWithin10: true, payment });
    if (succeeded) { setConfirmed(false); setRemoveIds([]); }
  }
  return <div className="space-y-3 text-sm" data-testid={`class-controls-${ability}`}>
    <p>{animate ? l('活化一件大型或更小的物品，持续 1 小时；原活化物品会停止活动。', 'Animate one Large or smaller item for 1 hour; the previous dancing item becomes inanimate.') : l(`最多维持 ${limits.count} 件，最大${sizeLabels[limits.size][0]}，${limits.value === null ? '无金币价值上限' : `每件不超过 ${limits.value} gp`}，持续 ${limits.seconds / 3600} 小时。`, `Keep up to ${limits.count} item(s), maximum ${sizeLabels[limits.size][1]}, ${limits.value === null ? 'no gp value limit' : `up to ${limits.value} gp each`}, lasting ${limits.seconds / 3600} hours.`)}</p>
    {animate && <Field label={l('物品来源', 'Item source')}><select className={combatInput} value={sourceId} onChange={(event) => setSourceId(event.target.value)}><option value="">{l('场上的非魔法物品', 'Nonmagical item at the table')}</option>{combat.classState.bard.creation.items.filter((item) => item.size !== 'huge').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
    {!source && items.map((item, index) => <div key={index} className="space-y-2 rounded border border-[#d6d0c7] p-3" data-testid="creation-item-input">
      <Field label={l('物品名称', 'Item name')}><input className={combatInput} maxLength={100} value={item.name} onChange={(event) => setItems(items.map((entry, i) => i === index ? { ...entry, name: event.target.value } : entry))} /></Field>
      <div className="grid grid-cols-2 gap-2"><Field label={l('体型', 'Size')}><select className={combatInput} value={item.size} onChange={(event) => setItems(items.map((entry, i) => i === index ? { ...entry, size: event.target.value as Size } : entry))}>{allowedSizes.map((size) => <option key={size} value={size}>{sizeLabels[size][zh ? 0 : 1]}</option>)}</select></Field>
      {!animate && <Field label={l('价值（gp）', 'Value (gp)')}><input className={combatInput} type="number" min={0} max={limits.value ?? undefined} step="0.01" value={item.value} onChange={(event) => setItems(items.map((entry, i) => i === index ? { ...entry, value: event.target.value } : entry))} /></Field>}</div>
      {!animate && items.length > 1 && <button className={combatButton} onClick={() => setItems(items.filter((_, i) => i !== index))}>{l('移除此项', 'Remove this item')}</button>}
    </div>)}
    {!animate && limits.count > 1 && <><p>{l('最多一件可超过小型，其余必须是小型或微型。需要腾出名额时选择消失的旧物。', 'Only one item may be larger than Small. Choose previous items to vanish when making room.')}</p><button className={combatButton} disabled={items.length >= limits.count} onClick={() => setItems([...items, { name: '', size: 'small', value: '' }])}>{l('再加一件', 'Add another item')}</button>{combat.classState.bard.creation.items.map((item) => <Check key={item.id} checked={removeIds.includes(item.id)} onChange={(checked) => setRemoveIds(checked ? [...removeIds, item.id] : removeIds.filter((id) => id !== item.id))}>{l('替换', 'Replace')} {item.name}</Check>)}</>}
    <Field label={l('本次费用', 'Payment')}><select className={combatInput} value={paymentId} onChange={(event) => setPaymentId(event.target.value)}><option value="free" disabled={!left}>{l(`每日免费 ${left}/1`, `Daily free use ${left}/1`)}</option>{slots.map((entry) => <option key={entry.id} value={entry.id} disabled={!entry.remaining}>{combatSlotLabel(entry, zh)} {entry.level} · {entry.remaining}/{entry.total}</option>)}</select></Field>
    <Check checked={confirmed} onChange={setConfirmed}>{animate ? l('非魔法物品在 30 尺内可见，且未被穿戴或携带', 'The nonmagical item is visible within 30 ft and is not worn or carried') : l('非魔法物品出现在 10 尺内空位，由表面或液体承托', 'Nonmagical items appear in unoccupied spaces within 10 ft, supported by a surface or liquid')}</Check>
    <button className={combatPrimary} disabled={!!invalid} onClick={(event) => { if (event.detail < 2) void submit(); }}>{animate ? l('活化物品', 'Animate item') : l('创造物品', 'Create items')}</button><Notice resolution={resolution} character={character} zh={zh} />
  </div>;
}

export function CreationEffects(props: Props) {
  const { character, zh, busy, onAction } = props, l = (cn: string, en: string) => zh ? cn : en;
  const state = readCombatState(character.combat_state_json).classState.bard.creation;
  const resolution = useCombatResolution(character, busy, onAction);
  if (!state.items.length && !state.dancing && !state.bursts.length && !state.dance.length) return null;
  return <section className="min-w-0 space-y-3 rounded-md border border-[#c9c2b8] bg-[#fffdfa] p-4 text-sm" data-testid="creation-effects">
    <h3 className="font-semibold">{l('造物与舞空物品', 'Creations & dancing item')}</h3>
    {state.items.map((item) => <div key={item.id} className="space-y-2 border-b border-[#d6d0c7] pb-3" data-testid="created-item"><strong>{item.name}</strong><p>{sizeLabels[item.size][zh ? 0 : 1]} · {item.value} gp · {l(`剩余 ${item.secondsLeft} 秒`, `${item.secondsLeft}s left`)}</p><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-created-item', itemId: item.id, reason: 'consumed' })}>{l('已消耗／摧毁', 'Consumed / destroyed')}</button></div>)}
    {!state.dancing && state.dance.map((entry) => <p key={entry.target}>{entry.target} {entry.delta > 0 ? '+' : ''}{entry.delta} ft · {l('到本回合结束', 'until this turn ends')}</p>)}
    {state.dancing && <DancingCard {...props} item={state.dancing} />}
    {state.bursts.map((burst) => <div key={burst.id} data-testid="mote-burst" className="space-y-2 rounded border border-[#d6d0c7] p-3"><strong>{l('潜能微尘 · 雷鸣', 'Mote of Potential · Thunder')}</strong><p>{l(`体质 DC ${burst.dc}，失败受 ${burst.damage} 雷鸣伤害，成功不受伤害；与原攻击是否命中无关。`, `CON DC ${burst.dc}: ${burst.damage} thunder damage on failure, none on success; the original attack need not hit.`)}</p>{burst.targets.map((target) => <div key={target.name} data-testid="mote-burst-target" className="space-y-1"><strong>{target.name}</strong>{target.save === 'pending' ? <div className="flex flex-wrap gap-2">{(['passed', 'failed'] as const).map((result) => <button key={result} className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'mote-thunder-save', burstId: burst.id, target: target.name, result })}>{result === 'passed' ? l('豁免成功', 'Save passed') : l('豁免失败', 'Save failed')}</button>)}</div> : <p>{target.save === 'passed' ? '0' : burst.damage} {l('雷鸣伤害，在目标卡落实', 'thunder damage; apply on target sheet')}</p>}</div>)}<button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-mote-thunder', burstId: burst.id })}>{l('已在目标卡落实', 'Applied on target sheets')}</button></div>)}
    <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'bard-social-time', minutes: 1 })}>{l('经过 1 分钟', '1 minute passes')}</button><Notice resolution={resolution} character={character} zh={zh} />
  </section>;
}

export function DancingOrderInput({ zh, action, detail, onChange }: { zh: boolean; action: 'dodge' | 'slam' | 'other'; detail: string; onChange: (action: 'dodge' | 'slam' | 'other', detail: string) => void }) {
  return <div className="space-y-2"><Field label={zh ? '物品命令' : 'Item order'}><select className={combatInput} value={action} onChange={(event) => onChange(event.target.value as typeof action, detail)}><option value="dodge">{zh ? '闪避' : 'Dodge'}</option><option value="slam">{zh ? '力场猛击' : 'Force-Empowered Slam'}</option><option value="other">{zh ? '其他动作' : 'Other action'}</option></select></Field>{action === 'other' && <Field label={zh ? '动作说明' : 'Action description'}><input className={combatInput} maxLength={100} value={detail} onChange={(event) => onChange(action, event.target.value)} /></Field>}</div>;
}
function DancingCard({ item, ...props }: Props & { item: DancingItem }) {
  const { character, zh, busy, onAction } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const [order, setOrder] = useState<'dodge' | 'slam' | 'other'>('slam'), [detail, setDetail] = useState('');
  const [hp, setHp] = useState(''), [damageType, setDamageType] = useState<'settled' | 'poison' | 'psychic' | 'other'>('settled');
  const [condition, setCondition] = useState<Condition | 'exhaustion' | 'form-change'>('stunned');
  const [target, setTarget] = useState(''), [reaction, setReaction] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal'), [manual, setManual] = useState(false), [dice, setDice] = useState('');
  const [outcome, setOutcome] = useState<'hit' | 'miss' | 'critical'>('hit'), [damage, setDamage] = useState('');
  const [speedTarget, setSpeedTarget] = useState(''), [speedKind, setSpeedKind] = useState('other'), [delta, setDelta] = useState<10 | -10>(10), [speedConfirmed, setSpeedConfirmed] = useState(false);
  const itemDisabled = busy || dancingIncapacitated(item), active = item.phase === 'active', canChoose = cannotAct(character, combat);
  const rolls = (text: string) => names(text).map(Number);
  const selectedOutcome = item.attack?.outcome === 'critical' ? 'critical' : item.attack?.outcome === 'miss' ? 'miss' : outcome;
  const speed = dancingCannotMove(item) ? 0 : Math.max(0, 30 + combat.classState.bard.creation.dance.filter((entry) => entry.item).reduce((sum, entry) => sum + entry.delta, 0));
  return <div data-testid="dancing-item" className="space-y-3">
    <h4 className="text-base font-semibold">{item.name} · {l('舞空物品', 'Dancing item')}</h4>
    <p className="tabular-nums">HP {item.hp}/{item.maxHp} · AC 16 · {l(`步行 ${speed} 尺，飞行 ${dancingCannotMove(item) ? 0 : 30} 尺（盘旋）`, `Walk ${speed} ft, fly ${dancingCannotMove(item) ? 0 : 30} ft (hover)`)}</p>
    <p>{l(`剩余 ${item.secondsLeft} 秒；免疫毒素／心灵伤害，以及魅惑、恐惧、中毒、力竭和形态变化。`, `${item.secondsLeft}s left; immune to poison/psychic damage, charm, fear, poison, exhaustion and form changes.`)}</p>
    {item.dodging && <p>{l('正在闪避；到物品下回合开始，失能或速度降至 0 时提前结束。', 'Dodging until its next turn starts; ends early if incapacitated or unable to move.')}</p>}
    <p>{l('力量 +4，敏捷 +2，体质 +3，智力 −3，感知 +0，魅力 −2；黑暗视觉 60 尺，被动察觉 10。', 'STR +4, DEX +2, CON +3, INT −3, WIS +0, CHA −2; darkvision 60 ft, passive Perception 10.')}</p>
    {combat.classState.ownTurn && <><DancingOrderInput zh={zh} action={order} detail={detail} onChange={(action, text) => { setOrder(action); setDetail(text); }} /><button className={combatButton} disabled={busy || cannotAct(character, combat) || (order === 'other' && !detail.trim())} onClick={() => void resolution.run({ ability: 'command-dancing-item', order: { action: order, detail } })}>{l('用附赠动作下令', 'Command as bonus action')}</button><p>{l('授予诗人激励时，也可在同一附赠动作中下令。', 'You can also command as part of granting Bardic Inspiration.')}</p></>}
    <p>{l('本次命令', 'Current order')}：{item.order.action === 'other' ? item.order.detail : item.order.action === 'slam' ? l('力场猛击', 'Force-Empowered Slam') : l('闪避', 'Dodge')}{canChoose && l('；诗人失能，物品可自行选择动作', '; bard incapacitated, item may choose its action')}</p>
    {(item.phase === 'available' || (combat.turnMode === 'manual' && !active)) && <button className={combatPrimary} disabled={busy} onClick={() => void resolution.run({ ability: 'dancing-turn', phase: 'start' })}>{l('开始物品回合', 'Start item turn')}</button>}
    {active && canChoose && <Field label={l('物品自主动作说明', 'Item chosen action')}><input className={combatInput} value={detail} maxLength={100} onChange={(event) => setDetail(event.target.value)} /></Field>}
    {active && <div className="flex flex-wrap gap-2"><button className={combatButton} disabled={itemDisabled || item.actionUsed || (!canChoose && item.order.action !== 'dodge')} onClick={() => void resolution.run({ ability: 'dancing-action', action: 'dodge' })}>{l('物品闪避', 'Item Dodge')}</button>{(canChoose || item.order.action === 'other') && <button className={combatButton} disabled={itemDisabled || item.actionUsed || !(canChoose ? detail : item.order.detail).trim()} onClick={() => void resolution.run({ ability: 'dancing-action', action: 'other', detail: canChoose ? detail : item.order.detail })}>{l('执行已登记的其他动作', 'Perform recorded other action')}</button>}<button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'dancing-turn', phase: 'end' })}>{l('结束物品回合', 'End item turn')}</button></div>}
    <div data-testid="dancing-attack" className="space-y-2 border-t border-[#d6d0c7] pt-3"><strong>{l('力场猛击', 'Force-Empowered Slam')} · {dancingAttackBonus(character) >= 0 ? '+' : ''}{dancingAttackBonus(character)} · 1d10 + {combatProficiency(character)}</strong>
      <Field label={l('猛击目标', 'Slam target')}><input className={combatInput} maxLength={100} value={target} onChange={(event) => setTarget(event.target.value)} /></Field>
      <Check checked={reaction} onChange={setReaction}>{l('物品使用反应进行借机攻击', 'Item uses its reaction for an opportunity attack')}</Check>
      <Field label={l('攻击方式', 'Attack mode')}><select className={combatInput} value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select></Field>
      <Check checked={confirmed} onChange={setConfirmed}>{l('目标在 5 尺触及内，诗人能看见它；若为借机攻击，触发条件已满足', 'Target is within 5 ft and visible to the bard; any opportunity-attack trigger is satisfied')}</Check>
      <Check checked={manual} onChange={setManual}>{l('使用物品实体骰', 'Use physical item dice')}</Check>
      {manual && <Field label={l('命中 d20（两颗用逗号分隔）', 'Attack d20s (comma separated)')}><input className={combatInput} value={dice} onChange={(event) => setDice(event.target.value)} /></Field>}
      <button className={combatPrimary} disabled={itemDisabled || !target.trim() || !confirmed || (manual && !dice.trim()) || (!!item.attack && !item.attack.damageDone) || (reaction ? item.reactionUsed : !active || item.actionUsed || (!canChoose && item.order.action !== 'slam'))} onClick={(event) => { if (event.detail < 2) void resolution.run({ ability: 'dancing-attack', target, visibleWithin5: true, reaction, opportunityConfirmed: reaction, mode, rolls: manual ? rolls(dice) : undefined }); }}>{l('掷物品命中骰', 'Roll item attack')}</button>
      {item.attack && !item.attack.damageDone && <><p>{item.attack.target} · {l('命中合计', 'Attack total')} {item.attack.total}</p><Field label={l('本击结果', 'Attack outcome')}><select className={combatInput} value={selectedOutcome} disabled={item.attack.outcome === 'critical' || item.attack.outcome === 'miss'} onChange={(event) => setOutcome(event.target.value as typeof outcome)}><option value="hit">{l('命中', 'Hit')}</option><option value="miss">{l('未命中', 'Miss')}</option><option value="critical">{l('暴击', 'Critical')}</option></select></Field>{manual && selectedOutcome !== 'miss' && <Field label={l('伤害 d10（暴击两颗，不含加值）', 'Damage d10s (two on critical, no modifier)')}><input className={combatInput} value={damage} onChange={(event) => setDamage(event.target.value)} /></Field>}<button className={combatPrimary} disabled={busy || (manual && selectedOutcome !== 'miss' && !damage.trim())} onClick={(event) => { if (event.detail < 2) void resolution.run({ ability: 'dancing-damage', attackId: item.attack!.id, outcome: selectedOutcome, rolls: manual && selectedOutcome !== 'miss' ? rolls(damage) : undefined }); }}>{l('结算本击伤害', 'Resolve this attack damage')}</button></>}
    </div>
    <div className="space-y-2 border-t border-[#d6d0c7] pt-2"><h5 className="py-2 font-semibold">{l('物品生命与状态', 'Item HP & conditions')}</h5><Field label={l('物品生命变化', 'Item HP amount')}><input className={combatInput} type="number" min={1} max={100000} value={hp} onChange={(event) => setHp(event.target.value)} /></Field><select className={combatInput} aria-label={l('物品伤害类型', 'Item damage type')} value={damageType} onChange={(event) => setDamageType(event.target.value as typeof damageType)}><option value="settled">{l('已结算伤害', 'Already resolved damage')}</option><option value="poison">{l('毒素', 'Poison')}</option><option value="psychic">{l('心灵', 'Psychic')}</option><option value="other">{l('其他伤害', 'Other damage')}</option></select><div className="flex flex-wrap gap-2">{(['damage', 'heal'] as const).map((change) => <button key={change} className={combatButton} disabled={busy || !hp.trim() || Number(hp) <= 0} onClick={() => void resolution.run({ ability: 'dancing-hp', change, amount: Number(hp), damageType })}>{change === 'damage' ? l('物品受伤', 'Damage item') : l('物品恢复生命', 'Heal item')}</button>)}</div>
      <select className={combatInput} aria-label={l('物品状态', 'Item condition')} value={condition} onChange={(event) => setCondition(event.target.value as typeof condition)}>{CONDITIONS.map((value) => <option key={value} value={value}>{conditionLabels[value][zh ? 0 : 1]}</option>)}<option value="exhaustion">{l('力竭', 'Exhaustion')}</option><option value="form-change">{l('形态变化', 'Form change')}</option></select><div className="flex flex-wrap gap-2"><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'dancing-condition', condition, active: true })}>{l('记录物品状态', 'Apply item condition')}</button><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'dancing-condition', condition, active: false })}>{l('解除物品状态', 'End item condition')}</button></div><p>{item.conditions.map((condition) => conditionLabels[condition][zh ? 0 : 1]).join('、')}</p>
    </div>
    <div className="space-y-2 border-t border-[#d6d0c7] pt-3" data-testid="dancing-speed"><strong>{l('难抑舞动', 'Irrepressible Dance')}</strong><Field label={l('谁开始回合', 'Whose turn starts')}><select className={combatInput} value={speedKind} onChange={(event) => setSpeedKind(event.target.value)}><option value="other">{l('其他生物', 'Other creature')}</option><option value="self">{l('诗人自己', 'The bard')}</option><option value="item">{l('舞空物品', 'Dancing item')}</option></select></Field>{speedKind === 'other' && <Field label={l('速度目标', 'Speed target')}><input className={combatInput} maxLength={100} value={speedTarget} onChange={(event) => setSpeedTarget(event.target.value)} /></Field>}<select className={combatInput} aria-label={l('速度变化', 'Speed change')} value={delta} onChange={(event) => setDelta(Number(event.target.value) as 10 | -10)}><option value={10}>+10 ft</option><option value={-10}>−10 ft</option></select><Check checked={speedConfirmed} onChange={setSpeedConfirmed}>{l('该生物现在在物品 10 尺内开始回合', 'The creature starts its turn now within 10 ft of the item')}</Check><button className={combatButton} disabled={itemDisabled || !speedConfirmed || (speedKind === 'other' && !speedTarget.trim()) || (speedKind === 'self' && !combat.classState.ownTurn) || (speedKind === 'item' && !active)} onClick={() => void resolution.run({ ability: 'dancing-speed', target: speedKind === 'self' ? character.name : speedKind === 'item' ? item.name : speedTarget, self: speedKind === 'self', item: speedKind === 'item', delta, startsTurnWithin10: true })}>{l('应用本回合速度', 'Apply turn speed')}</button>{combat.classState.bard.creation.dance.map((entry) => <p key={entry.target}>{entry.target} {entry.delta > 0 ? '+' : ''}{entry.delta} ft · {l('到本回合结束', 'until this turn ends')}</p>)}</div>
    <Notice resolution={resolution} character={character} zh={zh} />
  </div>;
}
