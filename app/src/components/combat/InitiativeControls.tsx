import { geniusIssue, ownsGenius } from '../../../shared/artificer-genius';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { currentInitiative, initiativePlan } from '../../../shared/initiative';
import { currentAbilityCheckResult } from '../../../shared/ability-check-state';
import { cannotMakeCheck } from '../../../shared/ability-checks';
import { HELM_AWARENESS } from '../../../shared/infusion-attunement';
import { InfusionAttunementControls } from './InfusionAttunementControls';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatButton, combatPrimary } from './styles';

type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function InitiativeControls(props: Props) {
  const combat = readCombatState(props.character.combat_state_json);
  return <InitiativeForm key={`${props.character.id}:${combat.initiative?.active ?? 'new'}`} {...props}/>;
}
function InitiativeForm({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), encounter = currentInitiative(combat);
  const [stillResolving, setStillResolving] = useState(false);
  const [confirmed, setConfirmed] = useState(false), [surprised, setSurprised] = useState(false), [closed, setClosed] = useState(false);
  const [otherMode, setOtherMode] = useState<'normal' | 'advantage' | 'disadvantage' | 'both'>('normal');
  const [fearSourceVisible, setFearSourceVisible] = useState(false), [extra, setExtra] = useState('0'), [extraReason, setExtraReason] = useState('');
  const [otherProtection, setOtherProtection] = useState(''), [raw, setRaw] = useState('');
  const resolution = useCombatResolution(character, busy, onAction);
  const extraBonus = Number(extra), bonusValid = Number.isInteger(extraBonus) && Math.abs(extraBonus) <= 1000;
  const selection = {ability: 'roll-initiative' as const, newCombat: true as const, surprised, otherMode, fearSourceVisible, extraBonus: bonusValid ? extraBonus : 0, extraReason, otherProtection};
  const plan = initiativePlan(character, combat, selection), count = plan.mode === 'normal' ? 1 : 2;
  const rolls = raw.trim() ? raw.trim().split(/[\s,，]+/).map(Number) : undefined;
  const valid = confirmed && bonusValid && (!extraBonus || !!extraReason.trim()) && (!rolls || (rolls.length === count && rolls.every(n => Number.isInteger(n) && n >= 1 && n <= 20)));
  const check = encounter && combat.classState.abilityChecks.find(c => c.id === encounter.checkId);
  const result = check ? currentAbilityCheckResult(check) : encounter?.result;
  const resultMinimum=check?.floor??encounter?.result.d20Minimum??1;
  const resultBonus = check?.bonus ?? encounter?.result.bonus ?? 0;
  const statuses = {none: l('未受突袭', 'Not surprised'), prevented: l('已免于突袭', 'Surprise prevented'), active: l('正受突袭', 'Surprised'), ended: l('突袭限制已结束', 'Surprise restrictions ended')};
  return <section data-testid="initiative-controls" className="min-w-0 space-y-3 text-sm">
    {encounter ? <>
      <p data-testid="initiative-result"><strong>{l('先攻', 'Initiative')}: {result?.total ?? '—'}</strong>{result && ` · ${result.dice.join(' / ')} ${resultBonus < 0 ? '−' : '+'} ${Math.abs(resultBonus)}`}</p>
      {encounter.tidesOfChaos&&<p data-testid="initiative-tides-result">{l('本次先攻已使用混乱之潮；若有劣势仍按通常规则抵消。','Tides of Chaos was used for this initiative; disadvantage cancels its advantage normally.')}</p>}
      {resultMinimum>1&&<p data-testid="initiative-minimum-result">{l(`原始d20保留；本次低骰按${resultMinimum}计算后再加先攻修正。`,`Raw d20 retained; this roll uses a minimum of ${resultMinimum} before its initiative modifier.`)}</p>}
      {check?.geniusOpen && ownsGenius(character) && <div className="space-y-2">
        <label className="flex min-h-11 items-center gap-2"><input data-testid="initiative-genius-confirm" type="checkbox" disabled={busy || !!geniusIssue(character, combat)} checked={stillResolving} onChange={e => setStillResolving(e.target.checked)}/>{l('本次先攻检定仍在结算，可以使用反应', 'This initiative check is still being resolved and I can use my reaction')}</label>
        <button data-testid="initiative-genius" className={combatButton} disabled={busy || !stillResolving || !!geniusIssue(character, combat)} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'flash-of-genius-after', stillResolving: true, source: {kind: 'check', checkId: check.id, resultId: currentAbilityCheckResult(check).id}});}}>{l('反应 · 灵光一现', 'Reaction · Flash of Genius')} {combatAbilityModifier(character, 'int') >= 0 ? '+' : ''}{combatAbilityModifier(character, 'int')}</button>
      </div>}
      <p data-testid="initiative-status">{statuses[encounter.surprise]}</p>
      {encounter.helm && <p>{l('掷骰时穿戴并调谐：', 'Worn and attuned when rolled: ')}{zh ? encounter.helm.name : encounter.helm.nameEn}</p>}
      {encounter.otherProtection && <p>{l('其他防突袭依据：', 'Other surprise protection: ')}{encounter.otherProtection}</p>}
      {encounter.surprise === 'active' && <p>{l('第一回合结束前不能移动、采取动作、附赠动作或反应。轮到你时点击“我的回合开始”，结束时点击“下一回合”。突袭本身不会中断专注。', 'Until your first turn ends, you cannot move, take actions, bonus actions or reactions. Use “Start my turn” when your turn begins, then “Next turn” when it ends. Surprise itself does not end concentration.')}</p>}
      <label className="flex min-h-11 items-center gap-2"><input data-testid="initiative-close-confirm" type="checkbox" checked={closed} disabled={busy} onChange={e => setClosed(e.target.checked)}/>{l('确认本次战斗已经结束', 'Confirm this combat has ended')}</label>
      <button data-testid="initiative-close" className={combatButton} disabled={busy || !closed} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'close-initiative-encounter', encounterId: encounter.id, combatEnded: true});}}>{l('结束战斗记录', 'Close combat record')}</button>
    </> : <>
      <p>{l('开始战斗时掷先攻，并按DM判定记录是否遭到突袭。不会自动重置职业资源。', 'Roll initiative when combat starts and record surprise as determined by the DM. Class resources are not reset.')}</p>
      <p data-testid="initiative-helm">{plan.helm ? l(`警觉头盔：先攻优势；${plan.protects ? '未失能，可免于突袭' : '当前失能，不能防止突袭'}。`, `Helm of Awareness: initiative advantage; ${plan.protects ? 'not incapacitated, prevents surprise' : 'incapacitated, does not prevent surprise'}.`) : l('警觉头盔未生效：需要实际穿戴并调谐；奥术护甲头盔需展开。', 'Helm of Awareness is inactive: wear and attune it; the Arcane Armor helmet must be deployed.')}</p>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="initiative-new-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>{l('正在开始一场新战斗', 'Starting a new combat')}</label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="initiative-surprised" type="checkbox" checked={surprised} disabled={busy} onChange={e => setSurprised(e.target.checked)}/>{l('DM判定我将受到突袭（系统再检查头盔防护）', 'DM determined I would be surprised (helmet protection is checked next)')}</label>
      <label className="block">{l('其他已确认的防突袭依据（没有则留空）', 'Other confirmed surprise protection (leave blank if none)')}<input data-testid="initiative-protection" className={combatInput} maxLength={200} value={otherProtection} disabled={busy} onChange={e => setOtherProtection(e.target.value)}/></label>
      <label className="block">{l('其他优势或劣势来源', 'Other advantage or disadvantage')}<select data-testid="initiative-mode" className={combatInput} value={otherMode} disabled={busy} onChange={e => setOtherMode(e.target.value as typeof otherMode)}><option value="normal">{l('无', 'None')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option><option value="both">{l('两者都有', 'Both')}</option></select></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fearSourceVisible} disabled={busy} onChange={e => setFearSourceVisible(e.target.checked)}/>{l('恐慌来源在视线内', 'The source of fear is in sight')}</label>
      <label className="block">{l('额外加值', 'Additional modifier')}<input data-testid="initiative-extra" className={combatInput} type="number" min={-1000} max={1000} value={extra} disabled={busy} onChange={e => setExtra(e.target.value)}/></label>
      <label className="block">{l('额外加值依据', 'Modifier reason')}<input data-testid="initiative-reason" className={combatInput} maxLength={200} value={extraReason} disabled={busy} onChange={e => setExtraReason(e.target.value)}/></label>
      {plan.tides&&<p data-testid="initiative-tides-preview">{l('混乱之潮已选用于本次先攻，实际掷骰才消耗；劣势照常抵消。','Tides of Chaos is selected for this initiative. Rolling spends it; disadvantage cancels normally.')}</p>}
      {plan.floor>1&&<p data-testid="initiative-minimum-preview">{l(`秩序恍惚：低于${plan.floor}的d20按${plan.floor}计算。`,`Trance of Order: d20 rolls below ${plan.floor} are treated as ${plan.floor}.`)}</p>}
      <p data-testid="initiative-preview">{count === 1 ? '1d20' : plan.mode === 'advantage' ? '2d20kh1' : '2d20kl1'} {plan.bonus < 0 ? '−' : '+'} {Math.abs(plan.bonus)}</p>
      <label className="block">{l(`实体骰原始点数（${count}枚d20，空格分隔；留空自动掷骰）`, `Raw physical dice (${count} d20, space-separated; leave blank to roll)`)}<input data-testid="initiative-raw" className={combatInput} inputMode="text" value={raw} disabled={busy} onChange={e => setRaw(e.target.value)}/></label>
      <button data-testid="initiative-roll" className={combatPrimary} disabled={busy || !valid || cannotMakeCheck(character, combat)} onClick={e => {if (e.detail < 2) void resolution.run({...selection, rolls});}}>{l('掷先攻并记录突袭', 'Roll initiative and record surprise')}</button>
    </>}
    {resolution.error && <p role="alert">{l('未保存：请核对角色状态、原始骰点、加值依据和当前战斗记录。', 'Not saved: check character state, raw dice, modifier reason and the current combat record.')}</p>}
    <InfusionAttunementControls key={`${character.id}:${JSON.stringify(combat.classState.artificer.infusions.attunement.otherItems)}`} character={character} zh={zh} busy={busy} onAction={onAction} kind={HELM_AWARENESS}/>
  </section>;
}
