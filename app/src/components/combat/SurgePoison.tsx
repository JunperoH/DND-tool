import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {effectiveSelfEffects} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput,combatPrimary} from './styles';
export function SurgePoison({character,zh,busy,onAction,recordId}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>;recordId?:string}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction);
 const [others,setOthers]=useState(''),[confirmed,setConfirmed]=useState(false),[targetRoll,setTargetRoll]=useState(''),[hoursRoll,setHoursRoll]=useState('');
 const candidates=[{name:character.name,feet:0,self:true},...others.split('\n').filter(line=>line.trim()).map(line=>{const [name,feet]=line.split('|');return {name:name.trim(),feet:feet?.trim()?Number(feet):NaN,self:false};})];
 const valid=candidates.length<=100&&candidates.every(t=>t.name&&Number.isFinite(t.feet)&&t.feet>=0&&t.feet<=60)&&new Set(candidates.map(t=>t.name.toLowerCase())).size===candidates.length;
 const validDie=(value:string,max:number)=>!value.trim()||(Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=max);
 return <div className="space-y-2" data-testid="surge-poison">
 {recordId&&<div className="space-y-2"><p>{l('60尺内随机一个生物中毒1d4小时。自己已列为1号；列出范围内其他所有生物，每行“名称|距离”。','A random creature within 60 ft is poisoned for 1d4 hours. You are candidate 1; list every other creature in range, one “name|feet” per line.')}</p>
 <textarea aria-label={l('其他候选生物','Other candidates')} data-testid="poison-candidates" className={combatInput} value={others} onChange={e=>{setOthers(e.target.value);setConfirmed(false);setTargetRoll('');}}/>
 <label className="block"><input type="checkbox" data-testid="poison-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已完整列出60尺内所有生物（含自己）','All creatures within 60 ft included, including yourself')}</label>
 <label className="block">{l(`目标实体骰（1–${candidates.length}；留空随机）`,`Physical target roll (1–${candidates.length}; blank for random)`)}<input className={combatInput} data-testid="poison-target-roll" value={targetRoll} onChange={e=>setTargetRoll(e.target.value)}/></label>
 <label className="block">{l('持续小时d4（留空随机）','Duration d4 in hours (blank for random)')}<input className={combatInput} data-testid="poison-hours-roll" value={hoursRoll} onChange={e=>setHoursRoll(e.target.value)}/></label>
 <button className={combatPrimary} data-testid="poison-roll" disabled={busy||!confirmed||!valid||!validDie(targetRoll,candidates.length)||!validDie(hoursRoll,4)} onClick={()=>void resolution.run({ability:'wild-surge-effect',id:recordId,poison:{candidates,allCreaturesInRange:true,targetRoll:targetRoll.trim()?Number(targetRoll):undefined,hoursRoll:hoursRoll.trim()?Number(hoursRoll):undefined}})}>{l('确定随机目标与持续时间','Resolve random target and duration')}</button></div>}
 {(combat.classState.sorcerer.surge?.poison??[]).map(r=>{const t=r.candidates[r.targetRoll-1],exists=combat.selfEffects.some(e=>e.id===r.id),effective=effectiveSelfEffects(character,combat).some(e=>e.id===r.id&&e.conditions.includes('poisoned'));
 return <div key={r.id} data-testid="poison-result" className="space-y-2"><p>{l(`随机${r.targetRoll}/${r.candidates.length}：${t.name}；d4=${r.hours}小时；剩余${r.seconds}秒`,`Random ${r.targetRoll}/${r.candidates.length}: ${t.name}; d4=${r.hours} hour(s); ${r.seconds}s remaining`)}</p>
 {t.self?<p>{!exists?l('中毒已结束','Poison ended'):effective?l('中毒：攻击和属性检定具有劣势','Poisoned: disadvantage on attacks and ability checks'):l('中毒记录保留，当前免疫使其不生效','Poison record retained; currently suppressed by immunity')}</p>:r.applied?<p>{r.immune?l('已确认目标免疫','Target immunity confirmed'):l('已在目标卡落实；解除和到期需同步目标卡','Applied on target sheet; synchronize removal and expiry there')}</p>:<><button className={combatButton} disabled={busy} data-testid="poison-applied" onClick={()=>void resolution.run({ability:'wild-surge-poison-applied',id:r.id,immune:false,appliedOnTarget:true})}>{l('确认已在目标卡记录本次浪涌中毒及到期时间','Confirm this surge poison and its expiry recorded on target sheet')}</button><button className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-poison-applied',id:r.id,immune:true,appliedOnTarget:true})}>{l('确认目标免疫中毒','Confirm target is immune to poison')}</button></>}
 </div>;})}
 {combat.classState.sorcerer.surge?.poison?.some(r=>r.seconds>0)&&<button className={combatButton} data-testid="poison-time" disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:3600,elapsedInGame:true})}>{l('游戏时间经过1小时','Advance game time 1 hour')}</button>}
 </div>;
}
