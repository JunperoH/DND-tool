import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {surgePiercingActive} from '../../../shared/surge-piercing';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput,combatPrimary} from './styles';
export function SurgePiercing({character,zh,busy,onAction,recordId}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>;recordId?:string}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction);
 const [names,setNames]=useState(''),[confirmed,setConfirmed]=useState(false);
 const lines=names.split('\n').filter(line=>line.trim()),others=lines.map(line=>{const parts=line.split('|');return {name:parts[0].trim(),feet:parts.length===2&&parts[1].trim()?Number(parts[1]):NaN};});
 const valid=others.length<=100&&others.every(t=>t.name&&t.name.length<=60&&Number.isFinite(t.feet)&&t.feet>=0&&t.feet<=30)&&new Set(others.map(t=>t.name.toLowerCase())).size===others.length;
 return <div className="space-y-2" data-testid="surge-piercing">
 {recordId&&<div className="space-y-2"><p>{l('自己及30尺内所有生物获得穿刺易伤，持续1分钟。自己自动生效；列出其他所有生物，每行“名称|距离”，没有则留空。','You and all creatures within 30 ft gain piercing vulnerability for one minute. You are included automatically; list every other creature as “name|feet”, one per line, or leave blank if none.')}</p>
 <textarea className={combatInput} data-testid="piercing-others" aria-label={l('其他范围内生物','Other creatures in range')} value={names} onChange={e=>{setNames(e.target.value);setConfirmed(false);}}/>
 <label className="block"><input type="checkbox" data-testid="piercing-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已完整列出30尺内其他生物','All other creatures within 30 ft are listed')}</label>
 <button className={combatPrimary} data-testid="piercing-use" disabled={busy||!confirmed||!valid} onClick={()=>void resolution.run({ability:'wild-surge-effect',id:recordId,piercing:{others,allCreaturesInRange:true}})}>{l('应用穿刺易伤','Apply piercing vulnerability')}</button></div>}
 {surgePiercingActive(combat)&&<p data-testid="piercing-active">{l('本卡穿刺易伤生效。请通过有伤害类型的承伤入口结算；重复易伤不叠加。','Piercing vulnerability is active on this sheet. Resolve through typed incoming damage; multiple vulnerabilities do not stack.')}</p>}
 {(combat.classState.sorcerer.surge?.piercing??[]).map(r=><div key={r.id} data-testid="piercing-result"><p>{l(`穿刺易伤：剩余${r.seconds}秒。范围以浪涌发生时为准，离开范围不会提前结束。`,`Piercing vulnerability: ${r.seconds}s remaining. Targets are fixed when the surge occurs; leaving the area does not end it.`)}</p>{r.others.map((t,index)=><div key={index}><span>{t.name} · {t.feet} ft · </span>{t.applied?l('已在目标卡记录，到期须同步移除','Recorded on target sheet; synchronize expiry there'):<button className={combatButton} data-testid={`piercing-applied-${index}`} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-piercing-applied',id:r.id,index,appliedOnTarget:true})}>{l('确认目标卡已记录易伤及到期时间','Confirm vulnerability and expiry recorded on target sheet')}</button>}</div>)}</div>)}
 {surgePiercingActive(combat)&&<button className={combatButton} data-testid="piercing-time" disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:60,elapsedInGame:true})}>{l('游戏时间经过60秒','Advance game time 60s')}</button>}
 </div>;
}
