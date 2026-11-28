import { useArcaneRecoveryDraft } from './useArcaneRecoveryDraft';
import { useRef,useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { useCombatResolution } from './useCombatResolution';
import { combatInput,combatButton,combatPrimary } from './styles';
export function ArcaneRecoveryChoiceControls({draft,zh,disabled}:{draft:ReturnType<typeof useArcaneRecoveryDraft>;zh:boolean;disabled:boolean}){
 const l=(cn:string,en:string)=>zh?cn:en;if(!draft.available)return null;
 return <fieldset disabled={disabled||draft.used} className="min-w-0 space-y-2 rounded border border-success-edge p-3 text-sm" data-testid="arcane-recovery-choice"><legend>{l('奥术回想','Arcane Recovery')} · {l(`第 ${draft.day} 游戏日`,`Game day ${draft.day}`)}</legend>
 <p>{draft.used?l('本游戏日已使用。长休不会切换游戏日。','Used this game day. A long rest does not change the game day.'):l(`本日未使用；最多恢复 ${draft.budget} 环级，每个法术位不高于五环。`,`Available today; recover up to ${draft.budget} combined slot levels, each no higher than level 5.`)}</p>
 {!draft.used&&<><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.enabled} onChange={e=>draft.setEnabled(e.target.checked)}/>{l('本次短休使用奥术回想','Use Arcane Recovery at this short rest')}</label>
 {draft.enabled&&<><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.studied} onChange={e=>draft.setStudied(e.target.checked)}/>{l('我在本次短休研读了法术书','I studied my spellbook during this short rest')}</label>
 {draft.pools.map(slot=>{const key=`${slot.pool}:${slot.level}`;return <label className="block" key={key}>{l(`${slot.pool==='created'?'临时创造':'普通'} ${slot.level} 环：已消耗 ${slot.used}`,`${slot.pool==='created'?'Created':'Regular'} level ${slot.level}: ${slot.used} expended`)}<input className={combatInput} data-testid={`arcane-slots-${key}`} type="number" min={0} max={slot.used} value={draft.values[key]??'0'} onChange={e=>draft.setValues({...draft.values,[key]:e.target.value})}/></label>;})}
 {!draft.pools.length&&<p>{l('没有可恢复的一至五环法术位。','No expended level 1–5 slots to recover.')}</p>}
 <p data-testid="arcane-budget">{l('恢复预算','Recovery budget')}: {draft.spent}/{draft.budget}</p>
 {!draft.valid&&<p role="status">{l('确认研读法术书，并选择至少一个已消耗法术位，不超过预算。','Confirm spellbook study and select expended slots within the budget.')}</p>}</>}</>}
 </fieldset>;
}
export function ArcaneRecoveryControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}){
 const draft=useArcaneRecoveryDraft(character),l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction);
 const [newDay,setNewDay]=useState(false),[failed,setFailed]=useState(false),lock=useRef(false),retry=useRef<Extract<CharacterAction,{type:'shortRest'}>|null>(null);
 const latest=combat.classState.wizard.recoveries[0];
 return <div className="min-w-0 space-y-2 text-sm" data-testid="arcane-recovery-controls"><ArcaneRecoveryChoiceControls draft={draft} zh={zh} disabled={busy}/>
 <p>{l('此操作同时完成短休并恢复相应资源。需要生命骰或休憩曲时，可在休息区一起结算。','This also completes the short rest and restores its resources. Use the rest section to include Hit Dice or Song of Rest.')}</p>
 <button className={combatPrimary} data-testid="arcane-recovery-submit" disabled={busy||!draft.enabled||!draft.valid||draft.used} onClick={async e=>{
  if(lock.current||e.detail>1||!draft.choice)return;lock.current=true;setFailed(false);
  if(!retry.current||retry.current.expectedRevision!==character.revision||JSON.stringify(retry.current.arcaneRecovery)!==JSON.stringify(draft.choice))retry.current={type:'shortRest',arcaneRecovery:draft.choice,requestId:crypto.randomUUID(),expectedRevision:character.revision!};
  try{if(await onAction(retry.current)){retry.current=null;draft.setEnabled(false);draft.setStudied(false);draft.setValues({});}else setFailed(true);}catch{setFailed(true);}finally{lock.current=false;}
 }}>{l('短休已完成，应用奥术回想','Short rest completed — apply Arcane Recovery')}</button>
 {(failed||resolution.error)&&<p role="alert">{l('恢复未保存，请检查当前角色状态后重试。','Recovery was not saved; check the current character state and retry.')}</p>}
 {latest&&<p data-testid="arcane-recovery-receipt">{l(`第 ${latest.day} 游戏日已恢复：`,`Recovered on game day ${latest.day}:`)} {latest.slots.map(slot=>`${slot.level} × ${slot.count}${slot.pool==='created'?l('（临时）',' (created)'):''}`).join(', ')} · {latest.spent}/{latest.budget}</p>}
 <details><summary className="min-h-11 cursor-pointer py-3">{l('游戏日设置','Game day settings')}</summary><p>{l('按桌上日期记录每天一次。只有游戏中确实进入新的一天时才确认；不会同时恢复生命或法术位。','Track once-per-day use by the table’s game date. Confirm only when a new day actually begins; this does not restore HP or slots.')}</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={newDay} onChange={e=>setNewDay(e.target.checked)}/>{l('游戏中已进入新的一天','A new day has begun in the game')}</label><button className={combatButton} data-testid="wizard-new-day" disabled={busy||!newDay} onClick={async()=>{if(await resolution.run({ability:'wizard-new-day',expectedDay:draft.day,newDayStarted:true})){setNewDay(false);draft.setEnabled(false);draft.setStudied(false);draft.setValues({});}}}>{l('确认新游戏日','Confirm new game day')}</button></details>
 </div>;
}
