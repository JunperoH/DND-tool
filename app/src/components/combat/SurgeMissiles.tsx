import {readCombatState} from '../../../shared/combat';
import {hasBombardment} from '../../../shared/spell-bombardment';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellRollSession} from '../../../shared/spell-roll-state';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton,combatPrimary} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>;session:SpellRollSession};
function TargetResult({index,...props}:Props&{index:number}){
 const {session,zh,busy}=props,l=(a:string,b:string)=>zh?a:b,result=session.surgeMissiles!,target=result.targets[index],resolution=useCombatResolution(props.character,busy,props.onAction);
 const [final,setFinal]=useState(String(target.base)),[confirmed,setConfirmed]=useState(false);
 return <div className="space-y-2" data-testid={`surge-missile-target-${index}`}><p>{target.name} · {target.darts} {l('枚飞弹','darts')} · {l('减免前','Before reductions')} {target.base} {l('力场伤害','force damage')}</p>
 {target.applied?<p>{l('目标卡已处理','Applied on target sheet')}: {target.finalDamage}</p>:<><label className="block">{l('目标实际伤害','Final target damage')}<input data-testid="missile-final" className={combatInput} type="number" min={0} max={100000} value={final} onChange={e=>setFinal(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="missile-applied-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已处理护盾、抗性等目标规则，并在目标卡落实。','Shield, resistance and other target rules resolved; applied on the target sheet.')}</label>
 <button data-testid="missile-mark-applied" className={combatButton} disabled={busy||!confirmed||!final.trim()||!Number.isInteger(Number(final))||Number(final)<0||Number(final)>100000} onClick={()=>void resolution.run({ability:'surge-missile-applied',castId:session.cast.id,damageId:result.id,expectedDamageRevision:result.revision,index,finalDamage:Number(final),targetRulesConfirmed:true})}>{l('保存目标结果','Save target result')}</button></>}
 {resolution.error&&<p role="alert">{l('结果未保存，请刷新核对。','Result not saved; refresh and check.')}</p>}</div>;
}
export function SurgeMissiles(props:Props){
 const {session,zh,busy}=props,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(props.character,busy,props.onAction),result=session.surgeMissiles;
 const combat=readCombatState(props.character.combat_state_json);
 const [extraDie,setExtraDie]=useState('');
 const canBombard=!!result&&hasBombardment(props.character)&&!result.maximized&&result.roll===4&&!result.bombardment&&!result.targets.some(t=>t.applied)&&result.rolledTurn===combat.classState.turn&&combat.classState.sorcerer.bombardmentTurn!==combat.classState.turn;
 const [targets,setTargets]=useState([{name:'',darts:7}]),[confirmed,setConfirmed]=useState(false),[raw,setRaw]=useState('');
 const maximized=!!session.cast.surgeDamageId,count=targets.reduce((sum,t)=>sum+t.darts,0),valid=targets.every(t=>!!t.name.trim()&&Number.isInteger(t.darts)&&t.darts>0&&t.darts<=7)&&count===7&&new Set(targets.map(t=>t.name.trim().toLowerCase())).size===targets.length;
 return <div className="space-y-3" data-testid="surge-missiles"><p>{l('狂野浪涌：5环魔法飞弹，共七枚，无需命中或豁免。先分配所有飞弹，再掷共享1d4+1；不扣法术位，禁止超魔。','Wild Magic Surge: level-5 Magic Missile, seven darts, no attack roll or save. Allocate all darts before rolling shared 1d4+1; no slot or Metamagic.')}</p>
 {result?<><p data-testid="missile-die-result">{result.maximized?l('最大化','Maximized'):'1d4'}: {result.roll} + 1{result.bombardment?` + ${result.bombardment.roll}`:''} = {result.perDart} {l('每枚力场伤害','force damage per dart')}</p>{result.bombardment&&<p data-testid="missile-bombardment-result">{l('法术轰击追加','Spell Bombardment added')} 1d4 = {result.bombardment.roll}</p>}
 {canBombard&&<div><label className="block">{l('法术轰击d4（留空自动）','Spell Bombardment d4 (blank to roll)')}<input data-testid="missile-bombardment-d4" className={combatInput} type="number" min={1} max={4} value={extraDie} onChange={e=>setExtraDie(e.target.value)}/></label><button data-testid="missile-bombardment" className={combatButton} disabled={busy||!!extraDie.trim()&&(!Number.isInteger(Number(extraDie))||Number(extraDie)<1||Number(extraDie)>4)} onClick={()=>void resolution.run({ability:'surge-missile-bombardment',castId:session.cast.id,damageId:result.id,expectedDamageRevision:result.revision,roll:extraDie.trim()?Number(extraDie):undefined})}>{l('法术轰击追加1d4 · 本回合一次','Spell Bombardment: add 1d4 · once this turn')}</button></div>}
 {result.targets.map((_,index)=><TargetResult {...props} index={index} key={`${index}:${result.revision}`}/>)}</>:<>
 {targets.map((t,index)=><div className="space-y-2" key={index}><label className="block">{l('目标','Target')} {index+1}<input data-testid={`missile-name-${index}`} className={combatInput} maxLength={100} value={t.name} onChange={e=>setTargets(targets.map((v,i)=>i===index?{...v,name:e.target.value}:v))}/></label><label className="block">{l('飞弹数量','Dart count')}<input data-testid={`missile-count-${index}`} className={combatInput} type="number" min={1} max={7} value={t.darts} onChange={e=>setTargets(targets.map((v,i)=>i===index?{...v,darts:Number(e.target.value)}:v))}/></label>{targets.length>1&&<button className={combatButton} onClick={()=>setTargets(targets.filter((_,i)=>i!==index))}>{l('移除目标','Remove target')}</button>}</div>)}
 {targets.length<7&&<button data-testid="missile-add-target" className={combatButton} onClick={()=>setTargets([...targets,{name:'',darts:1}])}>{l('添加目标','Add target')}</button>}
 <p>{l('已分配','Allocated')}: {count}/7</p>
 <label className="flex gap-2"><input data-testid="missile-targets-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('所有目标都是施法时120尺内可见的生物，分配已确定。','All targets were visible creatures within 120 ft at casting; allocation is final.')}</label>
 {maximized?<p>{l('本次伤害最大化，每枚5点。','Damage is maximized: 5 per dart.')}</p>:<label className="block">{l('共享d4原值（留空自动）','Shared d4 result (blank to roll)')}<input data-testid="missile-d4" className={combatInput} type="number" min={1} max={4} value={raw} onChange={e=>setRaw(e.target.value)}/></label>}
 <button data-testid="missile-roll" className={combatPrimary} disabled={busy||!confirmed||!valid||(!maximized&&!!raw.trim()&&(!Number.isInteger(Number(raw))||Number(raw)<1||Number(raw)>4))} onClick={()=>void resolution.run({ability:'surge-missile-roll',castId:session.cast.id,targets,targetsVisibleInRange:true,roll:maximized||!raw.trim()?undefined:Number(raw)})}>{l('锁定分配并结算伤害','Lock allocation and resolve damage')}</button></>}
 {resolution.error&&<p role="alert">{l('操作未保存，请检查分配与原骰。','Not saved; check allocation and die result.')}</p>}</div>;
}
