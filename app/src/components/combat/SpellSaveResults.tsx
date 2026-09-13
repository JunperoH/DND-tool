import {GreaseSelfControls} from './GreaseSelfControls';
import {selfConfusionActive} from '../../../shared/self-confusion';
import {ConfusionTurns} from './ConfusionTurns';
import {houndSaveDisadvantage} from '../../../shared/hound-state';
import { spellPoolName } from '../../../shared/spell-slots';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { spellTargetSaveMode } from '../../../shared/spell-saves';
import { repeatedSpellSaveIssue, spellSaveDamageRule, spellSaveDamageGroupSchema, type SpellSaveSession, type SpellTargetSave } from '../../../shared/spell-save-state';
import { damageLabels } from '../../../shared/combat-rolls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const abilityNames = { str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力' };
function DamageInput({ session, index, save, ...props }: Props & { session: SpellSaveSession; index: number; save: SpellTargetSave }) {
  const { zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(props.character, busy, props.onAction);
  const [mode, setMode] = useState<'base' | 'final'>('base'), [confirmed, setConfirmed] = useState(false);
  const [groups, setGroups] = useState([{ type: '', amount: '', resistant: false, vulnerable: false, immune: false }]);
  const damageRule = spellSaveDamageRule(session.profile, save.ability);
  const special = !damageRule || damageRule.requiresFinal || (save.result === 'passed' && damageRule.success === 'other');
  const rollSession = readCombatState(props.character.combat_state_json).classState.spellRolls.find(entry => entry.cast.id === session.cast.id);
  const availableRolls = rollSession?.instances.flatMap((entry, i) => entry.damage && (!session.cast.twinTargets || rollSession.profile.kind === 'save' || entry.target === session.targets[index].name) ? [{ ...entry.damage, index: i }] : []) ?? [];
  const [sourceRoll, setSourceRoll] = useState<{ id: string; revision: number }>();
  const currentSource = availableRolls.find((entry) => entry.id === sourceRoll?.id);
  const sourceCurrent = !sourceRoll || currentSource?.revision === sourceRoll.revision;
  function chooseSource(id: string) {
    const roll = availableRolls.find((entry) => entry.id === id);
    setSourceRoll(roll ? { id: roll.id, revision: roll.revision } : undefined);
    setConfirmed(false);
    if (roll) {
      const amounts = new Map<string, number>(); roll.parts.forEach((part) => amounts.set(part.type, (amounts.get(part.type) ?? 0) + part.total));
      setGroups([...amounts].map(([type, amount]) => ({ type, amount: String(amount), resistant: false, vulnerable: false, immune: false })));
      setMode('base');
    }
  }
  const effectiveMode = special ? 'final' : sourceRoll ? 'base' : mode;
  const parsed = groups.map((group) => spellSaveDamageGroupSchema.safeParse({ ...group, amount: group.amount.trim() ? Number(group.amount) : NaN,
    resistant: effectiveMode === 'base' && group.resistant, vulnerable: effectiveMode === 'base' && group.vulnerable, immune: effectiveMode === 'base' && group.immune }));
  const ready = confirmed && sourceCurrent && parsed.every((group) => group.success) && new Set(groups.map((group) => group.type)).size === groups.length;
  function update(i: number, patch: Partial<typeof groups[number]>) { setGroups((current) => current.map((group, index) => index === i ? { ...group, ...patch } : group)); }
  return <fieldset className="space-y-2 border-t border-[#d6d0c7] pt-2" disabled={busy} data-testid="spell-save-damage-input">
    <legend>{l('记录本次豁免对应的伤害', 'Record damage for this save')}</legend>
    {!special && availableRolls.length > 0 && <label className="block space-y-1"><span>{l('伤害来源', 'Damage source')}</span><select className={combatInput} value={sourceRoll?.id ?? ''} onChange={(e) => chooseSource(e.target.value)}><option value="">{l('手动输入伤害', 'Enter damage manually')}</option>{availableRolls.map((roll) => <option key={roll.id} value={roll.id}>{l(`本次第 ${roll.index + 1} 组伤害`, `Damage roll ${roll.index + 1} for this cast`)} · {roll.total}</option>)}</select></label>}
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
    <p>{effectiveMode === 'base' ? save.result === 'passed' ? damageRule?.success === 'half' ? l('豁免成功先减半向下取整，再按类型处理抗性、易伤与免疫。', 'Success halves damage first, rounded down; then apply resistance, vulnerability and immunity by type.') : l('此豁免成功不受该次伤害；其他独立伤害请用最终伤害记录。', 'This save avoids its damage. Use final damage for separate damage effects.') : l('豁免失败，按类型处理抗性、易伤与免疫。', 'The save failed; apply resistance, vulnerability and immunity by type.') : l('包括豁免、反射闪避及其他减免的最终值，不再自动减免。', 'Enter the final value including the save, Evasion and other reductions; no further reduction is applied.')}</p>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4 shrink-0" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{l('确认伤害属于本次豁免，输入方式符合目标规则', 'This damage belongs to this save and uses the target’s applicable rules')}</label>
    <button data-testid="spell-save-record-damage" className={combatPrimary} disabled={!ready} onClick={(e) => { if (e.detail < 2 && ready) void resolution.run({ ability: 'spell-save-damage', castId: session.cast.id, index, saveId: save.id, mode: effectiveMode, sourceRoll, groups: parsed.flatMap((group) => group.success ? [group.data] : []), damageUsesThisSave: true }); }}>{l('保存目标伤害', 'Save target damage')}</button>
    {resolution.error && <p role="alert">{l('未保存，请检查输入或刷新重试。', 'Not saved. Check the input or refresh and retry.')}</p>}
  </fieldset>;
}
function TargetResult({ session, index, ...props }: Props & { session: SpellSaveSession; index: number }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const target = session.targets[index], last = target.saves.at(-1), resolution = useCombatResolution(character, busy, props.onAction);
  const [next, setNext] = useState(false), [damageOpen, setDamageOpen] = useState(false), [result, setResult] = useState<'roll' | 'passed' | 'failed' | 'immune'>('roll');
  const [advantage, setAdvantage] = useState(false), [disadvantage, setDisadvantage] = useState(false), [bonus, setBonus] = useState('0');
  const [physical, setPhysical] = useState(false), [diceText, setDiceText] = useState(''), [confirmed, setConfirmed] = useState(false), [note, setNote] = useState('');
  const [saveAbility, setSaveAbility] = useState(session.profile.ability);
  const combat=readCombatState(character.combat_state_json),repeatIssue=repeatedSpellSaveIssue(session,index,combat);
  const turn = combat.classState.turn;
  const required = spellTargetSaveMode(session, index, turn, advantage, disadvantage,houndSaveDisadvantage(readCombatState(character.combat_state_json),target.name)), count = required.mode === 'normal' ? 1 : 2;
  const dice = diceText.trim().split(/[\s,，]+/).map(Number), auto = required.metamagic === 'careful' && result !== 'immune';
  const validDice = !physical || (dice.length === count && dice.every((value) => Number.isInteger(value) && value >= 1 && value <= 20));
  const validBonus = bonus.trim() !== '' && Number.isInteger(Number(bonus)) && Math.abs(Number(bonus)) <= 100;
  const twinAttack = session.cast.twinTargets && readCombatState(character.combat_state_json).classState.spellRolls.find(entry => entry.cast.id === session.cast.id && entry.profile.kind === 'attack');
  const attackPending = twinAttack && !['hit', 'critical'].includes(twinAttack.instances[index]?.outcome);
  const ready = !attackPending && (auto ? result !== 'failed' : result === 'immune' || (result === 'roll' ? validBonus && validDice : required.mode === 'normal' || confirmed));
  const showForm = (!last && repeatIssue!=='grease-trigger-needed' && repeatIssue!=='grease-position-needed') || (!!last && last.applied && next && !repeatIssue);
  const resultName = (value: SpellTargetSave['result']) => value === 'passed' ? l('豁免成功', 'Save passed') : value === 'failed' ? l('豁免失败', 'Save failed') : l('不受影响', 'Unaffected');
  return <div className="space-y-2 border-t border-[#d6d0c7] pt-3" data-testid={`spell-save-target-${index}`}>
    {session.cast.surgeSaveId&&<p data-testid="surge-save-disadvantage">{l('狂野浪涌：本次法术的豁免具有劣势，与优势相消。','Wild Surge: saves against this spell have disadvantage; advantage cancels it.')}</p>}
    {houndSaveDisadvantage(readCombatState(character.combat_state_json),target.name)&&<p>{l('凶兆猎犬在该目标5尺内：本次豁免具有劣势，优势与劣势相抵。','A hound is within 5 ft of this target: saving throw disadvantage; advantage cancels it.')}</p>}
    {target.surgeVisual&&<p data-testid="spell-target-visual-evidence">{l('施法时已确认云雾区域数：','Fog areas confirmed when cast: ')}{target.surgeVisual.fog.length}</p>}
    {target.surgeSightSourceId&&<p data-testid="spell-target-sight-source">{l('施法时通过浪涌视力看见此隐形目标。','This invisible target was seen using surge sight when the spell was cast.')}</p>}
    <p className="font-semibold">{target.name}{target.metamagic === 'careful' ? ` · ${l('谨慎', 'Careful')}` : target.metamagic === 'heightened' ? ` · ${l('升阶', 'Heightened')}` : ''}</p>
    {last && <div className="space-y-2" data-testid="spell-target-last-save"><p>{l(`第 ${last.number} 次`, `Save ${last.number}`)} · {resultName(last.result)}{last.total !== null ? ` · ${last.total} / DC ${session.profile.dc}` : ''}{last.metamagic === 'careful' ? ` · ${l('自动成功', 'Automatic success')}` : ''}</p>
      {last.dice.length > 0 && <p>d20: {last.dice.join(', ')} · {l('加值', 'Bonus')} {last.bonus} · {last.mode === 'normal' ? l('普通', 'Normal') : last.mode === 'advantage' ? l('优势', 'Advantage') : l('劣势', 'Disadvantage')}</p>}
      {last.damage && <p data-testid="spell-target-damage">{l('目标伤害', 'Target damage')}: <strong>{last.damage.total}</strong> · {last.damage.groups.map((group) => `${damageLabels[group.type][zh ? 0 : 1]} ${group.total}`).join(' + ')}</p>}
      {!!last.houndIds?.length&&<p>{l('此次豁免受到凶兆猎犬劣势影响。','Hound of Ill Omen imposed disadvantage on this save.')}</p>}
      {last.note && <p>{last.note}</p>}
      {!last.applied && <>
        {last && spellSaveDamageRule(session.profile, last.ability) && last.result !== 'immune' && !last.damage && <button className={combatButton} data-testid="spell-save-open-damage" disabled={busy} onClick={() => setDamageOpen(!damageOpen)}>{l('记录对应伤害', 'Record damage for this save')}</button>}
        {last && spellSaveDamageRule(session.profile, last.ability) && damageOpen && !last.damage && last.result !== 'immune' && <DamageInput {...props} session={session} index={index} save={last} />}
        <label className="block space-y-1"><span>{l('目标效果备注', 'Target effect note')}</span><input className={combatInput} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className={combatButton} data-testid="spell-save-mark-applied" disabled={busy} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-save-applied', castId: session.cast.id, index, saveId: last.id, note }); }}>{l('标记目标卡已处理', 'Mark applied on target sheet')}</button>
      </>}
      {last.applied && <p>{l('已在目标卡处理', 'Applied on target sheet')}</p>}
    </div>}
    {last?.greaseTrigger&&<p data-testid="grease-save-trigger">{l('本次触发','This trigger')}: {last.greaseTrigger==='appeared'?l('区域出现','Area appeared'):last.greaseTrigger==='entered'?l('进入区域','Entered area'):l('本人回合结束','Own turn ended')}</p>}
    {(repeatIssue==='grease-trigger-needed'||repeatIssue==='grease-position-needed')&&<p data-testid="grease-save-wait">{l('没有新的本人豁免触发；请先核对当前位置，实际进入区域或在区域内结束本人回合。','No new self save is due. Verify current position, actually enter the area, or end your turn inside.')}</p>}
    {last?.selfConsequence&&<p data-testid="spell-save-self-prone">{last.selfConsequence==='prone'?l('本卡已自动记录倒地；之后成功豁免或区域结束不会自动起身。','Prone was recorded on this sheet; a later successful save or the area ending does not stand you up.'):last.selfConsequence==='already-prone'?l('本人已经倒地，未重复添加状态。','You were already prone; no duplicate condition was added.'):l('当前形态免疫倒地，未添加状态。','Your current form is immune to prone; no condition was added.')}</p>}
    {last?.applied && !next && !repeatIssue && <button className={combatButton} disabled={busy} onClick={() => { setNext(true); setDamageOpen(false); setNote(''); }}>{l('目标需要再次豁免', 'Target needs another save')}</button>}
    {last&&repeatIssue==='self-turn-save'&&<p data-testid="spell-save-turn-wait">{l('本人每次回合结束后可再豁免一次；先结束自己的回合。','You may repeat this save once after each of your turns ends. End your own turn first.')}</p>}
    {last&&repeatIssue==='target-ended'&&<p data-testid="spell-save-effect-ended">{l('该目标不再受本次困惑术影响。','This target is no longer affected by this Confusion.')}</p>}
    {last&&repeatIssue==='area-ended'&&<p data-testid="spell-save-effect-ended">{l('本次浪涌法术已结束，不再产生新的后续豁免；已有结果仍可整理。','This surge spell has ended. No new follow-up saves are due; existing results can still be resolved.')}</p>}
    {attackPending && <p>{l('先在本次施法掷骰中确认该目标被命中。', 'Confirm this target was hit in the cast rolls first.')}</p>}
    {showForm && <fieldset className="space-y-2" disabled={busy} data-testid="spell-target-save-form">
      <legend>{l('处理目标豁免', 'Resolve target save')} · DC {session.profile.dc}</legend>
      <label className="block space-y-1"><span>{l('豁免属性', 'Save ability')}</span><select className={combatInput} value={saveAbility} onChange={(e) => setSaveAbility(e.target.value as typeof saveAbility)}>{session.profile.abilities.map((ability) => <option key={ability} value={ability}>{zh ? abilityNames[ability] : ability.toUpperCase()}</option>)}</select></label>
      <label className="block space-y-1"><span>{l('豁免处理', 'Save result method')}</span><select className={combatInput} value={result} onChange={(e) => setResult(e.target.value as typeof result)}><option value="roll">{l('掷骰／录入实体骰', 'Roll / enter physical dice')}</option><option value="passed">{l('目标已豁免成功', 'Target already passed')}</option><option value="failed" disabled={required.metamagic === 'careful'}>{l('目标已豁免失败', 'Target already failed')}</option><option value="immune">{l('目标不受影响，无需豁免', 'Target unaffected; no save')}</option></select></label>
      {auto ? <p>{l('施法当回合的谨慎保护：自动成功，不掷骰。', 'Casting-turn Careful protection: automatic success, no dice.')}</p> : result !== 'immune' && <>
        <div className="flex flex-wrap gap-x-4"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={advantage} onChange={(e) => setAdvantage(e.target.checked)} />{l('目标另有优势', 'Target has advantage')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={disadvantage} onChange={(e) => setDisadvantage(e.target.checked)} />{l('目标另有劣势', 'Target has other disadvantage')}</label></div>
        <p data-testid="spell-save-required-mode">{required.metamagic === 'heightened' ? l('首次豁免升阶 · ', 'First-save Heightened · ') : ''}{required.mode === 'normal' ? l('普通，1d20', 'Normal, 1d20') : required.mode === 'advantage' ? l('优势，2d20 取高', 'Advantage, highest of 2d20') : l('劣势，2d20 取低', 'Disadvantage, lowest of 2d20')}</p>
        {result === 'roll' ? <><label className="block space-y-1"><span>{l('目标豁免加值', 'Target save modifier')}</span><input className={combatInput} type="number" min={-100} max={100} value={bonus} onChange={(e) => setBonus(e.target.value)} /></label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={physical} onChange={(e) => setPhysical(e.target.checked)} />{l('录入实体骰', 'Enter physical dice')}</label>
          {physical && <label className="block space-y-1"><span>{l(`${count} 颗 d20 原始点数`, `${count} raw d20 results`)}</span><input className={combatInput} inputMode="numeric" value={diceText} onChange={(e) => setDiceText(e.target.value)} /></label>}
        </> : required.mode !== 'normal' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{l('目标已按上方优势／劣势要求完成豁免', 'The target used the required advantage or disadvantage')}</label>}
      </>}
      <button className={combatPrimary} data-testid="spell-save-submit" disabled={!ready} onClick={(e) => { if (e.detail < 2 && ready) void resolution.run({ ability: 'spell-target-save', castId: session.cast.id, index, number: (last?.number ?? 0) + 1, saveAbility,
        result: auto ? 'passed' : result, advantage, disadvantage, bonus: result === 'roll' && !auto ? Number(bonus) : 0, rolls: result === 'roll' && physical && !auto ? dice : undefined, resolvedWithRequiredMode: confirmed }).then((saved) => { if (saved) { setNext(false); setDamageOpen(false); setNote(''); } }); }}>{l('结算目标豁免', 'Resolve target save')}</button>
    </fieldset>}
    {session.cast.spellId==='confusion'&&<ConfusionTurns session={session} index={index} {...props}/>}
    {target.saves.length > 1 && <details><summary className="min-h-11 cursor-pointer py-3">{l('先前豁免记录', 'Earlier saves')}</summary>{target.saves.slice(0, -1).map((save) => <p key={save.id}>#{save.number} · {resultName(save.result)}{save.damage ? ` · ${save.damage.total}` : ''}{save.note ? ` · ${save.note}` : ''}</p>)}</details>}
    {resolution.error && <p role="alert">{l('未结算，请检查输入或刷新后重试。', 'Not resolved. Check the input or refresh and retry.')}</p>}
  </div>;
}
function SessionResult({ session, ...props }: Props & { session: SpellSaveSession }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en, resolution = useCombatResolution(character, busy, props.onAction);
  const [name, setName] = useState(''), [eligible, setEligible] = useState(false);
  const selfArea=readCombatState(character.combat_state_json).classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease');
  return <section className="space-y-3 rounded-md border border-[#b9ccc5] bg-[#f3f7f3] p-3 text-sm [overflow-wrap:anywhere]" data-testid="spell-save-session" data-cast-id={session.cast.id}>
    {session.cast.surgeCasting&&<p data-testid="surge-spell-source">{l(`狂野浪涌：${session.cast.castLevel}环${session.cast.name}，${session.cast.effective.range}；免法术位，禁止超魔。请在自身及其他目标卡落实结果。`,`Wild Magic Surge: level-${session.cast.castLevel} ${session.cast.nameEn}, ${session.cast.effective.range}; no slot or Metamagic. Apply results to yourself and other target sheets.`)}</p>}
    <h4 className="font-semibold">{zh ? session.cast.name : session.cast.nameEn} · {l('目标豁免', 'Target saves')}</h4>
    <p className="text-xs text-[#615c54]">{l(`施放于回合 ${session.cast.turn}`, `Cast on turn ${session.cast.turn}`)} · <time dateTime={session.cast.at}>{new Date(session.cast.at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time></p>
    <p>{l(`施放环级 ${session.cast.castLevel} · DC ${session.profile.dc}`, `Cast level ${session.cast.castLevel} · DC ${session.profile.dc}`)}{session.cast.pool && ` · ${spellPoolName(session.cast.pool, zh)}`}{session.cast.sorceryPoints > 0 && l(` · 已消耗 ${session.cast.sorceryPoints} 术法点`, ` · ${session.cast.sorceryPoints} sorcery points spent`)}</p>
    <p>{l('施法费用已结算；这里记录目标结果，请在对应目标卡落实。', 'Casting costs are paid. Record target results here and apply them on the target’s sheet.')}</p>
    {selfArea&&<GreaseSelfControls character={character} session={session} zh={zh} busy={busy} onAction={props.onAction}/>}
    {selfArea&&selfArea.seconds>0&&!selfArea.ending&&typeof selfArea.selfTargetIndex!=='number'&&<button data-testid="grease-add-self" className={combatButton} disabled={busy||session.targets.length>=40} onClick={()=>void resolution.run({ability:'spell-save-add-target',castId:session.cast.id,name:character.name,selfTarget:true,eligibleTarget:true})}>{l('本人进入区域：添加本人豁免','I entered the area: add my save')}</button>}
    {session.targets.map((_, index) => <TargetResult key={index} {...props} session={session} index={index} />)}
    <div className="flex flex-wrap gap-x-4">{!session.cast.twinTargets && <details className="open:basis-full"><summary className="min-h-11 cursor-pointer py-3">{l('添加其他受影响目标', 'Add another affected target')}</summary><div className="space-y-2"><input className={combatInput} aria-label={l('新目标姓名', 'New target name')} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" checked={eligible} onChange={(e) => setEligible(e.target.checked)} />{l('目标符合本次法术条件，不追加超魔', 'Target is eligible; no additional Metamagic')}</label><button className={combatButton} disabled={busy || !name.trim() || !eligible || session.targets.length >= 40} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-save-add-target', castId: session.cast.id, name: name.trim(), eligibleTarget: true }).then((saved) => { if (saved) { setName(''); setEligible(false); } }); }}>{l('添加目标记录', 'Add target record')}</button></div></details>}
    <details className="open:basis-full"><summary className="min-h-11 cursor-pointer py-3">{l('本次施法规则', 'Rules for this cast')}</summary><p className="whitespace-pre-wrap">{zh ? session.profile.rules : session.profile.rulesEn}</p></details></div>
    {selfArea&&typeof selfArea.selfTargetIndex==='number'&&selfArea.seconds>0&&!selfArea.ending&&<p>{l('区域持续期间保留本人目标记录，用于进入区域或回合结束时的豁免。','Keep your target record while the area lasts for saves on entry or ending your turn there.')}</p>}
    <button className={combatButton} disabled={busy || selfConfusionActive(readCombatState(character.combat_state_json),session.cast.id)||!!(selfArea&&typeof selfArea.selfTargetIndex==='number'&&selfArea.seconds>0&&!selfArea.ending)} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'close-spell-saves', castId: session.cast.id, resolvedOrCancelled: true }); }}>{l('关闭本次目标记录', 'Close target record')}</button>
    {resolution.error && <p role="alert">{l('未保存，请刷新后重试。', 'Not saved; refresh and retry.')}</p>}
  </section>;
}
export function SpellSaveResults(props: Props & { spellId?: string; orphanOnly?: boolean }) {
  const sessions = readCombatState(props.character.combat_state_json).classState.spellSaves.filter((session) => props.orphanOnly
    ? !props.character.spells.some((spell) => spell.spell_id === session.cast.spellId) : session.cast.spellId === props.spellId);
  if (!sessions.length) return null;
  return <div className="space-y-3" data-testid="spell-save-results">{[...sessions].reverse().map((session) => <SessionResult key={session.cast.id} {...props} session={session} />)}</div>;
}
