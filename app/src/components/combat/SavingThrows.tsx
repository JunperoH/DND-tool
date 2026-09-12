import {RESTORE_BALANCE} from '../../../shared/restore-balance';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {combatProficiency} from '../../../shared/combat-character';
import {hasPsychicDefenses} from '../../../shared/psychic-defenses';
import { FavoredSaveControls } from './FavoredSaveControls';
import { GeniusAfterControls } from './GeniusAfterControls';
import { newSaveDraft, type SaveDraft } from '../../lib/saving-throw-input';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { CHECK_ABILITIES } from '../../../shared/ability-check-state';
import { checkLabels } from '../../../shared/ability-checks';
import { combatSaveBonus } from '../../../shared/combat-character';
import { automaticallyFailsSave } from '../../../shared/conditions';
import { savingThrowMode } from '../../../shared/saving-throws';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';
import { RollResult } from './RollResult';

export function SaveOptions({ character, save, zh, value, onChange, reroll = false, normalOverride = false }: { character: CharacterRecord; save: string; zh: boolean; value: SaveDraft; onChange: (v: SaveDraft) => void; reroll?: boolean; normalOverride?:boolean }) {
  const l = (a: string, b: string) => zh ? a : b;
  const sources = readCombatState(character.combat_state_json).history.filter(r => r.geniusSaveWindow?.open && r.geniusSaveWindow.save === save && (r.geniusSaveWindow.dc === null || r.total < r.geniusSaveWindow.dc));
  const source = sources.find(r => r.id === value.sourceRollId);
  const effective = source?.mode ?? (normalOverride?'normal':savingThrowMode(character, readCombatState(character.combat_state_json), save, value.saveMode, value.visibleEffect,false,value.mentalEffect));
  return <div className="space-y-2" data-testid="save-options">
    {reroll && <label className="block">{l('重掷来源', 'Save to reroll')}<select data-testid="save-reroll-source" className={combatInput} value={value.sourceRollId ?? ''} onChange={e=>onChange({...value,sourceRollId:e.target.value || undefined,dieIndex:0,retained:''})}><option value="">{l('手动确认外部豁免', 'Manually confirm an external save')}</option>{sources.map(r=><option key={r.id} value={r.id}>{zh ? r.name : r.nameEn || r.name} · {r.total}{r.restoreBalanceId ? l(' · 恢复平衡', ' · Restore Balance') : ''}</option>)}</select></label>}
    {source && <p data-testid="save-reroll-source-receipt">{l('沿用原豁免方式与加值；不再次消耗恢复平衡。','Retains the original save mode and modifiers; no additional Restore Balance use.')}</p>}
    {source && source.rows[0].dice.length > 1 && <label>{l('选择重掷的原骰','Choose the die to reroll')}<select data-testid="save-reroll-die" className={combatInput} value={value.dieIndex ?? 0} onChange={e=>onChange({...value,dieIndex:Number(e.target.value)})}>{source.rows[0].dice.map((n,i)=><option key={i} value={i}>{i+1}: {n}</option>)}</select></label>}
    <fieldset disabled={!!source} className="space-y-2">
    <label className="block">{l('本次豁免的其他优势／劣势', 'Other advantage/disadvantage for this save')}<select className={combatInput} value={value.saveMode} onChange={e => onChange({ ...value, saveMode: e.target.value as SaveDraft['saveMode'] })}>{(['normal', 'advantage', 'disadvantage'] as const).map((m,i) => <option value={m} key={m}>{(zh ? ['无', '优势', '劣势'] : ['None', 'Advantage', 'Disadvantage'])[i]}</option>)}</select></label>
    {save === 'dex' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.visibleEffect} onChange={e => onChange({ ...value, visibleEffect: e.target.checked })}/>{l('我能看见造成本次敏捷豁免的效果', 'I can see the effect causing this Dexterity save')}</label>}
    {hasPsychicDefenses(character)&&<label className="block space-y-1">{l('心灵防御：本次豁免抵抗的效果','Psychic Defenses: effect resisted by this save')}<select data-testid="psychic-defense-effect" className={combatInput} value={value.mentalEffect??''} onChange={e=>onChange({...value,mentalEffect:(e.target.value||undefined) as SaveDraft['mentalEffect']})}><option value="">{l('其他效果','Other effect')}</option><option value="charmed">{l('被魅惑','Being charmed')}</option><option value="frightened">{l('陷入恐慌','Being frightened')}</option></select></label>}
    </fieldset>
    <p data-testid="effective-save-mode">{l('最终方式：', 'Effective mode: ')}{(zh ? { normal: '普通', advantage: '优势', disadvantage: '劣势' } : { normal: 'Normal', advantage: 'Advantage', disadvantage: 'Disadvantage' })[effective]}</p>
    {reroll && !source && effective !== 'normal' && <label className="block">{l('保留的另一颗原始 d20（本次只重掷一颗）', 'Other original d20 to keep (reroll only one die)')}<input className={combatInput} inputMode="numeric" value={value.retained} onChange={e => onChange({ ...value, retained: e.target.value })}/></label>}
  </div>;
}
export function SavingThrows(props: { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> }) {
  const { character, zh, busy } = props, l = (a: string,b: string) => zh ? a : b;
  const [restoreBalance,setRestoreBalance]=useState(false);
  const [save, setSave] = useState<typeof CHECK_ABILITIES[number]>('dex'), [draft, setDraft] = useState(newSaveDraft);
  const [context, setContext] = useState(''), [dc, setDc] = useState(''), [manual, setManual] = useState(false), [raw, setRaw] = useState('');
  const state = readCombatState(character.combat_state_json), resolution = useCombatResolution(character,busy,props.onAction);
  const balanceAvailable=ownsSorcererOriginFeature(character,'clockwork-soul',1,RESTORE_BALANCE),balanceRemaining=Math.max(0,combatProficiency(character)-(state.classState.sorcerer.balance?.used??0));
  const originalMode = savingThrowMode(character,state,save,draft.saveMode,draft.visibleEffect,false,draft.mentalEffect),mode=restoreBalance?'normal':originalMode, count = mode === 'normal' ? 1 : 2;
  const dice = raw.trim() ? raw.trim().split(/[，,\s]+/).map(Number) : [];
  const autoFail = automaticallyFailsSave(character, save, state);
  const invalid = (restoreBalance&&(!balanceAvailable||!balanceRemaining||state.classState.reactionUsed||originalMode==='normal')) || busy || character.life_status === 'dead' || autoFail || (!!dc.trim() && (!Number.isInteger(Number(dc)) || Number(dc) < 1 || Number(dc) > 1000))
    || (manual && (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > 20)));
  const record = state.history.find(r => r.geniusSaveWindow) ?? state.history.find(r => r.id === resolution.lastId), event = state.classState.events.find(e => e.id === (record?.id ?? resolution.lastId));
  return <section className="[overflow-wrap:anywhere] scroll-mt-36 space-y-3 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4 text-sm" data-testid="saving-throws">
    <h3 className="font-semibold">{l('自身豁免', 'Your saving throws')}</h3>
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <label className="block">{l('豁免属性', 'Saving throw ability')}<select aria-label={l('豁免属性', 'Saving throw ability')} className={combatInput} value={save} onChange={e => { setSave(e.target.value as typeof save); setDraft(newSaveDraft()); }}>{CHECK_ABILITIES.map(key => <option key={key} value={key}>{checkLabels[key][zh ? 0 : 1]} {combatSaveBonus(character,key) >= 0 ? '+' : ''}{combatSaveBonus(character,key)}</option>)}</select></label>
      <SaveOptions character={character} save={save} zh={zh} value={draft} onChange={setDraft} normalOverride={restoreBalance}/>
      {balanceAvailable&&<label className="flex min-h-11 items-center gap-2"><input data-testid="save-restore-balance" type="checkbox" checked={restoreBalance} onChange={e=>{setRestoreBalance(e.target.checked);setRaw('');}}/>{l(`掷骰前使用恢复平衡：我能看见自己；消耗反应与1次（剩余${balanceRemaining}次）`,`Use Restore Balance before rolling: I can see myself; costs a reaction and one use (${balanceRemaining} remain)`)}</label>}
      {restoreBalance&&<p data-testid="save-balance-preview">{originalMode==='normal'?l('没有实际优势或劣势，无法使用。','No effective advantage or disadvantage; cannot use.'):l('恢复平衡：最终只掷1d20，保留豁免加值。','Restore Balance: roll only 1d20, retaining the save modifier.')}</p>}
      <label className="block">{l('豁免来源', 'Saving throw source')}<input className={combatInput} value={context} maxLength={200} onChange={e=>setContext(e.target.value)}/></label>
      <label className="block">{l('已知 DC（可留空）', 'Known DC (optional)')}<input className={combatInput} value={dc} inputMode="numeric" onChange={e=>setDc(e.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)}/>{l('录入实体豁免骰', 'Enter physical save dice')}</label>
      {manual && <label className="block">{l(`原始 d20（${count} 颗）`, `Raw d20 (${count} dice)`)}<input className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/></label>}
      {autoFail && <p>{l('当前状态使这个力量／敏捷豁免自动失败，无需掷骰。', 'Your current condition automatically fails this STR/DEX save; no roll is made.')}</p>}
      <button className={combatPrimary} disabled={invalid} data-testid="roll-saving-throw" onClick={()=>void resolution.run({ ability:'roll-saving-throw',restoreBalance:restoreBalance?{visible:true}:undefined,mentalEffect:draft.mentalEffect,save,saveMode:draft.saveMode,visibleEffect:draft.visibleEffect,context,dc:dc.trim()?Number(dc):undefined,rolls:manual?dice:undefined }).then(ok=>{if(ok){setRestoreBalance(false);setRaw('');}})}>{l('掷自身豁免', 'Roll your saving throw')}</button>
    </fieldset>
    {record && <>{record.restoreBalanceId&&<p data-testid="save-balance-receipt">{l('恢复平衡已应用，反应与次数已消耗。','Restore Balance applied; reaction and use spent.')}</p>}{record.psychicDefense&&<p data-testid="psychic-defense-receipt">{l('心灵防御：本次抵抗魅惑／恐慌的豁免获得优势','Psychic Defenses: advantage against being charmed/frightened')}</p>}<RollResult record={record} zh={zh}/>{record.genius && <p data-testid="save-genius-outcome">{record.genius.dc !== null && `DC ${record.genius.dc} · `}{zh ? {pending: "待裁定", passed: "成功", failed: "失败"}[record.genius.outcome] : record.genius.outcome}</p>}<FavoredSaveControls key={`favored:${record.id}`} character={character} id={record.id} zh={zh} busy={busy} onAction={props.onAction}/><GeniusAfterControls key={record.id} character={character} kind="save" id={record.id} zh={zh} busy={busy} onAction={props.onAction}/></>}{event && <p>{zh ? event.summary : event.summaryEn}</p>}
    <p className="text-[#615c54]">{l('其他法术或场景修正由玩家确认；伤害与状态在对应控件落实。死亡豁免使用生命面板。', 'Confirm other spell or situational modifiers; apply damage and conditions in their controls. Use the health panel for death saves.')}</p>
    {resolution.error && <p role="alert">{l('豁免未保存，请检查当前状态与骰点。', 'Save not recorded; check the current state and dice.')}</p>}
  </section>;
}
