import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function SurgeAlteration({character,zh,busy,onAction,id,kind}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>;id:string;kind:'height'|'age'}){
 const previous=readCombatState(character.combat_state_json).classState.sorcerer.surge?.alterations?.find(r=>r.kind===kind),[current,setCurrent]=useState(previous?.after.toString()??''),[roll,setRoll]=useState(''),[confirmed,setConfirmed]=useState(false),resolution=useCombatResolution(character,busy,onAction),l=(a:string,b:string)=>zh?a:b;
 const value=Number(current),die=Number(roll),valid=!!current.trim()&&Number.isFinite(value)&&value>0&&value<=100000&&(kind==='height'||Number.isInteger(value))&&(!roll.trim()||Number.isInteger(die)&&die>=1&&die<=10);
 return <div className="space-y-2" data-testid="surge-alteration-choice"><label>{kind==='age'?l('变化前年龄（整年）','Age before the change (whole years)'):l('变化前身高（英寸；1英寸=2.54厘米）','Height before the change (inches; 1 inch = 2.54 cm)')}<input data-testid="alteration-current" className={combatInput} value={current} onChange={e=>{setCurrent(e.target.value);setConfirmed(false);}}/></label><label>{l('实体d10（留空自动掷）','Physical d10 (blank to roll)')}<input data-testid="alteration-roll" className={combatInput} value={roll} onChange={e=>setRoll(e.target.value)}/></label><p>{l('奇数减去骰值，偶数加上骰值；年龄最低1岁。','Odd rolls subtract, even rolls add; age cannot drop below 1 year.')}</p><label className="flex min-h-11 items-center gap-2"><input data-testid="alteration-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已核对这是变化前的实际数值','Confirmed this is the actual value before the change')}</label><button data-testid="alteration-apply" className={combatPrimary} disabled={busy||!confirmed||!valid} onClick={()=>void resolution.run({ability:'wild-surge-effect',id,alteration:{current:value,confirmedCurrent:true,roll:roll.trim()?die:undefined}})}>{l('掷骰并记录变化','Roll and record the change')}</button>{resolution.error&&<p role="alert">{l('未保存，请核对数值和待处理浪涌。','Not saved; check the value and pending surge.')}</p>}</div>;
}
export function SurgeAlterationHistory({character,zh}:{character:CharacterRecord;zh:boolean}){
 const records=readCombatState(character.combat_state_json).classState.sorcerer.surge?.alterations??[];
 return <div data-testid="surge-alterations">{records.map(r=><p key={r.id} data-testid="alteration-result">{zh?(r.kind==='age'?'年龄':'身高'):r.kind} · d10={r.roll} · {r.before} → {r.after} {zh?(r.kind==='age'?'岁':'英寸'):(r.kind==='age'?'years':'inches')}</p>)}</div>;
}
