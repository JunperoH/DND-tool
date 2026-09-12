import {useState} from 'react';
import {api} from '../../lib/api';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {currentPolymorphSave,pendingPolymorphSave} from '../../../shared/surge-polymorph-save';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput,combatPrimary} from './styles';
type Grant=ReturnType<typeof readCombatState>['classState']['bard']['grants'][number];
export function LinkedInspiration({character,grant,zh,busy,onAction}:{character:CharacterRecord;grant:Grant;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction);
 const [targets,setTargets]=useState<CharacterRecord[]>([]),[target,setTarget]=useState<CharacterRecord|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(false),[roll,setRoll]=useState(''),[timing,setTiming]=useState(false),[hp,setHp]=useState<''|'keep'|'replace'>('');
 const combat=target?readCombatState(target.combat_state_json):null,pending=combat?pendingPolymorphSave(combat):undefined,current=combat?currentPolymorphSave(combat):undefined;
 const load=async(id:number)=>{setLoading(true);setTiming(false);setError(false);setTarget(null);try{const row=await api.getCharacter(id);if(!pendingPolymorphSave(readCombatState(row.combat_state_json)))throw Error('No save');setTarget(row);}catch{setError(true);}finally{setLoading(false);}};
 const valid=!roll.trim()||(Number.isInteger(Number(roll))&&Number(roll)>=1&&Number(roll)<=grant.sides);
 return <details data-testid="linked-inspiration" className="space-y-2"><summary>{l('应用于角色卡上的变形术豁免','Apply to a character’s Polymorph save')}</summary>
 <button data-testid="inspiration-find-target" className={combatButton} disabled={busy||loading} onClick={()=>{setLoading(true);setError(false);void api.getCharacters().then(rows=>setTargets(rows.filter(r=>r.id!==character.id&&r.name.trim().toLocaleLowerCase()===grant.target.trim().toLocaleLowerCase()))).catch(()=>setError(true)).finally(()=>setLoading(false));}}>{l('查找接受者角色卡','Find recipient character')}</button>
 <select data-testid="inspiration-linked-target" className={combatInput} disabled={busy||loading} value={target?.id??''} onChange={e=>e.target.value&&void load(Number(e.target.value))}><option value="">{l('选择接受者','Choose recipient')}</option>{targets.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
 {target&&<button className={combatButton} disabled={busy||loading} onClick={()=>void load(target.id!)}>{l('刷新当前豁免','Refresh current save')}</button>}
 {current&&<p data-testid="inspiration-linked-total">{l('当前豁免','Current save')}: {current.total} / DC {pending!.dc}</p>}
 <label className="block">{l(`实体d${grant.sides}（留空自动掷骰）`,`Physical d${grant.sides} (blank to roll automatically)`)}<input data-testid="inspiration-linked-die" className={combatInput} value={roll} onChange={e=>setRoll(e.target.value)}/></label>
 {grant.mote&&<label className="block">{l(`潜能微尘临时生命（现有 ${target?.temp_hp??0}）`,`Mote temporary HP (currently ${target?.temp_hp??0})`)}<select data-testid="inspiration-linked-hp" className={combatInput} value={hp} onChange={e=>setHp(e.target.value as typeof hp)}><option value="">{l('由接受者选择','Recipient chooses')}</option><option value="keep">{l('保留现有临时生命','Keep existing temporary HP')}</option><option value="replace">{l('替换为本次微尘临时生命','Replace with this Mote’s temporary HP')}</option></select></label>}
 <label className="flex gap-2"><input data-testid="inspiration-linked-timing" type="checkbox" checked={timing} onChange={e=>setTiming(e.target.checked)}/>{l('接受者选择使用，尚未宣布该豁免成败','The recipient chooses to use it before the save’s success or failure is announced')}</label>
 <button data-testid="inspiration-linked-use" className={combatPrimary} disabled={busy||loading||!target||!pending||!current||!!current.inspirationSave||!valid||!timing||(grant.mote&&!hp)} onClick={()=>target&&pending&&current&&void resolution.run({ability:'use-inspiration',grantId:grant.id,purpose:'save',base:current.total,roll:roll.trim()?Number(roll):undefined,timingConfirmed:true,targetSave:{characterId:target.id!,revision:target.revision!,castId:pending.cast.id,rollId:current.id},moteHp:grant.mote?(hp||undefined):undefined})}>{l('使用激励并同步接受者','Use inspiration and update recipient')}</button>
 <p>{l('目标确认最终豁免后，自动结算消耗、不竭鼓舞与启悟传播；原持续时间不重置。','The recipient’s final confirmation settles consumption, Unfailing Inspiration and Infectious Inspiration; the original duration is unchanged.')}</p>
 {(error||resolution.error)&&<p role="alert">{l('无法完成，请重新读取接受者的当前豁免。','Could not complete; reload the recipient’s current save.')}</p>}
 </details>;
}
