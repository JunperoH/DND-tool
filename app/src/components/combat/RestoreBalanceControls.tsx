import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {combatProficiency} from '../../../shared/combat-character';
import {cannotAct,activeConditions} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function RestoreBalanceControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer.balance,records=state?.records??[],remaining=Math.max(0,combatProficiency(character)-(state?.used??0)),resolution=useCombatResolution(character,busy,onAction);
 const [target,setTarget]=useState(''),[context,setContext]=useState(''),[feet,setFeet]=useState(60),[kind,setKind]=useState<'attack'|'check'|'save'|'other'>('attack'),[mode,setMode]=useState<'advantage'|'disadvantage'>('advantage'),[visible,setVisible]=useState(false),[before,setBefore]=useState(false),[notCharmer,setNotCharmer]=useState(false),[selected,setSelected]=useState('');
 const record=records.find(r=>r.id===selected)??records[0],charmed=mode==='advantage'&&activeConditions(character,combat).has('charmed');
 return <div data-testid="balance-controls" className="space-y-3 min-w-0">
 <p>{l('反应：60尺内可见生物即将以优势或劣势掷d20时，取消该次掷骰的优势与劣势。每长休次数等于熟练加值。','Reaction: before a visible creature within 60 ft rolls a d20 with advantage or disadvantage, prevent both from affecting that roll. Uses equal proficiency bonus per long rest.')}</p>
 <p data-testid="balance-remaining">{l(`剩余${remaining}次`,`${remaining} uses remaining`)}</p>
 <label>{l('掷骰生物（可为自己）','Rolling creature (may be yourself)')}<input data-testid="balance-target" className={combatInput} value={target} maxLength={100} onChange={e=>setTarget(e.target.value)}/></label>
 <label>{l('本次检定说明','This roll')}<input data-testid="balance-context" className={combatInput} value={context} maxLength={200} placeholder={l('例如：守卫的第一次长剑攻击','For example: guard’s first longsword attack')} onChange={e=>setContext(e.target.value)}/></label>
 <label>{l('距离（尺）','Distance (ft)')}<input data-testid="balance-feet" className={combatInput} type="number" min={0} max={60} value={feet} onChange={e=>setFeet(Number(e.target.value))}/></label>
 <label>{l('检定类别','Roll kind')}<select data-testid="balance-kind" className={combatInput} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{['attack','check','save','other'].map((v,i)=><option key={v} value={v}>{(zh?['攻击','属性检定','豁免','其他d20']:['Attack','Ability check','Saving throw','Other d20'])[i]}</option>)}</select></label>
 <label>{l('原本掷骰方式','Original roll mode')}<select data-testid="balance-mode" className={combatInput} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="advantage">{l('优势','Advantage')}</option><option value="disadvantage">{l('劣势','Disadvantage')}</option></select></label>
 <label className="flex gap-2"><input data-testid="balance-visible" type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>{l('确认我能看见该生物','Confirm I can see this creature')}</label>
 <label className="flex gap-2"><input data-testid="balance-before" type="checkbox" checked={before} onChange={e=>setBefore(e.target.checked)}/>{l('尚未掷出d20，原本有优势或劣势','The d20 has not been rolled and would have advantage or disadvantage')}</label>
 {charmed&&<label className="flex gap-2"><input type="checkbox" checked={notCharmer} onChange={e=>setNotCharmer(e.target.checked)}/>{l('取消优势的目标并非魅惑我的生物','The creature whose advantage is removed is not charming me')}</label>}
 <button data-testid="balance-use" className={combatPrimary} disabled={busy||cannotAct(character,combat)||combat.classState.reactionUsed||!remaining||!target.trim()||!context.trim()||feet<0||feet>60||!visible||!before||(charmed&&!notCharmer)} onClick={()=>void resolution.run({ability:'restore-balance',target,context,kind,feet,visible:true,beforeRoll:true,originalMode:mode,targetNotCharmer:notCharmer}).then(ok=>{if(ok){setSelected('');setBefore(false);}})}>{l('使用恢复平衡 · 反应','Use Restore Balance · reaction')}</button>
 {record&&<><label>{l('受影响的检定','Affected roll')}<select data-testid="balance-record" className={combatInput} value={record.id} onChange={e=>{setSelected(e.target.value);}}>{records.map(r=><option key={r.id} value={r.id}>{r.target} · {r.context}</option>)}</select></label><p>{record.target} · {record.context}</p>
 {record.roll===null?<><p>{l('优势和劣势均不影响该次掷骰；仅掷一颗d20。','Neither advantage nor disadvantage affects this roll. Roll exactly one d20.')}</p><button data-testid="balance-roll" className={combatButton} disabled={(busy)} onClick={()=>void resolution.run({ability:'balance-roll',id:record.id})}>{l('掷唯一一颗d20','Roll the single d20')}</button></>:<><p data-testid="balance-result">1d20 = {record.roll}</p><p>{l('把这颗原骰用于原检定，保留加值及自然1／20规则；不会自动修改另一角色的检定或生命值。','Use this raw die in the original roll, retaining modifiers and natural 1/20 rules. This does not automatically change another character’s roll or HP.')}</p><button data-testid="balance-applied" className={combatButton} disabled={busy||record.applied} onClick={()=>void resolution.run({ability:'balance-applied',id:record.id,appliedToRoll:true})}>{record.applied?l('已落实','Applied'):l('确认原检定已使用此原骰','Confirm original roll used this die')}</button></>}</>}
 {resolution.error&&<p role="alert">{l('未完成，请核对反应、次数及待用检定。','Failed; check reaction, uses and pending roll.')}</p>}
 </div>;
}
