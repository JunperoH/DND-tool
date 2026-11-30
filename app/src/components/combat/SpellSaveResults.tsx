import {GreaseSelfControls} from './GreaseSelfControls';
import {selfConfusionActive} from '../../../shared/self-confusion';
import {ConfusionTurns} from './ConfusionTurns';
import {houndSaveDisadvantage} from '../../../shared/hound-state';
import { glamourSaveDisadvantage } from '../../../shared/bard-glamour';
import { spellPoolName } from '../../../shared/spell-slots';
import { useState, type ReactNode } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { isSpellAreaActive } from '../../../shared/spell-cast-state';
import { keepRealityBreakOpen } from '../../../shared/spell-reality-break';
import { nathairControls, nathairDirectionReceipt, nathairMischiefId } from '../../../shared/spell-nathair-mischief';
import { glyphSaveTarget } from '../../../shared/spell-glyph-state';
import { spellTargetSaveMode } from '../../../shared/spell-saves';
import { recordedSpellSaveDamageRule, repeatedSpellSaveIssue, spellSaveDamageGroupSchema, type SpellSaveSession, type SpellTargetSave } from '../../../shared/spell-save-state';
import { availableSaveTriggers, spellSaveAbilities, spellSaveTriggerReceipt } from '../../../shared/spell-save-triggers';
import { spellDamageMatchesSave, type SpellDamageRoll } from '../../../shared/spell-roll-state';
import { damageStagesForSession } from '../../../shared/spell-roll-rules';
import { damageLabels } from '../../../shared/combat-rolls';
import { useCombatResolution } from './useCombatResolution';
import { SpellSymbolArea } from './SpellSymbolControls';
import { VoidEscape } from './VoidEscape';
import { RealityBreakTurn } from './RealityBreakTurn';
import { NathairMischiefArea } from './NathairMischiefArea';
import { symbolEventSchema, symbolEvents } from '../../../shared/spell-symbol';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>; compact?: boolean; inCastWorkspace?: boolean };
const abilityNames = { str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力' };
function damageGroups(roll?: SpellDamageRoll) {
  const totals = new Map<string, number>();
  for (const part of roll?.parts ?? []) totals.set(part.type, (totals.get(part.type) ?? 0) + part.total);
  const groups = roll ? [...totals].map(([type, amount]) => ({ type, amount: String(amount) })) : [{ type: '', amount: '' }];
  return groups.map(group => ({ ...group, resistant: false, vulnerable: false, immune: false }));
}
function DamageInput({ session, index, save, ...props }: Props & { session: SpellSaveSession; index: number; save: SpellTargetSave }) {
  const { zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(props.character, busy, props.onAction);
  const [mode, setMode] = useState<'base' | 'final'>('base'), [confirmed, setConfirmed] = useState(false);
  const damageRule = recordedSpellSaveDamageRule(session, save);
  const special = !damageRule || damageRule.requiresFinal || (save.result === 'passed' && damageRule.success === 'other');
  const rollSession = readCombatState(props.character.combat_state_json).classState.spellRolls.find(entry => entry.cast.id === session.cast.id);
  const target = session.targets[index];
  const staged = !!session.cast.glyphRuneType || !!save.prismatic || !!save.symbolEvent || save.trigger === 'break-rift' || !!rollSession && damageStagesForSession(props.character, rollSession, session).some(stage =>
    stage.save?.ability === save.ability && (!save.trigger || !stage.save.trigger || stage.save.trigger === save.trigger));
  const availableRolls = rollSession?.instances.flatMap((entry, i) => entry.damage && (entry.damage.stage || !special) &&
    (!save.prismatic || entry.damage.stage?.prismatic) &&
    (!save.symbolEvent || entry.damage.stage?.symbolEvent === save.symbolEvent) &&
    spellDamageMatchesSave(entry.damage, save, target.name) &&
    (!entry.damage.stage || !target.saves.some(other => other.id !== save.id && other.damage?.sourceRoll?.id === entry.damage?.id)) &&
    (!session.cast.twinTargets || rollSession.profile.kind === 'save' || entry.target === target.name) ? [{ ...entry.damage, index: i }] : []) ?? [];
  const initialSource = availableRolls.length === 1 && (rollSession?.profile.kind === 'save' || availableRolls[0].stage) ? availableRolls[0] : undefined;
  const [sourceRoll, setSourceRoll] = useState<{ id: string; revision: number } | undefined>(() => initialSource && { id: initialSource.id, revision: initialSource.revision });
  const [groups, setGroups] = useState(() => damageGroups(initialSource));
  const currentSource = availableRolls.find((entry) => entry.id === sourceRoll?.id);
  const sourceCurrent = !sourceRoll || currentSource?.revision === sourceRoll.revision;
  function chooseSource(id: string) {
    const roll = availableRolls.find((entry) => entry.id === id);
    setSourceRoll(roll ? { id: roll.id, revision: roll.revision } : undefined);
    setConfirmed(false);
    if (roll) {
      setGroups(damageGroups(roll));
      setMode('base');
    }
  }
  const effectiveMode = sourceRoll ? 'base' : special ? 'final' : mode;
  const success = currentSource?.stage?.save?.success ?? damageRule?.success;
  const parsed = groups.map((group) => spellSaveDamageGroupSchema.safeParse({ ...group, amount: group.amount.trim() ? Number(group.amount) : NaN,
    resistant: effectiveMode === 'base' && group.resistant, vulnerable: effectiveMode === 'base' && group.vulnerable, immune: effectiveMode === 'base' && group.immune }));
  const ready = confirmed && sourceCurrent && (!staged || !!sourceRoll) && parsed.every((group) => group.success) && new Set(groups.map((group) => group.type)).size === groups.length;
  function update(i: number, patch: Partial<typeof groups[number]>) { setGroups((current) => current.map((group, index) => index === i ? { ...group, ...patch } : group)); }
  return <fieldset className="space-y-2 border-t border-border pt-2" disabled={busy} data-testid="spell-save-damage-input">
    <legend>{l('记录本次豁免对应的伤害', 'Record damage for this save')}</legend>
    {availableRolls.length > 0 && <label className="block space-y-1"><span>{l('伤害来源', 'Damage source')}</span><select data-testid="spell-save-damage-source" className={combatInput} value={sourceRoll?.id ?? ''} onChange={(e) => chooseSource(e.target.value)}><option value="">{staged ? l('选择本次阶段伤害', 'Choose the damage for this phase') : l('手动输入伤害', 'Enter damage manually')}</option>{availableRolls.map((roll) => <option key={roll.id} value={roll.id}>{roll.stage ? l(roll.stage.name, roll.stage.nameEn) : l(`本次第 ${roll.index + 1} 组伤害`, `Damage roll ${roll.index + 1} for this cast`)} · {roll.total}</option>)}</select></label>}
    {staged && !sourceRoll && <p>{availableRolls.length ? l('选择对应本次豁免的掷骰结果。', 'Choose the roll for this save.') : l('先在本次施法里掷出对应阶段的伤害。', 'Roll damage for this phase of the cast first.')}</p>}
    {(!staged || sourceRoll) && <>
    {!sourceCurrent && <p role="alert">{l('来源伤害已重掷，请重新选择当前结果。', 'Source damage was rerolled. Select its current result again.')}</p>}
    <label className="block space-y-1"><span>{l('伤害输入方式', 'Damage input')}</span><select className={combatInput} value={effectiveMode} disabled={special || !!sourceRoll} onChange={(e) => setMode(e.target.value as 'base' | 'final')}>
      <option value="base">{l('减免前的伤害', 'Damage before reductions')}</option><option value="final">{l('已处理全部减免的最终伤害', 'Final damage after all reductions')}</option>
    </select></label>
    {session.cast.damageConversion && <p>{l('本次转化', 'Transmuted for this cast')}: {damageLabels[session.cast.damageConversion.from][zh ? 0 : 1]} → {damageLabels[session.cast.damageConversion.to][zh ? 0 : 1]}</p>}
    {groups.map((group, i) => <div className="space-y-2" key={i}>
      <div className="flex flex-wrap gap-2"><label className="min-w-0 flex-1"><span className="sr-only">{l(`伤害类型 ${i + 1}`, `Damage type ${i + 1}`)}</span><select className={combatInput} value={group.type} disabled={!!sourceRoll} onChange={(e) => update(i, { type: e.target.value })}><option value="">{l('选择伤害类型', 'Choose damage type')}</option>{Object.entries(damageLabels).filter(([key]) => key !== 'healing' && (!!sourceRoll || key !== session.cast.damageConversion?.from)).map(([key, label]) => <option key={key} value={key}>{label[zh ? 0 : 1]}</option>)}</select></label>
        <label className="w-24"><span className="sr-only">{l(`伤害数值 ${i + 1}`, `Damage amount ${i + 1}`)}</span><input className={combatInput} type="number" min={0} max={100000} value={group.amount} disabled={!!sourceRoll} onChange={(e) => update(i, { amount: e.target.value })} /></label>
        {!sourceRoll && groups.length > 1 && <button className={combatButton} aria-label={l(`移除伤害 ${i + 1}`, `Remove damage ${i + 1}`)} onClick={() => setGroups((current) => current.filter((_, index) => index !== i))}>×</button>}</div>
      {effectiveMode === 'base' && <div className="flex flex-wrap gap-x-3">{(['resistant', 'vulnerable', 'immune'] as const).map((key, n) => <label className="flex min-h-11 items-center gap-2" key={key}><input className="size-4" type="checkbox" checked={group[key]} onChange={(e) => update(i, { [key]: e.target.checked })} />{(zh ? ['抗性', '易伤', '免疫'] : ['Resistance', 'Vulnerability', 'Immunity'])[n]}</label>)}</div>}
    </div>)}
    <button className={combatButton} disabled={!!sourceRoll || groups.length >= 12} onClick={() => setGroups((current) => [...current, { type: '', amount: '', resistant: false, vulnerable: false, immune: false }])}>{l('添加伤害类型', 'Add damage type')}</button>
    <p>{effectiveMode === 'final' ? l('输入已计入豁免、反射闪避及其他减免的最终值。', 'Enter the final value including the save, Evasion and other reductions.') :
      save.result === 'failed' || success === 'full' ? l('采用本阶段骰组结果，按类型处理抗性、易伤与免疫。', 'Apply resistance, vulnerability and immunity by type to this phase’s roll.') :
      success === 'half' ? l('豁免成功先减半向下取整，再按类型处理抗性、易伤与免疫。', 'Success halves damage first, rounded down; then apply resistance, vulnerability and immunity by type.') : l('此豁免成功不受该次伤害。', 'This save avoids its damage.')}</p>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4 shrink-0" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{l('确认伤害属于本次豁免，输入方式符合目标规则', 'This damage belongs to this save and uses the target’s applicable rules')}</label>
    <button data-testid="spell-save-record-damage" className={combatPrimary} disabled={!ready} onClick={(e) => { if (e.detail < 2 && ready) void resolution.run({ ability: 'spell-save-damage', castId: session.cast.id, index, saveId: save.id, mode: effectiveMode, sourceRoll, groups: parsed.flatMap((group) => group.success ? [group.data] : []), damageUsesThisSave: true }); }}>{l('保存目标伤害', 'Save target damage')}</button>
    {resolution.error && <p role="alert">{l('未保存，请检查输入或刷新重试。', 'Not saved. Check the input or refresh and retry.')}</p>}
    </>}
  </fieldset>;
}
function TargetResult({ session, index, ...props }: Props & { session: SpellSaveSession; index: number }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const target = session.targets[index], last = target.saves.at(-1), resolution = useCombatResolution(character, busy, props.onAction);
  const [next, setNext] = useState(false), [damageOpen, setDamageOpen] = useState(false), [result, setResult] = useState<'roll' | 'passed' | 'failed' | 'immune'>('roll');
  const [advantage, setAdvantage] = useState(false), [disadvantage, setDisadvantage] = useState(false), [bonus, setBonus] = useState('0');
  const [confirmed, setConfirmed] = useState(false), [note, setNote] = useState('');
  const [saveAbility, setSaveAbility] = useState(session.profile.ability);
  const [triggerId, setTriggerId] = useState(''), [triggerConfirmed, setTriggerConfirmed] = useState(false);
  const [symbolEvent, setSymbolEvent] = useState<SpellTargetSave['symbolEvent']>();
  const triggers = availableSaveTriggers(session, index);
  const saveAbilities = session.cast.symbol ? session.profile.abilities : spellSaveAbilities(session.cast.spellId, session.profile.abilities);
  const trigger = session.cast.symbol ? triggers[0] : triggers.find(phase => phase.id === triggerId);
  const displayLanguage = zh ? 0 : 1;
  const triggerReceipt = last && spellSaveTriggerReceipt(session, last);
  const combat=readCombatState(character.combat_state_json),repeatIssue=repeatedSpellSaveIssue(session,index,combat);
  const turn = combat.classState.turn;
  const majestyDisadvantage = glamourSaveDisadvantage(combat, target.name);
  const houndDisadvantage = houndSaveDisadvantage(combat, target.name);
  const required = spellTargetSaveMode(session, index, turn, advantage, disadvantage, houndDisadvantage || majestyDisadvantage);
  const auto = required.metamagic === 'careful' && result !== 'immune';
  const validBonus = bonus.trim() !== '' && Number.isInteger(Number(bonus)) && Math.abs(Number(bonus)) <= 100;
  const twinAttack = session.cast.twinTargets && readCombatState(character.combat_state_json).classState.spellRolls.find(entry => entry.cast.id === session.cast.id && entry.profile.kind === 'attack');
  const attackPending = twinAttack && !['hit', 'critical'].includes(twinAttack.instances[index]?.outcome);
  const ready = !attackPending && (!session.cast.symbol || !!symbolEvent) && (!triggers.length || !!trigger && triggerConfirmed) &&
    (auto ? result !== 'failed' : result === 'immune' || (result === 'roll' ? validBonus : required.mode === 'normal' || confirmed));
  const areaEnded = ['ravenous-void', 'reality-break'].includes(session.cast.spellId) && repeatIssue === 'area-ended';
  const glyphEnded = session.glyphEffectEnded && session.cast.glyphRelease?.placement && session.cast.spellId !== nathairMischiefId && !triggers.some(phase => phase.id === 'break-rift');
  const showForm = !areaEnded && !glyphEnded && (!session.symbolArea || session.symbolArea.phase === 'active') && ((!last && repeatIssue!=='grease-trigger-needed' && repeatIssue!=='grease-position-needed' && repeatIssue !== 'nathair-pulse-needed') || (!!last && last.applied && next && !repeatIssue));
  const quickMode = spellTargetSaveMode(session, index, turn, false, false, houndDisadvantage || majestyDisadvantage);
  const quickVerdict = props.compact && !last && !attackPending && !triggers.length && saveAbilities.length === 1 &&
    quickMode.mode === 'normal' && !quickMode.metamagic;
  const SaveOptions = quickVerdict ? 'details' : 'div';
  const ResultDetails = props.compact ? 'details' : 'div';
  const damageRule = last && recordedSpellSaveDamageRule(session, last);
  const avoidedDamage = last?.result === 'passed' && damageRule?.success === 'none' && !damageRule.requiresFinal;
  const canRecordDamage = last && !last.applied && damageRule && last.result !== 'immune' && !last.damage && !avoidedDamage;
  const resultName = (value: SpellTargetSave['result']) => value === 'passed' ? l('豁免成功', 'Save passed') : value === 'failed' ? l('豁免失败', 'Save failed') : l('不受影响', 'Unaffected');
  return <div className="space-y-2 border-t border-border pt-3" data-testid={`spell-save-target-${index}`}>
    {session.cast.surgeSaveId&&<p data-testid="surge-save-disadvantage">{l('狂野浪涌：本次法术的豁免具有劣势，与优势相消。','Wild Surge: saves against this spell have disadvantage; advantage cancels it.')}</p>}
    {houndDisadvantage && <p>{l('凶兆猎犬在该目标5尺内：本次豁免具有劣势，优势与劣势相抵。','A hound is within 5 ft of this target: saving throw disadvantage; advantage cancels it.')}</p>}
    {majestyDisadvantage && <p>{l('绝对统御使该目标本回合对你法术的豁免具有劣势。', 'Unbreakable Majesty imposes disadvantage on this target’s saves against your spells this turn.')}</p>}
    {target.surgeVisual&&<p data-testid="spell-target-visual-evidence">{l('施法时已确认云雾区域数：','Fog areas confirmed when cast: ')}{target.surgeVisual.fog.length}</p>}
    {target.surgeSightSourceId&&<p data-testid="spell-target-sight-source">{l('施法时通过浪涌视力看见此隐形目标。','This invisible target was seen using surge sight when the spell was cast.')}</p>}
    <p className="font-semibold">{target.name}{target.metamagic === 'careful' ? ` · ${l('谨慎', 'Careful')}` : target.metamagic === 'heightened' ? ` · ${l('升阶', 'Heightened')}` : ''}</p>
    {session.cast.spellId === 'reality-break' && <RealityBreakTurn key={target.realityBreak?.id ?? 'initial'} session={session} index={index} {...props} />}
    {last && <div className="space-y-2" data-testid="spell-target-last-save"><p>{l(`第 ${last.number} 次`, `Save ${last.number}`)} · {resultName(last.result)}{last.total !== null ? ` · ${last.total} / DC ${session.profile.dc}` : ''}{last.metamagic === 'careful' ? ` · ${l('自动成功', 'Automatic success')}` : ''}</p>
      {triggerReceipt && <p>{triggerReceipt.label[displayLanguage]} · {zh ? abilityNames[last.ability] : last.ability.toUpperCase()}</p>}
      {triggerReceipt?.count && <p>{l(`成功 ${triggerReceipt.count.passed}/3 · 失败 ${triggerReceipt.count.failed}/3`, `Passed ${triggerReceipt.count.passed}/3 · Failed ${triggerReceipt.count.failed}/3`)}</p>}
      {triggerReceipt?.effect && <p>{triggerReceipt.effect[displayLanguage]}</p>}
      {triggerReceipt?.event && <p>{triggerReceipt.event[displayLanguage]}</p>}
      {triggerReceipt?.direction && <p>{l('随机移动', 'Random movement')} · d8 = {triggerReceipt.direction.face} · {triggerReceipt.direction.label[displayLanguage]}</p>}
      {triggerReceipt?.rays && <div data-testid="prismatic-rays" className="space-y-1">
        <p>d8 · {triggerReceipt.rays.dice.join(' → ')} · {triggerReceipt.rays.colors.map(color => color[displayLanguage]).join(' + ')}</p>
        {triggerReceipt.rays.effects.map(effect => <p key={effect[1]}>{effect[displayLanguage]}</p>)}
      </div>}
      {last.dice.length > 0 && <p>d20: {last.dice.join(', ')} · {l('加值', 'Bonus')} {last.bonus} · {last.mode === 'normal' ? l('普通', 'Normal') : last.mode === 'advantage' ? l('优势', 'Advantage') : l('劣势', 'Disadvantage')}</p>}
      {last.damage && <p data-testid="spell-target-damage">{l('目标伤害', 'Target damage')}: <strong>{last.damage.total}</strong> · {last.damage.groups.map((group) => `${damageLabels[group.type][zh ? 0 : 1]} ${group.total}`).join(' + ')}</p>}
      {avoidedDamage && !last.damage && <p>{l('本次豁免成功，目标不受伤害。', 'The target takes no damage on this save.')}</p>}
      {!!last.houndIds?.length&&<p>{l('此次豁免受到凶兆猎犬劣势影响。','Hound of Ill Omen imposed disadvantage on this save.')}</p>}
      {last.note && <p>{last.note}</p>}
      {canRecordDamage && <button className={combatButton} data-testid="spell-save-open-damage" disabled={busy} aria-expanded={damageOpen} onClick={() => setDamageOpen(!damageOpen)}>{l('记录对应伤害', 'Record damage for this save')}</button>}
      {canRecordDamage && damageOpen && <DamageInput {...props} session={session} index={index} save={last} />}
      {!last.applied && <ResultDetails className="space-y-2">
        {props.compact && <summary className="v3-disclosure">{l('目标效果与备注', 'Target effects & notes')}</summary>}
        <label className="block space-y-1"><span>{l('目标效果备注', 'Target effect note')}</span><input className={combatInput} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {last.prismatic && canRecordDamage && <p>{l('先掷出该目标的光束伤害并登记结果。', 'Roll and record this target’s ray damage first.')}</p>}
        {last.symbolEvent && canRecordDamage && <p>{l('先掷出本次徽记伤害并登记结果。', 'Roll and record the damage for this Symbol event first.')}</p>}
        <button className={combatButton} data-testid="spell-save-mark-applied" disabled={busy || !!((last.prismatic || last.symbolEvent || session.cast.glyphRuneType || last.trigger === 'break-rift') && canRecordDamage)} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-save-applied', castId: session.cast.id, index, saveId: last.id, note }); }}>{l('标记目标卡已处理', 'Mark applied on target sheet')}</button>
      </ResultDetails>}
      {last.applied && <p>{l('已在目标卡处理', 'Applied on target sheet')}</p>}
    </div>}
    {last?.greaseTrigger&&<p data-testid="grease-save-trigger">{l('本次触发','This trigger')}: {last.greaseTrigger==='appeared'?l('区域出现','Area appeared'):last.greaseTrigger==='entered'?l('进入区域','Entered area'):l('本人回合结束','Own turn ended')}</p>}
    {(repeatIssue==='grease-trigger-needed'||repeatIssue==='grease-position-needed')&&<p data-testid="grease-save-wait">{l('没有新的本人豁免触发；请先核对当前位置，实际进入区域或在区域内结束本人回合。','No new self save is due. Verify current position, actually enter the area, or end your turn inside.')}</p>}
    {last?.selfConsequence&&<p data-testid="spell-save-self-prone">{last.selfConsequence==='prone'?l('本卡已自动记录倒地；之后成功豁免或区域结束不会自动起身。','Prone was recorded on this sheet; a later successful save or the area ending does not stand you up.'):last.selfConsequence==='already-prone'?l('本人已经倒地，未重复添加状态。','You were already prone; no duplicate condition was added.'):l('当前形态免疫倒地，未添加状态。','Your current form is immune to prone; no condition was added.')}</p>}
    {last?.applied && !next && !repeatIssue && <button className={combatButton} disabled={busy} onClick={() => { setNext(true); setDamageOpen(false); setNote(''); }}>{l('目标需要再次豁免', 'Target needs another save')}</button>}
    {last&&repeatIssue==='self-turn-save'&&<p data-testid="spell-save-turn-wait">{l('本人每次回合结束后可再豁免一次；先结束自己的回合。','You may repeat this save once after each of your turns ends. End your own turn first.')}</p>}
    {last&&repeatIssue==='target-ended'&&<p data-testid="spell-save-effect-ended">{l(`${session.cast.name}对该目标的效果已结束。`,`${session.cast.nameEn} has ended for this target.`)}</p>}
    {(last || session.cast.glyphRelease?.placement || areaEnded)&&repeatIssue==='area-ended'&&<p data-testid="spell-save-effect-ended">{l('法术效果已结束，已有豁免结果仍可结算。','The spell effect has ended. Existing saves can still be settled.')}</p>}
    {attackPending && <p>{l('先在本次施法掷骰中确认该目标被命中。', 'Confirm this target was hit in the cast rolls first.')}</p>}
    {showForm && quickVerdict && <div className="flex flex-wrap gap-2">
      {(['passed', 'failed'] as const).map(verdict => <button type="button" className={combatButton} key={verdict}
        data-testid={`quick-target-save-${verdict}`} disabled={busy} onClick={event => {
          if (event.detail < 2) void resolution.run({
            ability: 'spell-target-save', castId: session.cast.id, index, number: 1, saveAbility: session.profile.ability, result: verdict,
          });
        }}>{verdict === 'passed' ? l('判成功', 'Mark passed') : l('判失败', 'Mark failed')}</button>)}
    </div>}
    {showForm && <SaveOptions>
      {quickVerdict && <summary className="v3-disclosure">{l('掷骰或更多选项', 'Roll or more options')}</summary>}
      <fieldset className="space-y-2" disabled={busy} data-testid="spell-target-save-form">
      <legend>{l('处理目标豁免', 'Resolve target save')} · DC {session.profile.dc}</legend>
      {session.cast.symbol ? <>
        <label className="block space-y-1"><span>{l('触发目标豁免的事件', 'What triggered the target save?')}</span>
          <select className={combatInput} value={symbolEvent ?? ''} onChange={e => {setSymbolEvent(symbolEventSchema.safeParse(e.target.value).data); setTriggerConfirmed(false);}}>
            <option value="">{l('选择已发生的事件', 'Choose the event that occurred')}</option>
            {Object.entries(symbolEvents).filter(([id]) => id !== 'activation' || !last).map(([id, label]) => <option key={id} value={id}>{label[displayLanguage]}</option>)}
          </select>
        </label>
        {symbolEvent && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={triggerConfirmed} onChange={e => setTriggerConfirmed(e.target.checked)}/>{l('确认该触发已发生', 'Confirm this trigger occurred')}</label>}
      </> : triggers.length > 0 ? <>
        <label className="block space-y-1"><span>{l('豁免触发条件', 'Saving throw trigger')}</span>
          <select data-testid="spell-save-trigger" className={combatInput} value={trigger?.id ?? ''} onChange={e => {setTriggerId(e.target.value); setTriggerConfirmed(false);}}>
            <option value="">{l('选择已发生的触发', 'Choose the trigger that occurred')}</option>
            {triggers.map(phase => <option key={phase.id} value={phase.id}>{phase.label[displayLanguage]} · {zh ? abilityNames[phase.ability] : phase.ability.toUpperCase()}</option>)}
          </select>
        </label>
        {trigger && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={triggerConfirmed} onChange={e => setTriggerConfirmed(e.target.checked)}/>{l('确认该触发已发生', 'Confirm this trigger occurred')}</label>}
      </> : <label className="block space-y-1"><span>{l('豁免属性', 'Save ability')}</span><select className={combatInput} value={saveAbility} onChange={(e) => setSaveAbility(e.target.value as typeof saveAbility)}>{saveAbilities.map((ability) => <option key={ability} value={ability}>{zh ? abilityNames[ability] : ability.toUpperCase()}</option>)}</select></label>}
      <label className="block space-y-1"><span>{l('豁免处理', 'Save result method')}</span><select className={combatInput} value={result} onChange={(e) => setResult(e.target.value as typeof result)}><option value="roll">{l('掷骰', 'Roll')}</option><option value="passed">{l('目标已豁免成功', 'Target already passed')}</option><option value="failed" disabled={required.metamagic === 'careful'}>{l('目标已豁免失败', 'Target already failed')}</option><option value="immune">{l('目标不受影响，无需豁免', 'Target unaffected; no save')}</option></select></label>
      {auto ? <p>{l('施法当回合的谨慎保护：自动成功，不掷骰。', 'Casting-turn Careful protection: automatic success, no dice.')}</p> : result !== 'immune' && <>
        <div className="flex flex-wrap gap-x-4"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={advantage} onChange={(e) => setAdvantage(e.target.checked)} />{l('目标另有优势', 'Target has advantage')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={disadvantage} onChange={(e) => setDisadvantage(e.target.checked)} />{l('目标另有劣势', 'Target has other disadvantage')}</label></div>
        <p data-testid="spell-save-required-mode">{required.metamagic === 'heightened' ? l('首次豁免升阶 · ', 'First-save Heightened · ') : ''}{required.mode === 'normal' ? l('普通，1d20', 'Normal, 1d20') : required.mode === 'advantage' ? l('优势，2d20 取高', 'Advantage, highest of 2d20') : l('劣势，2d20 取低', 'Disadvantage, lowest of 2d20')}</p>
        {result === 'roll' ? <><label className="block space-y-1"><span>{l('目标豁免加值', 'Target save modifier')}</span><input className={combatInput} type="number" min={-100} max={100} value={bonus} onChange={(e) => setBonus(e.target.value)} /></label>

        </> : required.mode !== 'normal' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{l('目标已按上方优势／劣势要求完成豁免', 'The target used the required advantage or disadvantage')}</label>}
      </>}
      <button className={combatPrimary} data-testid="spell-save-submit" disabled={!ready} onClick={(e) => { if (e.detail < 2 && ready) void resolution.run({ ability: 'spell-target-save', castId: session.cast.id, index, number: (last?.number ?? 0) + 1, saveAbility: trigger?.ability ?? saveAbility,
        ...(trigger ? {trigger: trigger.id, triggerConfirmed} : {}), areaPulse: session.nathairPulse?.number, symbolEvent, result: auto ? 'passed' : result, advantage, disadvantage, bonus: result === 'roll' && !auto ? Number(bonus) : 0, resolvedWithRequiredMode: confirmed }).then((saved) => { if (saved) { setNext(false); setDamageOpen(false); setNote(''); setTriggerId(''); setTriggerConfirmed(false); setSymbolEvent(undefined); } }); }}>{l('结算目标豁免', 'Resolve target save')}</button>
      </fieldset>
    </SaveOptions>}
    {session.cast.spellId==='confusion'&&<ConfusionTurns session={session} index={index} {...props}/>}
    {session.cast.spellId === 'ravenous-void' && <VoidEscape key={target.voidEscape?.attempt ?? 0} session={session} index={index} {...props} />}
    {target.saves.length > 1 && <details><summary className="min-h-11 cursor-pointer py-3">{l('先前豁免记录', 'Earlier saves')}</summary>{target.saves.slice(0, -1).map((save) => {
      const direction = nathairDirectionReceipt(save);
      return <p key={save.id}>#{save.number} · {resultName(save.result)}{save.damage ? ` · ${save.damage.total}` : ''}
        {direction && ` · d8 = ${direction.face} · ${direction.label[displayLanguage]}`}{save.note ? ` · ${save.note}` : ''}</p>;
    })}</details>}
    {resolution.error && <p role="alert">{l('未结算，请检查输入或刷新后重试。', 'Not resolved. Check the input or refresh and retry.')}</p>}
  </div>;
}
function SessionResult({ session, damageRolls, ...props }: Props & { session: SpellSaveSession; damageRolls?: ReactNode }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en, resolution = useCombatResolution(character, busy, props.onAction);
  const [name, setName] = useState(''), [eligible, setEligible] = useState(false);
  const symbolPending = !!session.symbolArea && (session.symbolArea.phase !== 'ended' || session.targets.some(target => target.saves.some(save => !save.applied)));
  const state = readCombatState(character.combat_state_json);
  const nathair = nathairControls(session, state);
  const saveAbility = nathair ? nathair.effect?.ability : session.profile.ability;
  const selfArea=state.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease');
  const canAddTarget = !nathair && session.cast.spellId !== 'reality-break' && !session.cast.twinTargets && !session.cast.glyphRuneType && !glyphSaveTarget(session.cast) &&
    !session.glyphEffectEnded && (!session.symbolArea || session.symbolArea.phase === 'active') &&
    (session.cast.spellId !== 'ravenous-void' || isSpellAreaActive(session, state));
  const targetResults: ReactNode[] = session.targets.map((target, index) =>
    (!nathair || target.saves.length || nathair.pulse && target.nathairPulseNumber === nathair.pulse.number) &&
      <TargetResult key={index} {...props} session={session} index={index} />);
  if (damageRolls) {
    let damageTarget = -1, latestSave = '';
    session.targets.forEach((target, index) => {
      const save = target.saves.at(-1);
      const rule = save && recordedSpellSaveDamageRule(session, save);
      if (save && rule && !rule.requiresFinal && (save.result === 'failed' || (save.result === 'passed' && rule.success === 'half')) && save.at >= latestSave) {
        damageTarget = index;
        latestSave = save.at;
      }
    });
    targetResults.splice(damageTarget + 1, 0, <div key="shared-damage" data-testid="spell-shared-damage">{damageRolls}</div>);
  }
  return <section className={props.compact ? 'space-y-2 text-sm [overflow-wrap:anywhere]' : 'space-y-3 rounded-md border border-success-edge bg-success-surface p-3 text-sm [overflow-wrap:anywhere]'} data-testid="spell-save-session" data-cast-id={session.cast.id}>
    <SpellSymbolArea session={session} {...props} />
    {session.cast.surgeCasting&&<p data-testid="surge-spell-source">{l(`狂野浪涌：${session.cast.castLevel}环${session.cast.name}，${session.cast.effective.range}；免法术位，禁止超魔。请在自身及其他目标卡落实结果。`,`Wild Magic Surge: level-${session.cast.castLevel} ${session.cast.nameEn}, ${session.cast.effective.range}; no slot or Metamagic. Apply results to yourself and other target sheets.`)}</p>}
    {props.compact || props.inCastWorkspace ? saveAbility && <h4 className="font-semibold">{l('目标豁免', 'Target saves')} · {zh ? abilityNames[saveAbility] : saveAbility.toUpperCase()} DC {session.profile.dc}</h4> : <>
      <h4 className="font-semibold">{zh ? session.cast.name : session.cast.nameEn} · {l('目标豁免', 'Target saves')}</h4>
      <p className="text-xs text-muted-foreground">{l(`施放于回合 ${session.cast.turn}`, `Cast on turn ${session.cast.turn}`)} · <time dateTime={session.cast.at}>{new Date(session.cast.at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time></p>
      <p>{l(`施放环级 ${session.cast.castLevel} · DC ${session.profile.dc}`, `Cast level ${session.cast.castLevel} · DC ${session.profile.dc}`)}{session.cast.pool && ` · ${spellPoolName(session.cast.pool, zh)}`}{session.cast.sorceryPoints > 0 && l(` · 已消耗 ${session.cast.sorceryPoints} 术法点`, ` · ${session.cast.sorceryPoints} sorcery points spent`)}</p>
      <p>{l('施法费用已结算；这里记录目标结果，请在对应目标卡落实。', 'Casting costs are paid. Record target results here and apply them on the target’s sheet.')}</p>
    </>}
    {selfArea&&<GreaseSelfControls character={character} session={session} zh={zh} busy={busy} onAction={props.onAction}/>}
    {selfArea&&selfArea.seconds>0&&!selfArea.ending&&typeof selfArea.selfTargetIndex!=='number'&&<button data-testid="grease-add-self" className={combatButton} disabled={busy||session.targets.length>=40} onClick={()=>void resolution.run({ability:'spell-save-add-target',castId:session.cast.id,name:character.name,selfTarget:true,eligibleTarget:true})}>{l('本人进入区域：添加本人豁免','I entered the area: add my save')}</button>}
    {nathair && <NathairMischiefArea key={nathair.pulse?.number ?? 0} {...props} castId={session.cast.id} flow={nathair} />}
    {targetResults}
    <div className="flex flex-wrap gap-x-4">{canAddTarget && <details className="open:basis-full"><summary className="min-h-11 cursor-pointer py-3">{l('添加其他受影响目标', 'Add another affected target')}</summary><div className="space-y-2"><input className={combatInput} aria-label={l('新目标姓名', 'New target name')} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={eligible} onChange={(e) => setEligible(e.target.checked)} />{l('目标符合本次法术条件，不追加超魔', 'Target is eligible; no additional Metamagic')}</label><button className={combatButton} disabled={busy || !name.trim() || !eligible || session.targets.length >= 40} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-save-add-target', castId: session.cast.id, name: name.trim(), eligibleTarget: true }).then((saved) => { if (saved) { setName(''); setEligible(false); } }); }}>{l('添加目标记录', 'Add target record')}</button></div></details>}
    {!props.compact && !props.inCastWorkspace && <details className="open:basis-full"><summary className="min-h-11 cursor-pointer py-3">{l('本次施法规则', 'Rules for this cast')}</summary><p className="whitespace-pre-wrap">{zh ? session.profile.rules : session.profile.rulesEn}</p></details>}</div>
    {selfArea&&typeof selfArea.selfTargetIndex==='number'&&selfArea.seconds>0&&!selfArea.ending&&<p>{l('区域持续期间保留本人目标记录，用于进入区域或回合结束时的豁免。','Keep your target record while the area lasts for saves on entry or ending your turn there.')}</p>}
    {!props.compact && <button className={combatButton} disabled={busy || symbolPending || nathair?.canClose === false || keepRealityBreakOpen(session, state) || selfConfusionActive(state,session.cast.id)||!!(selfArea&&typeof selfArea.selfTargetIndex==='number'&&selfArea.seconds>0&&!selfArea.ending)} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'close-spell-saves', castId: session.cast.id, resolvedOrCancelled: true }); }}>{l('关闭本次目标记录', 'Close target record')}</button>}
    {resolution.error && <p role="alert">{l('未保存，请刷新后重试。', 'Not saved; refresh and retry.')}</p>}
  </section>;
}
export function SpellSaveResults({ castId, spellId, orphanOnly, damageRolls, ...props }: Props & { castId?: string; spellId?: string; orphanOnly?: boolean; damageRolls?: ReactNode }) {
  const sessions = readCombatState(props.character.combat_state_json).classState.spellSaves.filter((session) => !session.ward &&
    (castId ? session.cast.id === castId : orphanOnly
      ? !props.character.spells.some((spell) => spell.spell_id === session.cast.spellId) : session.cast.spellId === spellId));
  if (!sessions.length) return null;
  return <div className="space-y-3" data-testid="spell-save-results">{[...sessions].reverse().map((session) => <SessionResult key={session.cast.id} {...props} session={session} damageRolls={session.cast.id === castId ? damageRolls : undefined} />)}</div>;
}
