import {RESTORE_BALANCE} from '../../../shared/restore-balance';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {combatProficiency} from '../../../shared/combat-character';
import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from '../../../shared/sorcerer-favored';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState, type CombatState } from '../../../shared/combat';
import { concentrationMode, pendingConcentrationCheck, concentrationRerollIssue, ownsConcentrationReroll } from '../../../shared/concentration-checks';
import { MindSharpenerControls } from './MindSharpenerControls';
import { geniusIssue, ownsGenius } from '../../../shared/artificer-genius';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { FAVORED_FOE } from '../../../shared/ranger-feature-choice';
import { MAJESTY_FOCUS } from '../../../shared/glamour-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function ConcentrationControls(props: Props) {
  const combat = readCombatState(props.character.combat_state_json), pending = pendingConcentrationCheck(combat);
  const check = pending ?? combat.classState.concentrationChecks.at(-1);
  if (!check) return null;
  return <ConcentrationForm key={`${props.character.id}:${check.id}`} {...props}/>;
}
function ConcentrationForm({character, zh, busy, onAction}: Props) {
  const [restoreBalance,setRestoreBalance]=useState(false);
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal');
  const [manual, setManual] = useState(false), [raw, setRaw] = useState(''), [genius, setGenius] = useState(false);
  const [favor,setFavor]=useState(false),[favorRaw,setFavorRaw]=useState(''),[favorManual,setFavorManual]=useState(false);
  const [end, setEnd] = useState(false), [assist, setAssist] = useState(false);
  const combat = readCombatState(character.combat_state_json), pending = pendingConcentrationCheck(combat);
  const check = pending ?? combat.classState.concentrationChecks.at(-1)!;
  const resolution = useCombatResolution(character, busy, onAction), l = (cn: string, en: string) => zh ? cn : en;
  const spell = character.spells.find(entry => entry.spell_id === check.focus);
  const focus = check.focus === FAVORED_FOE ? l('夙敌', 'Favored Foe') : check.focus === MAJESTY_FOCUS ? l('统御光环', 'Mantle of Majesty') : (zh ? spell?.name_zh : spell?.name_en) || spell?.name_en || check.focus;
  const balanceAvailable=ownsSorcererOriginFeature(character,'clockwork-soul',1,RESTORE_BALANCE),balanceRemaining=Math.max(0,combatProficiency(character)-(combat.classState.sorcerer.balance?.used??0));
  const originalMode = concentrationMode(character, combat, check, mode),effective=restoreBalance?'normal':originalMode, count = effective === 'normal' ? 1 : 2;
  const dice = raw.trim() ? raw.trim().split(/[\s,，]+/).map(Number) : [];
  const validDice = !manual || (dice.length === count && dice.every(die => Number.isInteger(die) && die >= 1 && die <= 20));
  const favorDice=favorRaw.trim().split(/[\s,，]+/).map(Number);
  const favorResource=JSON.parse(character.feature_resources_json||'{}')[FAVORED_BY_GODS_RESOURCE];
  const favorAvailable=!!favorResource&&favorResource.used<favorResource.max;
  const favorValid=!favorManual||(favorDice.length===2&&favorDice.every(n=>Number.isInteger(n)&&n>=1&&n<=4));
  const issue = geniusIssue(character, combat), bonus = combatAbilityModifier(character, 'int');
  const statuses = {unrolled: l('待掷骰', 'Awaiting roll'), decision: l('失败，待处理', 'Failed, awaiting decision'), passed: l('专注保持', 'Concentration maintained'), failed: l('专注已结束', 'Concentration ended'), cancelled: l('原专注已结束或替换', 'Original concentration ended or replaced')};
  return <section data-testid="concentration-check" className="my-3 min-w-0 space-y-2 rounded border border-border p-3 text-sm [overflow-wrap:anywhere]">
    <p className="font-semibold">{l('受伤后的专注豁免', 'Concentration after damage')} · {focus}</p>
    <p>{l('实际伤害', 'Applied damage')} {check.damage} · DC {check.dc} · {statuses[check.status]}</p>
    {pending && <p>{l('请先处理专注，或主动结束专注，再继续行动和休息。多个伤害来源分别结算。', 'Resolve or end concentration before continuing actions or resting. Resolve each damage source separately.')}</p>}
    {check.status === 'unrolled' && <>
      <label className="block">{l('其他优势／劣势', 'Other advantage/disadvantage')}<select data-testid="concentration-mode" className={combatInput} value={mode} disabled={busy} onChange={e => setMode(e.target.value as typeof mode)}>{(['normal', 'advantage', 'disadvantage'] as const).map((value, i) => <option key={value} value={value}>{zh ? ['无', '优势', '劣势'][i] : value}</option>)}</select></label>
      {balanceAvailable&&<label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-restore-balance" type="checkbox" checked={restoreBalance} disabled={busy} onChange={e=>{setRestoreBalance(e.target.checked);setRaw('');}}/>{l(`掷骰前使用恢复平衡：我能看见自己；消耗反应与1次（剩余${balanceRemaining}次）`,`Use Restore Balance before rolling: I can see myself; costs a reaction and one use (${balanceRemaining} remain)`)}</label>}
      {restoreBalance&&originalMode==='normal'&&<p>{l('当前没有实际优势或劣势。','There is no effective advantage or disadvantage.')}</p>}
      <p data-testid="concentration-mode-preview">{count}d20 · {l('体质豁免；已计入可识别的战地施法者／魔能意志', 'CON save; includes recognized War Caster / Eldritch Mind')}</p>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-manual" type="checkbox" checked={manual} disabled={busy} onChange={e => setManual(e.target.checked)}/>{l('录入实体骰', 'Enter physical dice')}</label>
      {manual && <label className="block">{l('原始 d20', 'Raw d20')}<input data-testid="concentration-dice" className={combatInput} value={raw} disabled={busy} onChange={e => setRaw(e.target.value)}/></label>}
      {ownsGenius(character) && <label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-genius-before" type="checkbox" checked={genius} disabled={busy || !!issue} onChange={e => setGenius(e.target.checked)}/>{l('本次同时使用灵光一闪（反应与 1 次）', 'Use Flash of Genius now (reaction and 1 use)')} {bonus >= 0 ? '+' : ''}{bonus}</label>}
      <button data-testid="roll-concentration-save" className={combatPrimary} disabled={busy || !validDice || (genius && !!issue) || (restoreBalance&&(!balanceAvailable||!balanceRemaining||combat.classState.reactionUsed||originalMode==='normal'||genius))} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'roll-concentration-save', restoreBalance:restoreBalance?{visible:true}:undefined, checkId: check.id, mode, rolls: manual ? dice : undefined, genius});}}>{l('掷专注豁免', 'Roll concentration save')}</button>
    </>}
    {check.result && <div data-testid="concentration-result" className="space-y-1 rounded border border-border p-2"><p>{check.result.dice.join(', ')} · {l('加值', 'Modifier')} {check.result.bonus >= 0 ? '+' : ''}{check.result.bonus} = <strong>{check.result.total}</strong> / DC {check.dc}</p>
      {check.result.restoreBalanceId&&<p data-testid="concentration-balance-receipt">{l('恢复平衡：本次专注豁免与后续重掷保持单颗d20，反应和次数已消耗。','Restore Balance: this concentration save and its rerolls use one d20; reaction and use spent.')}</p>}
      {check.result.favoredByGods&&<p data-testid="concentration-favored-receipt">{l('众神眷恩','Favored by the Gods')} · 2d4 [{check.result.favoredByGods.dice.join(', ')}] +{check.result.favoredByGods.bonus}</p>}
      {check.result.genius && <p>{l('灵光一闪已消耗反应与 1 次；原合计', 'Flash of Genius spent reaction and 1 use; base total')} {check.result.genius.baseTotal}</p>}
      {check.result.mindSharpener && <p data-testid="mind-sharpener-result">{l('思维砥石将失败改为成功；消耗反应与 1 充能，剩余', 'Mind Sharpener changed failure to success; reaction and 1 charge spent, remaining')} {check.result.mindSharpener.chargesRemaining}/4 · {zh ? check.result.mindSharpener.name : check.result.mindSharpener.nameEn}</p>}</div>}
    {check.status==='decision'&&!check.result?.favoredByGods&&ownsFavoredByGods(character)&&<div data-testid="concentration-favored" className="space-y-2 rounded border border-border p-2">
      <p>{l('众神眷恩：无需动作，追加2d4；与其他攻击、豁免共用次数。','Favored by the Gods: no action, add 2d4; shares its use with other attacks and saves.')}</p>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-favored-confirm" type="checkbox" checked={favor} onChange={e=>setFavor(e.target.checked)}/>{l('仍在结算这次失败专注豁免','Still resolving this failed concentration save')}</label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-favored-manual" type="checkbox" checked={favorManual} onChange={e=>setFavorManual(e.target.checked)}/>{l('录入实体2d4','Enter physical 2d4')}</label>
      {favorManual&&<input aria-label={l('两颗d4','Two d4')} data-testid="concentration-favored-dice" className={combatInput} value={favorRaw} onChange={e=>setFavorRaw(e.target.value)}/>}
      <button data-testid="concentration-favored-apply" className={combatPrimary} disabled={busy||!favor||!favorAvailable||!favorValid} onClick={()=>void resolution.run({ability:'favored-concentration-save',checkId:check.id,resultId:check.result!.id,stillResolving:true,rolls:favorManual?favorDice as [number,number]:undefined})}>{l('使用众神眷恩','Use Favored by the Gods')}</button>
      {!favorAvailable&&<p>{l('次数已耗尽，短休或长休后恢复。','No uses remain until a short or long rest.')}</p>}
    </div>}
    {check.status === 'decision' && combat.classState.artificer.infusions.items.some(item => item.kind === 'mind-sharpener') && <MindSharpenerControls character={character} zh={zh} busy={busy} onAction={onAction}/>}
    {check.status === 'decision' && !check.result?.genius && ownsGenius(character) && <><label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-assist-confirm" type="checkbox" checked={assist} disabled={busy || !!issue} onChange={e => setAssist(e.target.checked)}/>{l('仍在结算，追加灵光一闪', 'Still resolving; add Flash of Genius')} {check.result!.total} {bonus < 0 ? '−' : '+'} {Math.abs(bonus)} = {check.result!.total + bonus}</label>
      <button data-testid="concentration-assist" className={combatPrimary} disabled={busy || !assist || !!issue} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'genius-concentration-save', checkId: check.id, resultId: check.result!.id, stillResolving: true});}}>{l('消耗反应并追加', 'Spend reaction and add')}</button>
      {!!issue && <p>{l('灵光一闪当前不可用，请检查反应与次数。', 'Flash of Genius unavailable; check reaction and uses.')}</p>}</>}
    {check.status === 'decision' && (['indomitable', 'diamond-soul'] as const).filter(method => ownsConcentrationReroll(character, method)).map(method => <ConcentrationReroll key={`${check.result!.id}:${method}`} character={character} zh={zh} busy={busy} onAction={onAction} check={check} method={method}/>)}
    {check.rerolls.length > 0 && <p>{l('本次已使用重掷', 'Rerolls used for this save')}: {check.rerolls.map(entry => `${entry.ability === 'indomitable' ? l('不屈', 'Indomitable') : l('金刚魂', 'Diamond Soul')} ${entry.oldDie} → ${entry.newDie}`).join('; ')}</p>}
    {pending && <><label className="flex min-h-11 items-center gap-2"><input data-testid="concentration-end-confirm" type="checkbox" checked={end} disabled={busy} onChange={e => setEnd(e.target.checked)}/>{l('结束这次专注及关联效果，不退还资源', 'End this concentration and linked effects without refund')}</label>
      <button data-testid="concentration-end" className={combatButton} disabled={busy || !end} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'end-concentration-check', checkId: check.id, endConcentration: true});}}>{l('确认结束专注', 'Confirm ending concentration')}</button></>}
    {resolution.error && <p role="alert">{l('未提交，请检查当前专注、骰数、反应与次数。', 'Not submitted; check current concentration, dice count, reaction and uses.')}</p>}
  </section>;
}
function ConcentrationReroll({character, zh, busy, onAction, check, method}: Props & {check: CombatState['classState']['concentrationChecks'][number]; method: 'indomitable' | 'diamond-soul'}) {
  const [index, setIndex] = useState(0), [raw, setRaw] = useState(''), [manual, setManual] = useState(false), [confirmed, setConfirmed] = useState(false);
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const issue = concentrationRerollIssue(character, combat, check, method), l = (cn: string, en: string) => zh ? cn : en;
  const label = method === 'indomitable' ? l('不屈', 'Indomitable') : l('金刚魂', 'Diamond Soul');
  const valid = !manual || (raw.trim() !== '' && Number.isInteger(Number(raw)) && Number(raw) >= 1 && Number(raw) <= 20);
  return <div data-testid={`concentration-reroll-${method}`} className="space-y-2 rounded border border-border p-2">
    <p>{label} · {method === 'indomitable' ? l('消耗 1 次，长休恢复', 'Spend 1 use; long rest recovery') : l('消耗 1 气，短／长休恢复', 'Spend 1 ki; short/long rest recovery')}</p>
    {check.result!.dice.length > 1 && <label className="block">{l('选择重掷一颗骰，另一颗保留', 'Reroll one die; keep the other')}<select data-testid="reroll-die-index" className={combatInput} value={index} disabled={busy || !!issue} onChange={e => setIndex(Number(e.target.value))}>{check.result!.dice.map((value, i) => <option key={i} value={i}>{i + 1}: {value}</option>)}</select></label>}
    <label className="flex min-h-11 items-center gap-2"><input data-testid="reroll-manual" type="checkbox" checked={manual} disabled={busy || !!issue} onChange={e => setManual(e.target.checked)}/>{l('录入新的实体 d20', 'Enter new physical d20')}</label>
    {manual && <label className="block">{l('新 d20', 'New d20')}<input data-testid="reroll-die" className={combatInput} value={raw} disabled={busy || !!issue} onChange={e => setRaw(e.target.value)}/></label>}
    <label className="flex min-h-11 items-center gap-2"><input data-testid="reroll-confirm" type="checkbox" checked={confirmed} disabled={busy || !!issue} onChange={e => setConfirmed(e.target.checked)}/>{l('仍在结算，并采用新结果', 'Still resolving; use the new result')}</label>
    <button data-testid="reroll-submit" className={combatPrimary} disabled={busy || !!issue || !valid || !confirmed} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'reroll-concentration-save', checkId: check.id, resultId: check.result!.id, method, dieIndex: index, roll: manual ? Number(raw) : undefined, acceptNewResult: true});}}>{l('消耗资源并重掷', 'Spend resource and reroll')}</button>
    {!!issue && <p>{l('当前不可用：需要剩余资源，且本次豁免尚未用过该重掷。', 'Unavailable: needs remaining resources and an unused reroll for this save.')}</p>}
    {resolution.error && <p role="alert">{l('未提交，请检查当前结果、骰子与资源。', 'Not submitted; check current result, die and resources.')}</p>}
  </div>;
}
