import { RollResult } from './RollResult';
import { DomainDamageOptions } from './DomainDamageOptions';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { naturalDomainReady, naturalSourceId } from '../../../shared/natural-class-combat';
import { NaturalClassControls, type NaturalBardDraft } from './NaturalClassControls';
import { naturalClassDamage, naturalClassOptionsSchema, naturalDiceCount, naturalReckless } from '../../../shared/natural-class-combat';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { ClassCombatSelection } from '../../../shared/class-combat';
import { DAMAGE_TYPES, readCombatState } from '../../../shared/combat';
import type { DruidTargetEffect } from '../../../shared/druid-hit-state';
import { druidTargetStatus } from '../../../shared/druid-targets';
import { naturalActionNames } from '../../../shared/druid-attacks';
import { naturalTargetMode } from '../../../shared/druid-hit-effects';
import { activeConditions, cannotAct, attackConditionMode } from '../../../shared/conditions';
import { sorceryBonusUsed } from '../../../shared/sorcerer-combat';
import { damageLabels } from '../../lib/combat-presets';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary, combatFocusSpacing } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export type CheckInput = { outcome?: 'passed' | 'failed'; bonus: number; mode: 'normal' | 'advantage' | 'disadvantage'; rolls?: number[] };
const parseDice = (text: string) => text.trim() ? text.trim().split(/[\s,，]+/).map(Number) : undefined;
export function DruidTargetResults(props: Props) {
  const effects = readCombatState(props.character.combat_state_json).classState.druid.targets;
  if (!effects.length) return null;
  return <section className={`min-w-0 space-y-4 rounded-lg border border-border bg-card p-4 ${combatFocusSpacing}`} data-testid="druid-target-results">
    <h3 className="font-semibold">{props.zh ? '形态攻击 · 目标效果' : 'Form attacks · target effects'}</h3>
    {effects.map(effect => <TargetResult key={effect.id} {...props} effect={effect} />)}
  </section>;
}

export function TargetCheck({ zh, busy, escape, immune, dc, run, ability = 'STR' }: { zh: boolean; busy: boolean; escape: boolean; immune: boolean; dc: number; run: (input: CheckInput) => void; ability?: 'STR' | 'DEX' }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const [method, setMethod] = useState<'' | 'passed' | 'failed' | 'roll'>(''), [bonus, setBonus] = useState('0'), [mode, setMode] = useState<CheckInput['mode']>('normal');
  const dice = parseDice(''), count = mode === 'normal' ? 1 : 2;
  const valid = method !== 'roll' || (bonus.trim() !== '' && Number.isInteger(Number(bonus)) && Math.abs(Number(bonus)) <= 100 && (!dice || (dice.length === count && dice.every(n => Number.isInteger(n) && n >= 1 && n <= 20))));
  return <div className="space-y-2" data-testid="target-check">
    {!immune && <select className={combatInput} aria-label={l('目标检定录入方式', 'Target check entry')} value={method} onChange={e => setMethod(e.target.value as typeof method)}>
      <option value="">{l('选择实际结果或掷 d20', 'Choose actual outcome or roll d20')}</option><option value="failed">{l('实际失败', 'Reported failure')}</option><option value="passed">{l('实际成功', 'Reported success')}</option><option value="roll">{l('掷骰', 'Roll')}</option>
    </select>}
    {!immune && method === 'roll' && <>
      <label className="block">{l('目标检定加值', 'Target check modifier')}<input className={combatInput} aria-label={l('目标检定加值', 'Target check modifier')} type="number" min="-100" max="100" value={bonus} onChange={e => setBonus(e.target.value)} /></label>
      <select className={combatInput} aria-label={l('目标检定模式', 'Target check mode')} value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select>

    </>}
    <button className={combatPrimary} data-testid="resolve-target-check" disabled={busy || (!immune && (!method || !valid))} onClick={() => run(immune ? { outcome: 'passed', bonus: 0, mode: 'normal' } : method === 'roll' ? { bonus: Number(bonus), mode, rolls: dice } : { outcome: method as 'passed' | 'failed', bonus: 0, mode: 'normal' })}>
      {immune ? l('记录免疫', 'Record immunity') : escape ? l('结算挣脱', 'Resolve escape') : ability === 'DEX' ? l('结算敏捷豁免', 'Resolve DEX save') : l('结算力量豁免', 'Resolve STR save')} · DC {dc}
    </button>
  </div>;
}

function TargetResult(props: Props & { effect: DruidTargetEffect }) {
  const { character, zh, busy, onAction, effect } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [immune, setImmune] = useState(false), [alreadyProne, setAlreadyProne] = useState(false), [actionConfirmed, setActionConfirmed] = useState(false);
  const [escapeMethod, setEscapeMethod] = useState<'athletics' | 'acrobatics' | 'strength'>(effect.kind === 'web' ? 'strength' : 'athletics');
  const [webDamage, setWebDamage] = useState('1'), [damageType, setDamageType] = useState<Exclude<typeof DAMAGE_TYPES[number], 'healing'>>('slashing');
  const run = (selection: ClassCombatSelection) => void resolution.run(selection);
  const event = readCombatState(character.combat_state_json).classState.events.find(event => event.id === resolution.lastId);
  const pending = effect.status === 'pending' || effect.status === 'pending-hit';
  const combat = readCombatState(character.combat_state_json);
  const paidBonus = !!effect.bonus?.attackId && !effect.bonus.damageId &&
    effect.bonus.turn === combat.classState.turn && effect.shapeId === combat.classState.druid.shape?.id;
  const invalidatedBonus = paidBonus && (!effect.applied || !effect.bonus?.eligible || effect.status === 'ended');
  const adjusted = ['bludgeoning', 'poison', 'psychic'].includes(damageType) ? 0 : Number(webDamage) * (damageType === 'fire' ? 2 : 1);
  return <article className="min-w-0 space-y-3 border-t border-border pt-3 text-sm" data-testid="druid-target-effect">
    <div><p className="break-words font-semibold">{effect.target} · {zh ? effect.name : effect.nameEn}</p><p className="mt-1">{druidTargetStatus[effect.status][zh ? 0 : 1]}</p></div>
    {effect.kind === 'prone' && effect.status === 'active' && <p>{l('目标倒地', 'Target is prone')}</p>}
    {effect.kind === 'grapple' && <p>{effect.restrained ? l('抓抱并束缚', 'Grappled and restrained') : l('抓抱', 'Grappled')} · {l('挣脱', 'Escape')} DC {effect.dc} · {l('此攻击最多抓抱', 'This attack can hold')} {effect.capacity} {l('个目标', 'targets')}</p>}
    {effect.kind === 'web' && <p>{l('蛛网', 'Webbing')} · AC 10 · HP {effect.webHp}/5 · {l('力量挣脱', 'STR escape')} DC 12</p>}
    {effect.kind === 'prone' && effect.status === 'pending' && <>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={immune} onChange={e => setImmune(e.target.checked)} />{l('目标免疫倒地', 'Target immune to prone')}</label>
      {effect.bonus && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={alreadyProne} onChange={e => setAlreadyProne(e.target.checked)} />{l('目标原本已经倒地', 'Target was already prone')}</label>}
      <TargetCheck zh={zh} busy={busy} escape={false} immune={immune} dc={effect.dc} run={input => run({ ability: 'wild-shape-target-save', id: effect.id, ...input, immune, alreadyProne })} />
    </>}
    {effect.kind === 'web' && effect.status === 'pending-hit' && <>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={immune} onChange={e => setImmune(e.target.checked)} />{l('目标免疫束缚', 'Target immune to restrained')}</label>
      <div className="flex flex-wrap gap-2"><button className={combatPrimary} disabled={busy} onClick={() => run({ ability: 'wild-shape-web-hit', id: effect.id, hit: true, immune })}>{l('确认蛛网命中', 'Confirm web hit')}</button><button className={combatButton} disabled={busy || effect.natural === 20} onClick={() => run({ ability: 'wild-shape-web-hit', id: effect.id, hit: false })}>{l('蛛网未命中', 'Web missed')}</button></div>
    </>}
    {effect.check && <p data-testid="target-check-result">{effect.check.reported ? l('已录入实际结果', 'Reported outcome') : `${effect.check.dice.join(', ')} ${effect.check.bonus >= 0 ? '+' : ''}${effect.check.bonus} = ${effect.check.total}`} · DC {effect.dc} · {effect.check.passed ? l('成功', 'Passed') : l('失败', 'Failed')}</p>}
    {!pending && <button className={combatButton} data-testid="apply-target-effect" disabled={busy || effect.applied} onClick={() => run({ ability: 'wild-shape-target-apply', id: effect.id })}>{effect.applied ? l('目标状态已同步', 'Target record updated') : l('确认已同步目标状态', 'Confirm target record updated')}</button>}
    {invalidatedBonus ? <button className={combatButton} disabled={busy || !combat.classState.ownTurn || cannotAct(character, combat)}
      onClick={() => run({ability: 'wild-shape-bonus-miss', shapeId: effect.shapeId, bonusId: effect.id})}>{l('放弃已掷的附赠攻击', 'Forgo the recorded bonus attack')}</button>
      : effect.bonus && <BonusAttack {...props} />}
    {effect.status === 'active' && effect.kind !== 'prone' && <div className="space-y-2 border-t border-border pt-2">
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={actionConfirmed} onChange={e => setActionConfirmed(e.target.checked)} />{l('目标已使用动作尝试挣脱', 'Target used an action to attempt escape')}</label>
      {effect.kind === 'grapple' && <select className={combatInput} aria-label={l('挣脱检定属性', 'Escape check skill')} value={escapeMethod} onChange={e => setEscapeMethod(e.target.value as typeof escapeMethod)}><option value="athletics">{l('力量（运动）', 'Strength (Athletics)')}</option><option value="acrobatics">{l('敏捷（体操）', 'Dexterity (Acrobatics)')}</option></select>}
      <TargetCheck zh={zh} busy={busy || !actionConfirmed} escape immune={false} dc={effect.dc} run={input => { setActionConfirmed(false); run({ ability: 'wild-shape-target-escape', id: effect.id, ...input, method: escapeMethod, actionConfirmed: true }); }} />
      {effect.kind === 'web' && <div className="space-y-2"><p>{l('蛛网易伤火焰，免疫钝击、毒素和心灵伤害。', 'Webbing is vulnerable to fire and immune to bludgeoning, poison and psychic damage.')}</p>
        <label className="block">{l('对蛛网造成的原始伤害', 'Raw damage dealt to webbing')}<input className={combatInput} aria-label={l('蛛网原始伤害', 'Raw webbing damage')} type="number" min="1" max="10000" value={webDamage} onChange={e => setWebDamage(e.target.value)} /></label>
        <select className={combatInput} aria-label={l('蛛网伤害类型', 'Webbing damage type')} value={damageType} onChange={e => setDamageType(e.target.value as typeof damageType)}>{DAMAGE_TYPES.filter(type => type !== 'healing').map(type => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}</select>
        <button className={combatButton} disabled={busy || !webDamage.trim() || !Number.isInteger(Number(webDamage)) || Number(webDamage) < 1 || Number(webDamage) > 10000} onClick={() => run({ ability: 'wild-shape-web-damage', id: effect.id, amount: Number(webDamage), damageType })}>{l('记录蛛网受伤', 'Record webbing damage')} · {Number.isFinite(adjusted) ? adjusted : '—'}</button>
      </div>}
    </div>}
    {effect.reason && <p>{l('结束原因', 'End reason')}：{({ swallowed: ['已吞入，原抓抱结束', 'Swallowed; original grapple ended'], escaped: ['挣脱成功', 'Escaped'], 'form-ended': ['原形态已结束', 'Original form ended'], incapacitated: ['抓抱者失能', 'Grappler incapacitated'], 'web-destroyed': ['蛛网被摧毁', 'Webbing destroyed'], 'stood-up': ['目标起身', 'Target stood up'], released: ['主动释放', 'Released'], 'out-of-reach': ['离开触及范围', 'Out of reach'], external: ['其他效果解除', 'Ended externally'], cancelled: ['取消待结算效果', 'Pending effect cancelled'], missed: ['未命中', 'Missed'] }[effect.reason] ?? [effect.reason, effect.reason])[zh ? 0 : 1]}</p>}
    <div className="flex flex-wrap gap-2">{effect.status === 'active' || pending ? <>
      <button className={combatButton} disabled={busy} onClick={() => run({ ability: 'wild-shape-target-end', id: effect.id, reason: pending ? 'cancelled' : effect.kind === 'prone' ? 'stood-up' : effect.kind === 'grapple' ? 'released' : 'external' })}>{pending ? l('取消此待结算效果', 'Cancel pending effect') : effect.kind === 'prone' ? l('目标已起身', 'Target stood up') : effect.kind === 'grapple' ? l('释放抓抱', 'Release grapple') : l('束缚被其他效果解除', 'Restraint ended externally')}</button>
      {effect.kind === 'grapple' && !pending && <button className={combatButton} disabled={busy} onClick={() => run({ ability: 'wild-shape-target-end', id: effect.id, reason: 'out-of-reach' })}>{l('目标已离开触及范围', 'Target moved out of reach')}</button>}
    </> : <button className={combatButton} disabled={busy || paidBonus} onClick={() => run({ ability: 'close-wild-shape-target', id: effect.id })}>{l('关闭已结算记录', 'Close resolved record')}</button>}</div>
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('目标结果未保存，请检查骰点、当前状态或刷新后重试。', 'Target result was not saved. Check dice and current state, or refresh and retry.')}</p>}
  </article>;
}

function BonusAttack({ character, zh, busy, onAction, effect }: Props & { effect: DruidTargetEffect }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape, bonus = effect.bonus!;
  const action = shape?.form.actions.find(action => action.id === bonus.actionId), resolution = useCombatResolution(character, busy, onAction);
  const result = combat.history.find(r => r.id === (bonus.damageId ?? bonus.attackId));
  const [prone, setProne] = useState(false), [within5, setWithin5] = useState(true), [mode, setMode] = useState<CheckInput['mode']>('normal'), [notCharmer, setNotCharmer] = useState(false), [fearVisible, setFearVisible] = useState(false);
  const [cleric, setCleric] = useState(() => clericDamageChoiceSchema.parse({}));
  const [classOptions,setClassOptions]=useState(()=>naturalClassOptionsSchema.parse({})),[bard,setBard]=useState<NaturalBardDraft>({slashingTargets:[],move:false});
  if (effect.status === 'pending') return <p>{l('豁免结算后确认目标倒地，可使用一次附赠攻击。', 'After the save, confirm the prone target to use one bonus attack.')}</p>;
  if (!bonus.eligible) return <p>{l('此次没有可用的附赠攻击。', 'No bonus attack is available from this hit.')}</p>;
  const valid = !!action && shape?.id === effect.shapeId && combat.classState.ownTurn && bonus.turn === combat.classState.turn && effect.status !== 'ended';
  if (!valid) return <p>{l('附赠攻击机会已过期或形态已结束。', 'The bonus attack opportunity expired or the form ended.')}</p>;
  const conditions = activeConditions(character, combat), dice = parseDice(''), currentMode = attackConditionMode(character, combat, mode, naturalReckless(character,combat,shape!.form,action!), { attackTarget: {target: effect.target, creature: true}, attribute: 'str', fearSourceVisible: fearVisible, ...naturalTargetMode(combat, effect.target, prone, within5) }).mode;
  const disabled = busy || !effect.applied || !prone || cannotAct(character, combat) || !!bonus.damageId || (conditions.has('charmed') && !notCharmer) || (!bonus.attackId && sorceryBonusUsed(combat));
  const plan=(critical:boolean)=>{try{return naturalClassDamage(character,combat,shape!.form,action!,{creature:true,charge:false,critical,classOptions,target:effect.target,attackId:bonus.attackId});}catch{return null;}};
  const diceValid = (kind: 'attack' | 'damage', critical: boolean) => (kind==='attack'||!!plan(critical)) && (!dice || (dice.every(n => Number.isInteger(n) && n >= 1 && n <= 20) && dice.length === (kind === 'attack' ? currentMode === 'normal' ? 1 : 2 : naturalDiceCount(plan(critical)!.parts,critical,cleric.maximize))));
  const roll = (kind: 'attack' | 'damage', critical = false) => void resolution.run({ ability: 'wild-shape-roll', shapeId: shape!.id, actionId: action!.id, bonusId: effect.id, kind, cleric, classOptions, bard:{...bard,slashingTargets:bard.slashingTargets.map(s=>s.trim()).filter(Boolean)}, target: effect.target, creature: true, targetProne: prone, within5, hit: true, critical, mode, rolls: dice, targetNotCharmer: notCharmer, fearSourceVisible: fearVisible }).then(saved => { if (saved && kind === 'damage') setClassOptions(previous => ({...previous, favoredFoe: undefined})); });
  return <div className="space-y-2 rounded border border-border bg-recess p-3" data-testid="form-bonus-attack">
    <strong>{l('附赠攻击', 'Bonus attack')} · {zh ? naturalActionNames[action!.nameEn] ?? action!.nameEn : action!.nameEn} · {effect.target}</strong>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={prone} onChange={e => setProne(e.target.checked)} />{l('同一目标当前仍倒地', 'The same target is still prone')}</label>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={within5} onChange={e => setWithin5(e.target.checked)} />{l('目标在 5 尺内', 'Target is within 5 ft.')}</label>
    <select className={combatInput} aria-label={l('附赠形态攻击模式', 'Bonus form attack mode')} value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select>

    {conditions.has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={e => setNotCharmer(e.target.checked)} />{l('目标并未魅惑我', 'This target is not charming me')}</label>}
    {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fearVisible} onChange={e => setFearVisible(e.target.checked)} />{l('恐惧来源在视线内', 'The source of fear is visible')}</label>}
    <NaturalClassControls character={character} form={shape!.form} action={action!} zh={zh} disabled={busy||!!bonus.damageId} creature attackAction={false} options={classOptions} onChange={setClassOptions} bard={bard} onBard={setBard}/>
    <DomainDamageOptions character={character} zh={zh} disabled={busy||!!bonus.damageId} parts={plan(bonus.natural===20)?.parts ?? []} target={effect.target} actionId={naturalSourceId(shape!.id,action!.id)} value={cleric} onChange={v=>setCleric(clericDamageChoiceSchema.parse(v))}/>
    {plan(bonus.natural===20)&&<p>{l('本次伤害骰数：','Damage dice: ')}{naturalDiceCount(plan(bonus.natural===20)!.parts,bonus.natural===20,cleric.maximize)}</p>}
    <div className="flex flex-wrap gap-2"><button className={combatButton} disabled={disabled || !!bonus.attackId || !diceValid('attack', false)} onClick={() => roll('attack')}>{l('附赠命中', 'Bonus attack roll')} +{action!.attackBonus}</button>
      {(bonus.natural === 20 ? [true] : [false, true]).map(critical => <button key={String(critical)} className={critical ? combatButton : combatPrimary} disabled={disabled || !naturalDomainReady(character,combat,cleric,naturalSourceId(shape!.id,action!.id),{target:effect.target,creature:true,attackId:bonus.attackId}) || bonus.natural === 1 || !diceValid('damage', critical)} onClick={() => roll('damage', critical)}>{critical ? l('附赠暴击伤害', 'Bonus critical damage') : l('附赠命中伤害', 'Bonus hit damage')}</button>)}
      <button className={combatButton} disabled={busy || !!bonus.damageId} onClick={() => void resolution.run({ ability: 'wild-shape-bonus-miss', shapeId: shape!.id, bonusId: effect.id })}>{l('未命中／放弃附赠攻击', 'Miss / forgo bonus attack')}</button>
    </div>
    {bonus.attackId && <p>d20 = {bonus.natural}</p>}{bonus.damageId && <p>{bonus.outcome === 'miss' ? l('此击未命中／已放弃', 'This attack missed / was forgone') : l('附赠伤害已记录', 'Bonus damage recorded')}</p>}
    {result && <><RollResult record={result} zh={zh}/><p>{zh ? combat.classState.events.find(e=>e.id===result.id)?.summary : combat.classState.events.find(e=>e.id===result.id)?.summaryEn}</p></>}
    {resolution.error && <p role="alert">{l('附赠攻击未保存，检查骰点、时机与目标。', 'Bonus attack was not saved; check dice, timing and target.')}</p>}
  </div>;
}
