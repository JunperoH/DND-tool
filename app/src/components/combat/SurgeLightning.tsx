import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {surgeLightningDamage} from '../../../shared/surge-lightning';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton,combatPrimary} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>};
function LightningTarget({id,index,...props}:Props&{id:string;index:number}){
 const {zh,busy}=props,l=(a:string,b:string)=>zh?a:b,record=readCombatState(props.character.combat_state_json).classState.sorcerer.surge!.lightning!.find(r=>r.id===id)!,t=record.targets[index],resolution=useCombatResolution(props.character,busy,props.onAction);
 const [resistant,setResistant]=useState(false),[vulnerable,setVulnerable]=useState(false),[immune,setImmune]=useState(false),[applied,setApplied]=useState(false);
 const [mode,setMode]=useState<'calculated'|'final'>('calculated'),[amount,setAmount]=useState(String(record.base)),[note,setNote]=useState('');
 const validFinal=!!amount.trim()&&Number.isInteger(Number(amount))&&Number(amount)>=0&&Number(amount)<=100000&&!!note.trim();
 const damage=mode==='final'?Number(amount):surgeLightningDamage(record.base,{resistant,vulnerable,immune});
 return <div className="space-y-2" data-testid={`lightning-target-${index}`}><p>{t.name} · {t.feet} {l('尺','ft')}</p>{t.applied?<p data-testid="lightning-applied">{l('目标卡已落实','Applied on target sheet')}: {t.finalDamage}{t.mode==='final'&&<span> · {t.adjustmentNote}</span>}</p>:<>
 <label className="block">{l('伤害处理方式','Damage handling')}<select data-testid="lightning-mode" className={combatInput} value={mode} onChange={e=>{setMode(e.target.value as 'calculated'|'final');setApplied(false);}}><option value="calculated">{l('计算抗性、易伤和免疫','Calculate resistance, vulnerability and immunity')}</option><option value="final">{l('填写全部调整后的最终值','Enter final damage after all adjustments')}</option></select></label>
 {mode==='calculated'?<>
 <label className="flex gap-2"><input data-testid="lightning-resistant" type="checkbox" checked={resistant} onChange={e=>{setResistant(e.target.checked);setApplied(false);}}/>{l('抗性','Resistance')}</label>
 <label className="flex gap-2"><input data-testid="lightning-vulnerable" type="checkbox" checked={vulnerable} onChange={e=>{setVulnerable(e.target.checked);setApplied(false);}}/>{l('易伤','Vulnerability')}</label>
 <label className="flex gap-2"><input data-testid="lightning-immune" type="checkbox" checked={immune} onChange={e=>{setImmune(e.target.checked);setApplied(false);}}/>{l('免疫','Immunity')}</label>
 </>:<><label className="block">{l('最终闪电伤害','Final lightning damage')}<input data-testid="lightning-final-amount" className={combatInput} type="number" min={0} max={100000} value={amount} onChange={e=>{setAmount(e.target.value);setApplied(false);}}/></label><label className="block">{l('调整依据','Adjustment reason')}<input data-testid="lightning-adjustment-note" className={combatInput} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label><p>{l('填写所有目标减伤处理后的数值，不会再次减半或翻倍。','Enter the amount after all target reductions; it will not be halved or doubled again.')}</p></>}
 <p data-testid="lightning-final">{l('目标闪电伤害','Target lightning damage')}: {damage}</p>
 <label className="flex gap-2"><input data-testid="lightning-confirm-applied" type="checkbox" checked={applied} onChange={e=>setApplied(e.target.checked)}/>{l('已按以上结果在目标卡落实','Applied this result on the target sheet')}</label>
 <button data-testid="lightning-save-target" className={combatButton} disabled={busy||!applied||(mode==='final'&&!validFinal)} onClick={()=>void resolution.run({ability:'wild-surge-lightning-applied',id,index,mode,finalAmount:mode==='final'?Number(amount):undefined,adjustmentNote:mode==='final'?note:undefined,resistant:mode==='calculated'&&resistant,vulnerable:mode==='calculated'&&vulnerable,immune:mode==='calculated'&&immune,appliedOnTarget:true})}>{l('保存目标结果','Save target result')}</button></>}
 {resolution.error&&<p role="alert">{l('未保存，请刷新核对目标。','Not saved; refresh and check the target.')}</p>}</div>;
}
function LightningChoice({recordId,...props}:Props&{recordId:string}){
 const {zh,busy}=props,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(props.character,busy,props.onAction);
 const [targets,setTargets]=useState([{name:'',feet:30}]),[confirmed,setConfirmed]=useState(false),[raw,setRaw]=useState('');
 const rolls=raw.trim()?raw.trim().split(/[ ,，]+/).map(Number):undefined;
 const valid=targets.every(t=>!!t.name.trim()&&Number.isFinite(t.feet)&&t.feet>=0&&t.feet<=30)&&new Set(targets.map(t=>t.name.trim().toLowerCase())).size===targets.length&&(targets.length===0||!rolls||rolls.length===4&&rolls.every(v=>Number.isInteger(v)&&v>=1&&v<=10));
 return <div className="space-y-2" data-testid="surge-lightning-choice"><p>{l('选择30尺内至多三个生物，共享4d10闪电伤害，无需豁免。','Choose up to three creatures within 30 ft; shared 4d10 lightning damage, no save.')}</p>
 {targets.map((t,index)=><div className="space-y-2" key={index}><label className="block">{l('目标','Target')} {index+1}<input data-testid={`lightning-name-${index}`} className={combatInput} maxLength={100} value={t.name} onChange={e=>setTargets(targets.map((v,i)=>i===index?{...v,name:e.target.value}:v))}/></label><label className="block">{l('距离（尺）','Distance (ft)')}<input data-testid={`lightning-feet-${index}`} className={combatInput} type="number" min={0} max={30} value={t.feet} onChange={e=>setTargets(targets.map((v,i)=>i===index?{...v,feet:Number(e.target.value)}:v))}/></label><button className={combatButton} onClick={()=>setTargets(targets.filter((_,i)=>i!==index))}>{l('移除目标','Remove target')}</button></div>)}
 {targets.length<3&&<button data-testid="lightning-add-target" className={combatButton} onClick={()=>setTargets([...targets,{name:'',feet:30}])}>{l('添加目标','Add target')}</button>}
 <p>{l('已选目标','Chosen targets')}: {targets.length}/3</p>
 {!!targets.length&&<label className="block">{l('4d10原值（空格分隔，留空自动）','4d10 results (space-separated, blank to roll)')}<input data-testid="lightning-dice" className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/></label>}
 <label className="flex gap-2"><input data-testid="lightning-targets-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('目标均为范围内生物，选择已确定','All targets are creatures in range; the selection is final')}</label>
 <button data-testid="surge-lightning-use" className={combatPrimary} disabled={busy||!confirmed||!valid} onClick={()=>void resolution.run({ability:'wild-surge-effect',id:recordId,lightning:{targets,creaturesInRange:true,rolls:targets.length?rolls:undefined}})}>{l('结算浪涌闪电','Resolve surge lightning')}</button>
 {resolution.error&&<p role="alert">{l('操作未保存，请核对目标和骰点。','Not saved; check targets and dice.')}</p>}</div>;
}
export function SurgeLightning({recordId,...props}:Props&{recordId?:string}){
 const records=readCombatState(props.character.combat_state_json).classState.sorcerer.surge?.lightning??[];
 return <div className="space-y-3">{recordId&&<LightningChoice {...props} recordId={recordId} key={recordId}/>}{records.map(r=><div key={r.id} data-testid="surge-lightning-result" className="space-y-2 rounded border p-3"><p>{props.zh?'浪涌闪电':'Surge lightning'} · 4d10 = {r.rolls.join(' + ')||'—'} = {r.base}</p>{r.targets.map((_,index)=><LightningTarget {...props} id={r.id} index={index} key={index}/>)}{!r.targets.length&&<p>{props.zh?'未选择目标':'No targets chosen'}</p>}</div>)}</div>;
}
