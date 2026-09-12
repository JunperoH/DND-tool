import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
export function LongstriderControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const combat=readCombatState(character.combat_state_json),l=(cn:string,en:string)=>zh?cn:en,resolution=useCombatResolution(character,busy,onAction);
 const [castId,setCastId]=useState(''),[caster,setCaster]=useState(''),[seconds,setSeconds]=useState('3600'),[extended,setExtended]=useState(false),[confirmed,setConfirmed]=useState(false);
 const records=combat.classState.longstrider??[],casts=combat.classState.spellCasts.filter(c=>c.spellId==='longstrider'&&!records.some(e=>e.castId===c.id));
 const chosen=casts.find(c=>c.id===castId),max=chosen?(chosen.metamagic==='extended'?7200:3600):extended?7200:3600;
 const valid=seconds.trim()&&Number.isInteger(Number(seconds))&&Number(seconds)>0&&Number(seconds)<=max&&(castId?!!chosen:!!caster.trim());
 return <details data-testid="longstrider-controls" className="rounded border border-border p-3"><summary>{l('大步奔行','Longstrider')}</summary><div className="space-y-2">
 <p>{l('记录自身已受到的大步奔行：已有速度提高10尺，同名法术不叠加；浮空时仍需固定支撑。','Record Longstrider already affecting yourself: existing speeds gain 10 ft; the same spell does not stack. Levitate still requires fixed support.')}</p>
 <label>{l('施法来源','Casting source')}<select data-testid="longstrider-cast" className={combatInput} value={castId} onChange={e=>{setCastId(e.target.value);setConfirmed(false);}}><option value="">{l('场景中的其他施法者','Another caster in the scene')}</option>{casts.map(c=><option key={c.id} value={c.id}>{l('自身施法','Own casting')} · {c.at}</option>)}</select></label>
 {!castId&&<><label>{l('施法者','Caster')}<input data-testid="longstrider-caster" className={combatInput} maxLength={100} value={caster} onChange={e=>{setCaster(e.target.value);setConfirmed(false);}}/></label><label className="flex min-h-11 gap-2"><input type="checkbox" checked={extended} onChange={e=>{setExtended(e.target.checked);setConfirmed(false);}}/>{l('此施法已使用延长法术','This casting used Extended Spell')}</label></>}
 <label>{l('当前剩余游戏秒数','Game seconds currently remaining')}<input data-testid="longstrider-seconds" className={combatInput} type="number" min={1} max={max} value={seconds} onChange={e=>{setSeconds(e.target.value);setConfirmed(false);}}/></label>
 <label className="flex min-h-11 gap-2"><input data-testid="longstrider-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('施法已结算，自身为合法目标，剩余时间已核对','Casting resolved, yourself a valid target, and remaining time verified')}</label>
 <button data-testid="longstrider-receive" className={combatButton} disabled={busy||!valid||!confirmed} onClick={()=>void resolution.run({ability:'longstrider-receive',castId:castId||undefined,caster:castId?character.name:caster,remainingSeconds:Number(seconds),extended,selfTargetAndSpellResolved:true}).then(ok=>{if(ok){setConfirmed(false);setCastId('');}})}>{l('保存自身大步奔行','Save Longstrider on self')}</button>
 {records.map(e=><div key={e.id} data-testid="longstrider-record"><p>{e.caster} · {e.seconds>0?l(`剩余${e.seconds}秒`,`${e.seconds}s remaining`):e.ended==='dispelled'?l('已驱散','Dispelled'):l('已到期','Expired')}</p>{e.seconds>0&&<><button data-testid="longstrider-time" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'longstrider-time',seconds:e.seconds,elapsedInGame:true})}>{l('经过剩余游戏时间','Advance remaining game time')}</button><button data-testid="longstrider-end" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'longstrider-end',id:e.id,dispelResolved:true})}>{l('确认已成功驱散','Confirm successful dispel')}</button></>}</div>)}
 {resolution.error&&<p role="alert">{l('未保存，请核对来源、剩余时间与当前状态。','Not saved; check source, remaining time and current state.')}</p>}
 </div></details>;
}
