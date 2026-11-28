import {readCombatState} from '../../../shared/combat';
import {hasBombardment} from '../../../shared/spell-bombardment';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellRollSession} from '../../../shared/spell-roll-state';
import {isSurgeMissile,magicMissileDarts} from '../../../shared/surge-missiles';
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
 const dartCount=magicMissileDarts(session);

 const canBombard=!!result&&hasBombardment(props.character)&&!result.maximized&&result.roll===4&&!result.bombardment&&!result.targets.some(t=>t.applied)&&result.rolledTurn===combat.classState.turn&&combat.classState.sorcerer.bombardmentTurn!==combat.classState.turn;
 const [targets,setTargets]=useState([{name:'',darts:dartCount}]),[confirmed,setConfirmed]=useState(false);
 const maximized=!!session.cast.surgeDamageId,count=targets.reduce((sum,t)=>sum+t.darts,0),valid=targets.every(t=>!!t.name.trim()&&Number.isInteger(t.darts)&&t.darts>0&&t.darts<=dartCount)&&count===dartCount&&new Set(targets.map(t=>t.name.trim().toLowerCase())).size===targets.length;
 return <div className="space-y-3" data-testid="surge-missiles"><p>{isSurgeMissile(session)
   ? l('狂野浪涌 · 5 环魔法飞弹。分配七枚飞弹后，共用一组 1d4+1。','Wild Magic Surge · level-5 Magic Missile. Allocate seven darts, then roll shared 1d4+1.')
   : l(`${dartCount} 枚飞弹共用一组 1d4+1。先分配给一个或多个目标。`, `Allocate ${dartCount} darts to one or more targets, then roll shared 1d4+1.`)}</p>
 {result?<><p data-testid="missile-die-result">{result.maximized?l('最大化','Maximized'):'1d4'}: {result.roll} + 1{result.bombardment?` + ${result.bombardment.roll}`:''} = {result.perDart} {l('每枚力场伤害','force damage per dart')}</p>{result.bombardment&&<p data-testid="missile-bombardment-result">{l('法术轰击追加','Spell Bombardment added')} 1d4 = {result.bombardment.roll}</p>}
 {canBombard&&<div><button data-testid="missile-bombardment" className={combatButton} disabled={(busy)} onClick={()=>void resolution.run({ability:'surge-missile-bombardment',castId:session.cast.id,damageId:result.id,expectedDamageRevision:result.revision})}>{l('法术轰击追加1d4 · 本回合一次','Spell Bombardment: add 1d4 · once this turn')}</button></div>}
 {result.targets.map((_,index)=><TargetResult {...props} index={index} key={`${index}:${result.revision}`}/>)}</>:<>
 {targets.map((t,index)=><div className="space-y-2" key={index}><label className="block">{l('目标','Target')} {index+1}<input data-testid={`missile-name-${index}`} className={combatInput} maxLength={100} value={t.name} onChange={e=>setTargets(targets.map((v,i)=>i===index?{...v,name:e.target.value}:v))}/></label><label className="block">{l('飞弹数量','Dart count')}<input data-testid={`missile-count-${index}`} className={combatInput} type="number" min={1} max={dartCount} value={t.darts} onChange={e=>setTargets(targets.map((v,i)=>i===index?{...v,darts:Number(e.target.value)}:v))}/></label>{targets.length>1&&<button className={combatButton} onClick={()=>setTargets(targets.filter((_,i)=>i!==index))}>{l('移除目标','Remove target')}</button>}</div>)}
 {targets.length<dartCount&&<button data-testid="missile-add-target" className={combatButton} onClick={()=>setTargets([...targets,{name:'',darts:1}])}>{l('添加目标','Add target')}</button>}
 <p>{l('已分配','Allocated')}: {count}/{dartCount}</p>
 <label className="flex gap-2"><input data-testid="missile-targets-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l(`所有目标在本次施法的射程内且可见（${session.cast.effective.range}）。`,`All targets were visible and within range at casting (${session.cast.effective.range}).`)}</label>
 {maximized?<p>{l('本次伤害最大化，每枚5点。','Damage is maximized: 5 per dart.')}</p>:null}
 <button data-testid="missile-roll" className={combatPrimary} disabled={busy||!confirmed||!valid} onClick={()=>void resolution.run({ability:'surge-missile-roll',castId:session.cast.id,targets,targetsVisibleInRange:true})}>{l('锁定分配并掷伤害','Lock allocation and roll damage')}</button></>}
 {resolution.error&&<p role="alert">{l('操作未保存，请检查分配与原骰。','Not saved; check allocation and die result.')}</p>}</div>;
}
