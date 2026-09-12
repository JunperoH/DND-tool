import {tranceMinimum} from '../../../shared/trance-order-state';
import { DomainDamageOptions } from './DomainDamageOptions';
import { clericDamageChoiceSchema, type ClericDamageChoice } from '../../../shared/cleric-domain-state';
import { naturalDomainReady, naturalSourceId } from '../../../shared/natural-class-combat';
import { RollResult } from './RollResult';
import { NaturalClassControls, type NaturalBardDraft } from './NaturalClassControls';
import { naturalClassDamage, naturalClassOptionsSchema, naturalDiceCount, naturalReckless, type NaturalClassOptions } from '../../../shared/natural-class-combat';
import { DruidEquipmentPicker, type EquipmentChoices } from './DruidEquipmentControls';
import { DruidBattleTraits } from './DruidBattleTraits';
import { formHasTrait, formAttackAdvantage } from '../../../shared/druid-battle-state';
import { naturalMelee, type NaturalActionSource } from '../../../shared/druid-economy';
import { DruidInkAction, DruidEnvironment } from './DruidTraitControls';
import { naturalHitProfile, naturalTargetMode, validateNaturalHit } from '../../../shared/druid-hit-effects';
import { DruidSwallowAction, DruidAreaAction, DruidFireForm } from './DruidSpecialControls';
import { venomProfiles } from '../../../shared/druid-rider-state';
import { damageLabels } from '../../lib/combat-presets';
import { useEffect, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE, wildShapeLimits, wildShapeFormIssues, type WildShapeForm } from '../../../shared/wild-shape-forms';
import { druidMovement, originalDruidCharacter, projectDruidCharacter } from '../../../shared/druid-view';
import { naturalActionNames } from '../../../shared/druid-attacks';
import { hasCombatFeature } from '../../../shared/combat-character';
import { activeConditions, attackConditionMode, cannotAct } from '../../../shared/conditions';
import { sorceryBonusUsed } from '../../../shared/sorcerer-combat';
import { getWildShapeForms } from '../../lib/api';
import { combatSlots, combatSlotLabel } from '../../lib/combat-costs';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary, combatFocusSpacing } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const movementNames = { walk: ['步行', 'Walk'], climb: ['攀爬', 'Climb'], swim: ['游泳', 'Swim'], fly: ['飞行', 'Fly'], burrow: ['掘地', 'Burrow'] } as const;
const rawDice = (text: string) => text.trim() ? text.trim().split(/[\s,，]+/).map(Number) : undefined;
export function DruidControls({ character: input, zh, busy, onAction }: Props) {
  const character = originalDruidCharacter(input), active = projectDruidCharacter(character);
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape, limits = wildShapeLimits(character);
  const resolution = useCombatResolution(character, busy, onAction);
  const [forms, setForms] = useState<WildShapeForm[]>([]), [catalogError, setCatalogError] = useState(false), [retry, setRetry] = useState(0);
  const [query, setQuery] = useState(''), [selectedId, setSelectedId] = useState(''), [seen, setSeen] = useState(false), [useAction, setUseAction] = useState(false);
  const [equipmentChoices, setEquipmentChoices] = useState<EquipmentChoices>({});
  const [chooseAnother, setChooseAnother] = useState(false), [elapsed, setElapsed] = useState('10'), [slotId, setSlotId] = useState(''), [healingDice, setHealingDice] = useState('');
  useEffect(() => { let live = true; getWildShapeForms().then(value => { if (live) { setForms(value); setCatalogError(false); } }).catch(() => { if (live) setCatalogError(true); }); return () => { live = false; }; }, [retry]);
  const available = forms.filter(form => !wildShapeFormIssues(character, form).length);
  const selected = available.find(form => form.id === selectedId);
  const resource = JSON.parse(character.feature_resources_json || '{}')[WILD_SHAPE_RESOURCE] as { max: number; used: number } | undefined;
  const remaining = resource ? Math.max(0, resource.max - resource.used) : 0;
  const disabled = busy || !combat.classState.ownTurn || cannotAct(active, combat);
  const bonusBlocked = disabled || sorceryBonusUsed(combat);
  const timing = limits.category === 'bonus' && !useAction ? 'bonus' : 'action';
  const slots = combatSlots(character, 1), slot = slots.find(value => value.id === (slotId || (slots.length === 1 ? slots[0].id : '')));
  const dice = rawDice(healingDice), validHealing = !dice || (!!slot && dice.length === slot.level && dice.every(value => Number.isInteger(value) && value >= 1 && value <= 8));
  const minutes = Number(elapsed), movement = druidMovement(character);
  const event = combat.classState.events.find(value => value.id === resolution.lastId);
  return <div className={`min-w-0 space-y-3 text-sm ${combatFocusSpacing}`} data-testid="druid-controls">
    {shape && <section className="space-y-3 rounded-md border border-[#c9c2b8] bg-[#f3f1ec] p-3" aria-label={l('当前荒野形态', 'Current Wild Shape')}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><strong className="text-base" data-testid="active-form-name">{zh ? shape.form.name : shape.form.nameEn}</strong>
        <p className="mt-1" data-testid="form-hp">{l('形态生命', 'Form HP')} {shape.currentHp}/{shape.form.maxHp} · {l('本体', 'Original')} {character.current_hp}/{character.max_hp}</p>
        <p className="mt-1 text-[#615c54]">{l('剩余', 'Remaining')} {Math.floor(shape.remainingSeconds / 60)}:{String(shape.remainingSeconds % 60).padStart(2, '0')} · {(shape.equipmentChoices ? l('已保存逐件装备处理', 'Individual equipment choices saved') : l('装备已融入', 'Equipment merged'))}</p></div>
        <button className={combatButton} disabled={bonusBlocked} data-testid="end-wild-shape" onClick={() => void resolution.run({ ability: 'end-wild-shape' })}>{l('恢复原形 · 附赠', 'Revert · bonus')}</button></div>
      <p className="flex flex-wrap gap-x-3 gap-y-1">{movement && Object.entries(movement).filter(([, speed]) => speed > 0).map(([key, speed]) => <span key={key}>{movementNames[key as keyof typeof movementNames][zh ? 0 : 1]} {speed} ft</span>)}</p>
      <div className="flex flex-wrap items-center gap-2"><label>{l('经过分钟', 'Minutes elapsed')} <input aria-label={l('经过分钟', 'Minutes elapsed')} className={`${combatInput} w-20`} type="number" min="1" max="1440" value={elapsed} onChange={e => setElapsed(e.target.value)} /></label>
        <button className={combatButton} disabled={busy || !elapsed.trim() || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440} onClick={() => void resolution.run({ ability: 'wild-shape-time', seconds: minutes * 60 })}>{l('推进时间', 'Advance time')}</button>
        <button className={combatButton} disabled={busy || !limits.enabled || (!limits.unlimited && remaining < 1)} onClick={() => void resolution.run({ ability: 'extend-wild-shape' })}>{l('续时', 'Renew duration')} · {limits.unlimited ? '∞' : l('1 次', '1 use')}</button></div>
      {hasCombatFeature(character, 'druid', 2, F.combatWildShape) && <div className="space-y-2 border-t border-[#d6d0c7] pt-3" data-testid="moon-healing">
        <strong>{l('战斗荒野形态治疗', 'Combat Wild Shape healing')}</strong>
        <div className="flex flex-wrap items-center gap-2"><select aria-label={l('形态治疗法术位', 'Form healing spell slot')} className={`${combatInput} min-w-0 flex-1`} value={slotId || (slots.length === 1 ? slots[0].id : '')} onChange={e => setSlotId(e.target.value)}><option value="">{l('选择法术位', 'Choose a spell slot')}</option>{slots.map(value => <option key={value.id} value={value.id} disabled={!value.remaining}>{combatSlotLabel(value, zh)} · {value.level} {l('环', 'level')} · {value.remaining}/{value.total}</option>)}</select>
          <input aria-label={l('形态治疗实体骰', 'Physical form healing dice')} className={`${combatInput} min-w-0 flex-1`} placeholder={l('实体骰可填 3, 5；留空自动', 'Physical dice: 3, 5; blank to roll')} value={healingDice} onChange={e => setHealingDice(e.target.value)} />
          <button className={combatPrimary} data-testid="heal-wild-shape" disabled={bonusBlocked || !slot?.remaining || !validHealing} onClick={() => slot && void resolution.run({ ability: 'combat-wild-shape-healing', pool: slot.pact ? 'pact' : slot.created ? 'created' : 'regular', slotLevel: slot.level, rolls: dice })}>{l('治疗', 'Heal')} {slot ? `${slot.level}d8` : ''} · {l('附赠', 'bonus')}</button></div>
        {!validHealing && <p role="alert">{l('每环填写一颗 1–8 的 d8 骰点。', 'Enter one d8 result (1–8) per slot level.')}</p>}
      </div>}
      <DruidNaturalActions character={active} zh={zh} busy={busy} onAction={onAction} />
      <button className={combatButton} disabled={!limits.enabled} aria-expanded={chooseAnother} onClick={() => setChooseAnother(!chooseAnother)}>{l('选择另一形态', 'Choose another form')}</button>
    </section>}
    {(!shape || chooseAnother) && <div className="space-y-3">
      <p>{l('荒野形态', 'Wild Shape')} · {limits.unlimited ? '∞' : `${remaining}/${resource?.max ?? 2}`} · {limits.durationMinutes / 60} {l('小时', 'hours')} · CR ≤ {limits.maxCr}{limits.elemental && l('；可变四种元素', '; four elementals available')}</p>
      {catalogError ? <p role="alert">{l('形态目录加载失败。', 'Could not load forms.')} <button className={combatButton} onClick={() => setRetry(retry + 1)}>{l('重试目录', 'Retry catalog')}</button></p> : !forms.length ? <p role="status">{l('正在加载形态…', 'Loading forms…')}</p> : <>
        <input className={combatInput} aria-label={l('搜索形态', 'Search forms')} placeholder={l('搜索可用形态，如狼、熊…', 'Search eligible forms, e.g. wolf, bear…')} value={query} onChange={e => setQuery(e.target.value)} />
        <select className={`${combatInput} w-full`} aria-label={l('荒野形态选择', 'Wild Shape form')} value={selectedId} onChange={e => { setSelectedId(e.target.value); setSeen(false); setEquipmentChoices(Object.fromEntries(Object.entries(equipmentChoices).map(([key, choice]) => [key, { ...choice, fitConfirmed: false }]))); }}><option value="">{l('选择已见过的可用形态', 'Choose an eligible form you have seen')}</option>{available.filter(form => `${form.name} ${form.nameEn}`.toLowerCase().includes(query.trim().toLowerCase()) || form.id === selectedId).map(form => <option key={form.id} value={form.id}>{zh ? form.name : form.nameEn} · CR {form.cr} · HP {form.maxHp}</option>)}</select>
        {!available.length && <p>{l('当前等级与特性没有可用形态。', 'No eligible forms at your current level and features.')}</p>}
        {selected && <p>AC {selected.armorClass} · HP {selected.maxHp} · {selected.hitDice.count}d{selected.hitDice.sides} · {l('消耗', 'Cost')} {limits.unlimited ? '0' : selected.type === 'elemental' ? '2' : '1'} {l('次', 'uses')}</p>}
        {selected?.type === 'beast' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={seen} onChange={e => setSeen(e.target.checked)} />{l('角色曾经见过这种野兽', 'My character has seen this beast before')}</label>}
        {selected && <DruidEquipmentPicker character={character} zh={zh} choices={equipmentChoices} onChange={setEquipmentChoices} />}
        <div className="flex flex-wrap items-center gap-3">{limits.category === 'bonus' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={useAction} onChange={e => setUseAction(e.target.checked)} />{l('改用动作变形', 'Use an action to transform')}</label>}
          <button className={combatPrimary} data-testid="assume-wild-shape" disabled={disabled || Object.values(equipmentChoices).some(choice => choice.mode === 'retained' && !choice.fitConfirmed) || !selected || (selected.type === 'beast' && !seen) || (timing === 'bonus' ? sorceryBonusUsed(combat) : combat.classState.attacks.normalUsed) || (!limits.unlimited && remaining < (selected?.type === 'elemental' ? 2 : 1))} onClick={async () => { if (selected && await resolution.run({ ability: 'wild-shape', formId: selected.id, seen, equipmentChoices: Object.entries(equipmentChoices).map(([itemKey, choice]) => ({ itemKey, ...choice })), timing })) { setChooseAnother(false); setEquipmentChoices({}); } }}>{l('变形', 'Transform')} · {timing === 'bonus' ? l('附赠', 'bonus') : l('动作', 'action')}</button></div>
      </>}
    </div>}
    {sorceryBonusUsed(combat) && <p className="text-[#615c54]">{l('本回合附赠动作已用；下一次自身回合开始时恢复。', 'Your bonus action is used; it returns at the start of your next turn.')}</p>}
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('结算未保存。请检查时机、资源和角色版本后重试。', 'Resolution was not saved. Check timing, resources and character revision before retrying.')}</p>}
  </div>;
}

function DruidNaturalActions({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape!;
  const [target, setTarget] = useState(''), [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal'), [physical, setPhysical] = useState(''), [notCharmer, setNotCharmer] = useState(false), [fearVisible, setFearVisible] = useState(false), [rechargeDie, setRechargeDie] = useState('');
  const [packTactics, setPackTactics] = useState(false), [bloodFrenzy, setBloodFrenzy] = useState(false);
  const [domainChoices, setDomainChoices] = useState<Record<string, ClericDamageChoice>>({});
  const [classChoices,setClassChoices]=useState<Record<string,NaturalClassOptions>>({}),[bardChoices,setBardChoices]=useState<Record<string,NaturalBardDraft>>({}),[strengthChoices,setStrengthChoices]=useState<Record<string,boolean>>({});
  const [flammable, setFlammable] = useState(false), [creature, setCreature] = useState(true), [targetProne, setTargetProne] = useState(false), [within5, setWithin5] = useState(true), [grappleImmune, setGrappleImmune] = useState(false), [restrainedImmune, setRestrainedImmune] = useState(false), [charges, setCharges] = useState<Record<string, boolean>>({});
  const [source, setSource] = useState<NaturalActionSource>(() => combat.classState.druid.singleAttacks.some(a => a.shapeId === shape.id && a.turn === combat.classState.turn && !a.damageId && a.payment?.kind === 'reaction') ? 'reaction' : 'normal'), [actionAvailable, setActionAvailable] = useState(false), [reason, setReason] = useState(''), [opportunityConfirmed, setOpportunityConfirmed] = useState(false);
  const attacks = combat.classState.attacks, sharedAction = attacks.action;
  const sharedPending = !!sharedAction && !sharedAction.expired && sharedAction.strikes.some(s => !s.damageId);
  const rampage = combat.classState.druid.rampage;
  const effectiveSource = source === 'reaction' || source === 'rampage' ? source : source === 'normal' && rampage && !rampage.used ? 'rampage' : sharedPending ? sharedAction!.source : source;
  const resolution = useCombatResolution(character, busy, onAction), record = combat.history.find(row => row.id === resolution.lastId);
  const dice = rawDice(physical), conditions = activeConditions(character, combat);
  const attached = combat.classState.druid.drains.some(e => e.attached && e.shapeId === shape.id);
  const disabled = attached || busy || cannotAct(character, combat) || (conditions.has('charmed') && !notCharmer) || (!!dice && dice.some(value => !Number.isInteger(value) || value < 1 || value > 20));
  const sequence = combat.classState.druid.sequence?.turn === combat.classState.turn ? combat.classState.druid.sequence : null;
  const pendingSingle = combat.classState.druid.singleAttacks.some(attack => attack.shapeId === shape.id && attack.turn === combat.classState.turn && !attack.damageId);
  const actionName = (name: string) => zh ? naturalActionNames[name] ?? name : name;
  function row(action: WildShapeForm['actions'][number], index?: number) {
    if (action.nameEn === 'Ink Cloud') return <DruidInkAction key={action.id} character={character} zh={zh} busy={busy} onAction={onAction} />;
    if (action.nameEn === 'Swallow') return <DruidSwallowAction key={action.id} character={character} zh={zh} busy={busy} onAction={onAction} />;
    if (action.nameEn === 'Whirlwind' || action.nameEn === 'Whelm') return <DruidAreaAction key={action.id} character={character} zh={zh} busy={busy} onAction={onAction} kind={action.nameEn === 'Whelm' ? 'whelm' : 'whirlwind'} />;
    const single = index === undefined ? combat.classState.druid.singleAttacks.find(attack => attack.actionId === action.id && attack.shapeId === shape.id && attack.turn === combat.classState.turn && !attack.damageId && !attack.swallow) : undefined;
    const strike = single ?? (index === undefined ? undefined : sequence?.strikes[index]);
    const victim = strike?.target || target;
    const key=`${index ?? 'single'}:${action.id}`, classOptions=classChoices[key]??naturalClassOptionsSchema.parse({}), bard=bardChoices[key]??{slashingTargets:[],move:false};
    const profile = naturalHitProfile(shape.form, action), charge = strike?.hitOptions?.charge ?? !!charges[action.id];
    const options = strike?.hitOptions ?? { strengthAttack:strengthChoices[key]??false, creature, flammable, targetProne, within5, grappleImmune, restrainedImmune, charge, packTactics, bloodFrenzy };
    const effectiveMode = attackConditionMode(character, combat, mode, naturalReckless(character,combat,shape.form,action,options.strengthAttack), { attackTarget: {target: victim, creature: options.creature}, attribute: 'str', fearSourceVisible: fearVisible, ...naturalTargetMode(combat, victim, options.targetProne, options.within5, options.creature), advantage: formAttackAdvantage(shape.form, options, naturalMelee(action)) || naturalTargetMode(combat, victim, options.targetProne, options.within5, options.creature).advantage }).mode;
    let invalidTarget = false; try { validateNaturalHit(combat, action, { ...options, target: victim }); } catch { invalidTarget = true; }
    const paidReaction = single?.payment?.kind === 'reaction';
    const fresh = index === undefined && !single;
    const paymentBlocked = fresh && (effectiveSource === 'reaction'
      ? !options.creature || !naturalMelee(action) || combat.classState.reactionUsed || !opportunityConfirmed
      : effectiveSource === 'rampage' ? !rampage || rampage.used || action.nameEn !== 'Bite'
      : sharedPending ? !!sharedAction!.pactOnly || sharedAction!.strikes.some(s => s.attackId && !s.damageId)
        : pendingSingle || !!sequence?.strikes.some(s => !s.damageId) || (effectiveSource === 'normal' && attacks.normalUsed) || (effectiveSource === 'surge' && !attacks.surgeAvailable) || (effectiveSource === 'haste' && attacks.hasteUsed) || ((effectiveSource === 'haste' || effectiveSource === 'other') && !actionAvailable) || (effectiveSource === 'other' && !reason.trim()));
    const disabledStrike = disabled || (!combat.classState.ownTurn && !paidReaction && !(fresh && effectiveSource === 'reaction')) || paymentBlocked || combat.classState.druid.singleAttacks.some(a => a.actionId === action.id && a.turn === combat.classState.turn && a.swallow && !a.damageId) || invalidTarget || !victim.trim() || !!strike?.damageId;
    const payment = { source: effectiveSource, reason, actionAvailable, opportunityConfirmed, rampageId: rampage?.id };
    const binding = single ? { singleId: single.id } : strike && sequence ? { sequenceId: sequence.id, index } : {};
    const attackAction=single?single.payment?.kind==='action':index===undefined&&!['reaction','rampage'].includes(effectiveSource);
    function damagePlan(critical:boolean){try{return naturalClassDamage(character,combat,shape.form,action,{...options,critical,classOptions,target:victim,attackId:strike?.attackId});}catch{return null;}}
    const preview=action.damage.length?damagePlan(strike?.natural===20):null;
    const cleric = domainChoices[key] ?? clericDamageChoiceSchema.parse({});
    const domainReady = naturalDomainReady(character, combat, cleric, naturalSourceId(shape.id, action.id), { target: victim, creature: options.creature, attackId: strike?.attackId });
    const classInput={cleric,classOptions,bard:{...bard,slashingTargets:bard.slashingTargets.map(s=>s.trim()).filter(Boolean)}};
    return <div key={index ?? action.id} className="space-y-2 py-2" data-testid={index === undefined ? `natural-${action.id}` : `natural-strike-${index}`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><span><strong>{index !== undefined && `${index + 1}. `}{actionName(action.nameEn)}</strong>{action.damage.length > 0 && <span className="ml-2">{action.damage.map(part => `${part.formula} ${damageLabels[part.type as keyof typeof damageLabels]?.[zh ? 0 : 1] ?? part.type}`).join(' + ')}</span>}</span>
        {action.attackBonus !== undefined && <div className="flex flex-wrap gap-2"><button className={combatButton} disabled={disabledStrike || !!shape.spentActions[action.id] || !!strike?.attackId || (!!dice && dice.length !== (effectiveMode === 'normal' ? 1 : 2))} onClick={() => void resolution.run({ ability: 'wild-shape-roll', shapeId: shape.id, actionId: action.id, kind: 'attack', target: victim, targetNotCharmer: notCharmer, fearSourceVisible: fearVisible, mode, rolls: dice, ...payment, ...options, ...binding })}>{l('命中', 'Attack')} {action.attackBonus >= 0 ? '+' : ''}{action.attackBonus}</button>
          {action.damage.length > 0 && (strike?.natural === 20 ? [true] : [false, true]).map(selectedCritical => {
            const critical = selectedCritical || strike?.natural === 20;
            return <button key={String(selectedCritical)} className={selectedCritical ? combatButton : combatPrimary} disabled={disabledStrike || !domainReady || !damagePlan(critical) || strike?.natural === 1 || (!!dice && dice.length !== naturalDiceCount(damagePlan(critical)!.parts,critical,cleric.maximize))} onClick={() => void resolution.run({ ability: 'wild-shape-roll', shapeId: shape.id, actionId: action.id, kind: 'damage', ...classInput, target: victim, targetNotCharmer: notCharmer, hit: true, critical, rolls: dice, ...payment, ...options, ...binding }).then(saved => { if (saved) setClassChoices(previous => ({...previous, [key]: {...previous[key], favoredFoe: undefined}})); })}>{critical ? l('暴击伤害', 'Critical damage') : l('命中伤害', 'Hit damage')}</button>;
          })}
          {strike && (single || sequence) && <button className={combatButton} disabled={busy || !!strike.damageId} onClick={() => void resolution.run(single ? { ability: 'wild-shape-single-miss', shapeId: shape.id, id: single.id } : { ability: 'wild-shape-miss', shapeId: shape.id, sequenceId: sequence!.id, index: index! })}>{l('未命中／跳过', 'Miss / skip')}</button>}
        </div>}
      </div>
      {action.damage.length>0&&<><NaturalClassControls character={character} form={shape.form} action={action} zh={zh} disabled={busy||!!strike?.damageId} creature={options.creature} attackAction={attackAction}
        options={classOptions} onChange={v=>setClassChoices({...classChoices,[key]:v})} bard={bard} onBard={v=>setBardChoices({...bardChoices,[key]:v})}
        strength={options.strengthAttack} onStrength={strike?.attackId?undefined:v=>setStrengthChoices({...strengthChoices,[key]:v})}/>
        <DomainDamageOptions character={character} zh={zh} disabled={busy || !!strike?.damageId} parts={preview?.parts ?? []} rawDice attack={options.creature} target={victim} actionId={naturalSourceId(shape.id, action.id)} value={cleric} onChange={v => setDomainChoices({ ...domainChoices, [key]: v })} />
        {preview && cleric.maximize && <p>{l('需要录入的实体骰：', 'Physical dice to enter: ')}{naturalDiceCount(preview.parts, strike?.natural === 20, true)}</p>}
        {preview?<p data-testid="natural-damage-preview">{l('本次伤害骰组：','Damage groups: ')}{preview.parts.map(p=>`${p.nameEn===action.nameEn?actionName(action.nameEn):zh?p.name:p.nameEn} ${p.count?`${p.count*(strike?.natural===20&&p.critical?2:1)}d${p.die}`:'0'}${p.bonus?`${p.bonus>=0?'+':''}${p.bonus}`:''}`).join(' + ')}</p>:<p role="alert">{l('当前附伤选项不适用于此目标或攻击，请调整选择。','These riders do not apply to this target or attack; adjust the selection.')}</p>}</>}
      {single?.payment?.kind === 'reaction' && <p>{l('此击已消耗反应；直接继续伤害，无需再次确认触发。', 'Reaction already spent for this attack; continue damage without confirming another trigger.')}</p>}
      {single?.payment?.kind === 'rampage' && <p>{l('狂暴冲杀附赠动作已支付，可直接继续伤害。', 'Rampage bonus action already spent; continue the damage directly.')}</p>}
      {profile?.charge && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={charge} disabled={!!strike?.attackId} onChange={e => setCharges({ ...charges, [action.id]: e.target.checked })} />{l('本回合已先向该目标直线移动至少 20 尺', 'Moved at least 20 ft. straight toward this target before this attack on this turn')}</label>}
      {charge && profile?.charge?.damage && <p>{l('冲锋附加', 'Charge adds')} {profile.charge.damage} {l('伤害；暴击翻倍这些骰。', 'damage; critical hits double these dice.')}</p>}
      {profile?.proneDC && <p>{profile.charge ? l('满足移动条件并命中后', 'After a qualifying moving hit') : l('命中生物后', 'After hitting a creature')}：{l('力量豁免', 'STR save')} DC {profile.proneDC} · {l('失败倒地，在目标效果中结算', 'Prone on failure; resolve in target effects')}{profile.charge?.bonusAction && l('；目标倒地后可附赠攻击同一目标', '; a prone target enables one bonus attack against it')}</p>}
      {profile?.grapple && <p>{l('命中生物即抓抱', 'A creature hit is grappled')} · {profile.grapple.restrained && l('同时束缚 · ', 'Also restrained · ')}{l('挣脱', 'Escape')} DC {profile.grapple.dc} · {l('最多维持', 'Hold up to')} {profile.grapple.capacity} {l('个目标', 'targets')}</p>}
      {invalidTarget && victim.trim() && <p>{l('检查目标类型、倒地状态或已有抓抱；必要时先释放目标。', 'Check target type, prone status, or existing grapples; release a target if needed.')}</p>}
      {strike && <p>{strike.target && `${strike.target} · `}{strike.damageId ? l(strike.outcome === 'miss' ? '已跳过／未命中' : '伤害已记录', strike.outcome === 'miss' ? 'Missed / skipped' : 'Damage recorded') : strike.attackId ? l(`d20 = ${strike.natural}，等待伤害或未命中确认`, `d20 = ${strike.natural}; resolve damage or confirm a miss`) : l('等待此击', 'Awaiting this strike')}</p>}
      {action.multiattack.length > 0 && <div className="flex flex-wrap items-center gap-2"><span>{l('分别结算', 'Resolve separately')}：{action.multiattack.map(part => `${actionName(part.action_name)} × ${part.count}`).join(' + ')}</span>
        <button className={combatPrimary} disabled={disabled || !combat.classState.ownTurn || sharedPending || pendingSingle || combat.classState.attacks.normalUsed || !!sequence?.strikes.some(strike => !strike.damageId)} onClick={() => void resolution.run({ ability: 'wild-shape-multiattack', shapeId: shape.id, actionId: action.id, source: 'normal' })}>{l('开始多重攻击', 'Start Multiattack')}</button>
        {combat.classState.attacks.surgeAvailable && <button className={combatButton} disabled={disabled || !combat.classState.ownTurn || sharedPending || pendingSingle || !!sequence?.strikes.some(strike => !strike.damageId)} onClick={() => void resolution.run({ ability: 'wild-shape-multiattack', shapeId: shape.id, actionId: action.id, source: 'surge' })}>{l('用动作如潮多重攻击', 'Action Surge Multiattack')}</button>}
      </div>}
      {action.usage?.type === 'recharge on roll' && <div className="flex flex-wrap items-center gap-2" data-testid="form-recharge"><span>{l('充能', 'Recharge')} {action.usage.min_value}–6 · {shape.spentActions[action.id] ? l('已用；后续自身回合开始时检查', 'Spent; check at the start of a later turn') : l('可用', 'Ready')}</span>
        {shape.spentActions[action.id] && <><input className={`${combatInput} w-32`} aria-label={l('充能实体骰', 'Physical recharge die')} placeholder={l('1d6；留空自动', '1d6; blank to roll')} type="number" min="1" max="6" value={rechargeDie} onChange={e => setRechargeDie(e.target.value)} /><button className={combatButton} disabled={busy || !combat.classState.ownTurn || shape.spentActions[action.id].rechargeTurn === combat.classState.turn || (!!rechargeDie && (!Number.isInteger(Number(rechargeDie)) || Number(rechargeDie) < 1 || Number(rechargeDie) > 6))} onClick={() => void resolution.run({ ability: 'wild-shape-recharge', shapeId: shape.id, actionId: action.id, roll: rechargeDie ? Number(rechargeDie) : undefined })}>{l('检查充能', 'Check recharge')}</button></>}
      </div>}
      {action.nameEn === 'Web' && <p>{l('命中后目标受束缚，可用动作通过 DC 12 力量检定挣脱。在目标效果中确认命中、挣脱或蛛网受伤。', 'On a hit, the target is restrained and can use an action for a DC 12 Strength check to escape. Confirm the hit, escape or damage to webbing in target effects.')}</p>}
      {action.attackBonus === undefined && !action.multiattack.length && <p>{l('特殊效果：按下方原文单独裁定。', 'Special effect: adjudicate using the rule below.')}</p>}
      {venomProfiles[shape.form.id]?.action === action.nameEn && <p>{l(`命中后另作体质豁免 DC ${venomProfiles[shape.form.id].dc}，${venomProfiles[shape.form.id].formula} 毒伤${venomProfiles[shape.form.id].half ? '，成功减半' : '，成功免伤'}；在毒素记录中结算，暴击不翻倍。`, `On a hit: CON save DC ${venomProfiles[shape.form.id].dc}, ${venomProfiles[shape.form.id].formula} poison (${venomProfiles[shape.form.id].half ? 'half' : 'none'} on success). Resolve in the venom record; critical hits do not double these dice.`)}</p>}
      <details><summary className="min-h-11 cursor-pointer py-2 text-[#615c54]">{l('规则原文与附加效果', 'Rules and additional effects')}</summary><p className="whitespace-pre-wrap break-words text-[#615c54]">{action.descriptionEn}</p></details>
    </div>;
  }
  return <div className="space-y-2 border-t border-[#d6d0c7] pt-3" data-testid="natural-actions">
    <strong>{l('形态行动', 'Form actions')}</strong>
    {tranceMinimum(character,combat)>1&&<p data-testid="natural-trance">{l('秩序恍惚：保留天然攻击原始d20，低骰按10判定，再加形态命中加值。','Trance of Order: retain the raw natural-attack d20, treat low dice as 10, then add the form attack modifier.')}</p>}
    <DruidBattleTraits character={character} zh={zh} busy={busy} onAction={onAction} />
    <div className="space-y-2" data-testid="natural-action-economy">
      <select className={combatInput} aria-label={l('形态攻击来源', 'Form attack source')} value={effectiveSource} disabled={busy} onChange={e => { setSource(e.target.value as NaturalActionSource); setActionAvailable(false); setOpportunityConfirmed(false); }}>
        <option value="normal" disabled={!sharedPending && attacks.normalUsed}>{l('攻击动作', 'Attack action')}</option>
        <option value="surge" disabled={!sharedPending && !attacks.surgeAvailable}>{l('动作如潮', 'Action Surge')}</option>
        <option value="haste" disabled={!sharedPending && attacks.hasteUsed}>{l('加速术额外动作 · 一击', 'Haste action · one attack')}</option>
        <option value="other">{l('其他额外动作', 'Other additional action')}</option>
        {rampage && <option value="rampage">{l('狂暴冲杀 · 已付费啮咬', 'Rampage · paid Bite')}</option>}
        <option value="reaction">{l('机会攻击 · 反应', 'Opportunity attack · reaction')}</option>
      </select>
      {effectiveSource === 'reaction' ? <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={opportunityConfirmed} onChange={e => setOpportunityConfirmed(e.target.checked)} />{l('已确认可见敌人离开触及，且满足机会攻击触发条件', 'Confirmed a visible enemy is leaving reach and an opportunity attack is triggered')}</label>
        : effectiveSource === 'rampage' ? <p>{l('狂暴冲杀已支付附赠动作；仅限一次啮咬，可选新目标。', 'Rampage bonus action is paid; one Bite, which may target a different creature.')}</p> : sharedPending ? <p>{l('继续当前攻击动作', 'Continue the current Attack action')} · {sharedAction!.strikes.filter(s => s.damageId).length}/{sharedAction!.strikes.length} · {l('选择下方天然攻击消耗下一击。', 'Choose a natural attack below to use the next strike.')}</p>
        : (effectiveSource === 'haste' || effectiveSource === 'other') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={actionAvailable} onChange={e => setActionAvailable(e.target.checked)} />{l('已确认该额外动作本回合可用', 'Confirmed this additional action is available this turn')}</label>}
      {effectiveSource === 'other' && !sharedPending && <input className={combatInput} aria-label={l('形态额外动作说明', 'Form additional action reason')} maxLength={100} value={reason} onChange={e => setReason(e.target.value)} />}
      <p className="text-sm text-[#615c54]">{l('天然攻击与武器共用攻击次数。多重攻击另按条目结算；机会攻击仅限一击近战攻击。已掷命中的伤害无需再消耗动作或反应。', 'Natural weapons share Attack action strikes with other weapons. Multiattack follows its printed combination; opportunity attacks allow one melee attack. Damage for a recorded attack spends no additional action or reaction.')}</p>
      {effectiveSource === 'reaction' && combat.classState.reactionUsed && <p>{l('反应已使用；仍可完成已记录命中的伤害。', 'Reaction used; damage for a recorded attack can still be resolved.')}</p>}
      {effectiveSource === 'normal' && attacks.normalUsed && !sharedPending && <p>{l('本回合动作已使用。', 'The normal action has been used this turn.')}</p>}
    </div>
    <p className="text-sm text-[#615c54]">{l('用名称或编号区分不同生物；同一目标沿用相同标签，例如地精 1、地精 2。', 'Use a distinct name or number for each creature, such as Goblin 1 and Goblin 2. Reuse the same label for the same target.')}</p>
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1fr)]"><input className={combatInput} aria-label={l('形态攻击目标', 'Form attack target')} placeholder={l('目标名称', 'Target name')} value={target} onChange={e => { setTarget(e.target.value); setPackTactics(false); setBloodFrenzy(false); setFlammable(false); setCharges({}); setTargetProne(false); setGrappleImmune(false); setRestrainedImmune(false); }} />
      <select className={combatInput} aria-label={l('形态攻击模式', 'Form attack mode')} value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select>
      <input className={`${combatInput} min-w-0 flex-1`} aria-label={l('形态攻击实体骰', 'Physical form attack dice')} placeholder={l('实体骰；留空自动', 'Physical dice; blank to roll')} value={physical} onChange={e => setPhysical(e.target.value)} /></div>
    <div className="flex flex-wrap gap-x-4 gap-y-1"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={creature} onChange={e => { setCreature(e.target.checked); if (!e.target.checked) { setTargetProne(false); setPackTactics(false); setBloodFrenzy(false); } }} />{l('目标是生物', 'Target is a creature')}</label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={targetProne} disabled={!creature} onChange={e => setTargetProne(e.target.checked)} />{l('目标当前倒地', 'Target is currently prone')}</label>
      {!creature && shape.form.id === 'fire-elemental' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={flammable} onChange={e => setFlammable(e.target.checked)} />{l('物件可燃', 'Object is flammable')}</label>}
      {targetProne && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={within5} onChange={e => setWithin5(e.target.checked)} />{l('目标在 5 尺内', 'Target is within 5 ft.')}</label>}
      {shape.form.actions.some(action => naturalHitProfile(shape.form, action)?.grapple) && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={grappleImmune} onChange={e => setGrappleImmune(e.target.checked)} />{l('目标免疫抓抱', 'Target immune to grappled')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={restrainedImmune} onChange={e => setRestrainedImmune(e.target.checked)} />{l('目标免疫束缚', 'Target immune to restrained')}</label></>}
    </div>
    {formHasTrait(shape.form, 'Pack Tactics') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={packTactics} disabled={!creature} onChange={e => setPackTactics(e.target.checked)} />{l('集群战术：该生物旁 5 尺内有未失能盟友', 'Pack Tactics: an ally within 5 ft. of this creature is not incapacitated')}</label>}
    {formHasTrait(shape.form, 'Blood Frenzy') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={bloodFrenzy} disabled={!creature} onChange={e => setBloodFrenzy(e.target.checked)} />{l('嗜血：该生物当前未满生命，近战命中取优势', 'Blood Frenzy: this creature is below full HP; melee attacks have advantage')}</label>}
    {conditions.has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={e => setNotCharmer(e.target.checked)} />{l('目标并未魅惑我', 'This target is not charming me')}</label>}
    {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fearVisible} onChange={e => setFearVisible(e.target.checked)} />{l('恐惧来源在视线内', 'The source of fear is visible')}</label>}
    {sequence && <div className="divide-y divide-[#d6d0c7] rounded border border-[#c9c2b8] p-2" data-testid="natural-sequence"><strong>{l('当前多重攻击', 'Current Multiattack')}</strong>{sequence.strikes.map((strike, index) => { const action = shape.form.actions.find(action => action.id === strike.actionId); return action ? row(action, index) : null; })}</div>}
    <div className="divide-y divide-[#d6d0c7]">{shape.form.actions.filter(action => !sequence?.strikes.some(s => !s.damageId) || effectiveSource === 'reaction' || effectiveSource === 'rampage' || action.attackBonus === undefined).map(action => row(action))}</div>
    {attached && <p>{l('已附着目标；先结算回合开始失血，或花 5 尺移动脱离后再攻击。', 'Attached to a target; resolve turn-start blood loss or spend 5 ft. of movement to detach before attacking.')}</p>}
    <DruidEnvironment character={character} zh={zh} busy={busy} onAction={onAction} />
    {shape.form.id === 'fire-elemental' && <DruidFireForm character={character} zh={zh} busy={busy} onAction={onAction} />}
    {record && <><RollResult record={record} zh={zh}/><p role="status">{zh ? combat.classState.events.find(e=>e.id===record.id)?.summary : combat.classState.events.find(e=>e.id===record.id)?.summaryEn}</p></>}
    {resolution.error && <p role="alert">{l('掷骰未保存。检查目标、实体骰颗数及形态是否仍有效。', 'Roll was not saved. Check the target, physical dice count and current form.')}</p>}
  </div>;
}

