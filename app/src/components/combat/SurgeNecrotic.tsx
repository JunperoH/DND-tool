import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState,type CombatState} from '../../../shared/combat';
import {DamageModifiers,type DamageOptions} from './DamageModifiers';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput,combatPrimary} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>};
type Record=NonNullable<NonNullable<CombatState['classState']['sorcerer']['surge']>['necrotic']>[number];
function Target({record,index,...props}:Props&{record:Record;index:number}){
 const l=(a:string,b:string)=>props.zh?a:b,t=record.others[index],resolution=useCombatResolution(props.character,props.busy,props.onAction);
 const [damage,setDamage]=useState(String(record.roll)),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false);
 return <div className="space-y-2" data-testid={`necrotic-target-${index}`}><p>{t.name} · {t.feet} ft · {t.damage===null?l('待结算','Pending'):`${t.damage} · ${t.note}`}</p>{t.damage===null&&<>
 <label>{l('实际造成的暗蚀伤害','Necrotic damage actually dealt')}<input className={combatInput} data-testid="necrotic-final-damage" value={damage} onChange={e=>{setDamage(e.target.value);setConfirmed(false);}}/></label>
 <label>{l('伤害调整依据（数值变化时必填）','Damage adjustment (required if changed)')}<input className={combatInput} data-testid="necrotic-note" maxLength={300} value={note} onChange={e=>{setNote(e.target.value);setConfirmed(false);}}/></label>
 <label className="block"><input type="checkbox" data-testid="necrotic-target-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已在目标卡落实上述伤害','This damage has been applied on the target sheet')}</label>
 <button className={combatButton} data-testid="necrotic-target-save" disabled={props.busy||!confirmed||!damage.trim()||!Number.isInteger(Number(damage))||Number(damage)<0||Number(damage)>100000||(Number(damage)!==record.roll&&!note.trim())} onClick={()=>void resolution.run({ability:'wild-surge-necrotic-target',id:record.id,index,finalDamage:Number(damage),note,appliedOnTarget:true})}>{l('保存目标伤害','Save target damage')}</button>
 </>}</div>;
}
function Result({record,...props}:Props&{record:Record}){
 const [actual,setActual]=useState(''),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false);
 const dead=props.character.life_status==='dead';
 const l=(a:string,b:string)=>props.zh?a:b,resolution=useCombatResolution(props.character,props.busy,props.onAction),[options,setOptions]=useState<DamageOptions>({damageType:'necrotic'});
 return <div className="space-y-3" data-testid="necrotic-result"><p>{l(`共享1d10=${record.roll}，无豁免；自己也在伤害范围内。`,`Shared 1d10=${record.roll}, no save; you are also in the damage area.`)}</p>
 {record.selfDamage===null?(dead?<div className="space-y-2"><p>{l('角色已经死亡，请补录本次浪涌在桌面实际造成的自身伤害。不会再次承伤或复活。','The character is dead. Record self damage actually dealt by this surge at the table; this neither deals damage again nor revives the character.')}</p>
 <label>{l('实际自身伤害','Actual self damage')}<input data-testid="necrotic-dead-damage" className={combatInput} value={actual} onChange={e=>{setActual(e.target.value);setConfirmed(false);}}/></label>
 <label>{l('结算依据','Resolution reason')}<input data-testid="necrotic-dead-note" className={combatInput} maxLength={300} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
 <label><input data-testid="necrotic-dead-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('以上为已在桌面结算的本次伤害','This is this surge’s damage already resolved at the table')}</label>
 <button data-testid="necrotic-dead-save" className={combatButton} disabled={props.busy||!confirmed||!actual.trim()||!Number.isInteger(Number(actual))||Number(actual)<0||Number(actual)>200000||!reason.trim()} onClick={()=>void resolution.run({ability:'wild-surge-necrotic-self-record',id:record.id,finalDamage:Number(actual),note:reason,resolvedAtTable:true})}>{l('补录自身伤害','Record self damage')}</button></div>:<div><DamageModifiers {...props} options={options} onChange={next=>setOptions({...next,damageType:'necrotic'})} showDefenses={false} fixedDamageType="necrotic"/><button className={combatPrimary} data-testid="necrotic-self" disabled={props.busy} onClick={()=>void resolution.run({ability:'wild-surge-necrotic-self',id:record.id,options})}>{l('结算本卡暗蚀伤害','Resolve necrotic damage on this sheet')}</button></div>):<p data-testid="necrotic-self-damage">{l(`本卡实际暗蚀伤害：${record.selfDamage}`,`Necrotic damage dealt to this sheet: ${record.selfDamage}`)}{record.selfDamageNote&&` · ${record.selfDamageNote}`}</p>}
 {record.others.map((_,index)=><Target key={index} {...props} record={record} index={index}/>)}
 {record.healing?<p data-testid="necrotic-healed">{l(`实际伤害总和${record.healing.total}；恢复${record.healing.restored}生命${record.healing.dead?'；死亡不能由此复活':''}`,`Damage dealt: ${record.healing.total}; restored ${record.healing.restored} HP${record.healing.dead?'; this cannot revive the dead':''}`)}</p>:<button className={combatPrimary} data-testid="necrotic-heal" disabled={props.busy||record.selfDamage===null||record.others.some(t=>t.damage===null)} onClick={()=>void resolution.run({ability:'wild-surge-necrotic-heal',id:record.id})}>{l('按实际伤害总和治疗本卡','Heal this sheet from total damage dealt')}</button>}
 </div>;
}
export function SurgeNecrotic({recordId,...props}:Props&{recordId?:string}){
 const l=(a:string,b:string)=>props.zh?a:b,resolution=useCombatResolution(props.character,props.busy,props.onAction),[names,setNames]=useState(''),[confirmed,setConfirmed]=useState(false),[roll,setRoll]=useState('');
 const others=names.split('\n').filter(line=>line.trim()).map(line=>{const parts=line.split('|');return {name:parts[0].trim(),feet:parts.length===2&&parts[1].trim()?Number(parts[1]):NaN};});
 const valid=others.length<=100&&others.every(t=>t.name&&t.name.length<=60&&Number.isFinite(t.feet)&&t.feet>=0&&t.feet<=30)&&new Set(others.map(t=>t.name.toLowerCase())).size===others.length;
 return <div className="space-y-3" data-testid="surge-necrotic">{recordId&&<div className="space-y-2"><p>{l('列出30尺内其他所有生物，每行“名称|距离”；没有则留空。自己自动纳入，先结算伤害再治疗。','List all other creatures within 30 ft, one “name|feet” per line; leave blank if none. You are included automatically. Resolve damage before healing.')}</p>
 <textarea className={combatInput} data-testid="necrotic-others" aria-label={l('其他范围内生物','Other creatures in range')} value={names} onChange={e=>{setNames(e.target.value);setConfirmed(false);}}/>
 <label className="block"><input type="checkbox" data-testid="necrotic-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已完整列出范围内其他生物','All other creatures in range are listed')}</label>
 <label>{l('实体d10（留空自动）','Physical d10 (blank to roll)')}<input className={combatInput} data-testid="necrotic-roll" value={roll} onChange={e=>setRoll(e.target.value)}/></label>
 <button className={combatPrimary} data-testid="necrotic-use" disabled={props.busy||!confirmed||!valid||!!roll.trim()&&(!Number.isInteger(Number(roll))||Number(roll)<1||Number(roll)>10)} onClick={()=>void resolution.run({ability:'wild-surge-effect',id:recordId,necrotic:{others,allCreaturesInRange:true,roll:roll.trim()?Number(roll):undefined}})}>{l('掷范围暗蚀伤害','Roll area necrotic damage')}</button></div>}
 {(readCombatState(props.character.combat_state_json).classState.sorcerer.surge?.necrotic??[]).map(record=><Result key={record.id} {...props} record={record}/>)}
 </div>;
}
