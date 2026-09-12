import type {useHeartStorm} from './useHeartStorm';
import {combatInput,combatButton} from './styles';
export function HeartStormControls({draft:d,zh,busy}:{draft:ReturnType<typeof useHeartStorm>;zh:boolean;busy:boolean}){
 const l=(a:string,b:string)=>zh?a:b;
 if(!d.eligible&&!d.last)return null;
 return <div className="space-y-2 text-sm" data-testid="heart-storm-controls">
 {d.eligible&&<><label className="flex gap-2 items-center"><input data-testid="heart-storm-enable" type="checkbox" disabled={busy} checked={d.enabled} onChange={e=>d.setEnabled(e.target.checked)}/>{l('本次施法触发风暴之心','Trigger Heart of the Storm with this cast')}</label>
 {d.enabled&&<>
 <label className="block">{l('本法术的触发伤害类型','Triggering spell damage')}<select className={combatInput} data-testid="heart-storm-trigger" value={d.triggerType} onChange={e=>d.setTriggerType(e.target.value as 'lightning'|'thunder')}>{d.types.map(t=><option key={t} value={t}>{t==='lightning'?l('闪电','Lightning'):l('雷鸣','Thunder')}</option>)}</select></label>
 <label className="block">{l('爆发伤害类型（独立选择）','Eruption damage (chosen separately)')}<select className={combatInput} data-testid="heart-storm-type" value={d.damageType} onChange={e=>d.setDamageType(e.target.value as 'lightning'|'thunder')}><option value="lightning">{l('闪电','Lightning')}</option><option value="thunder">{l('雷鸣','Thunder')}</option></select></label>
 {d.targets.map((t,i)=><div className="space-y-1" key={i} data-testid={`heart-storm-target-${i}`}><input aria-label={l(`目标${i+1}`,`Target ${i+1}`)} className={combatInput} maxLength={100} value={t.name} onChange={e=>d.setTargets(d.targets.map((v,j)=>j===i?{...v,name:e.target.value}:v))}/>{(['resistant','immune','vulnerable'] as const).map(k=><label className="inline-flex gap-1 mr-3" key={k}><input type="checkbox" checked={t[k]} onChange={e=>d.setTargets(d.targets.map((v,j)=>j===i?{...v,[k]:e.target.checked}:v))}/>{({resistant:l('抗性','Resistance'),immune:l('免疫','Immunity'),vulnerable:l('易伤','Vulnerability')})[k]}</label>)}{d.targets.length>1&&<button className={combatButton} disabled={busy} onClick={()=>d.setTargets(d.targets.filter((_,j)=>j!==i))}>{l('移除目标','Remove target')}</button>}</div>)}
 <button type="button" className={combatButton} disabled={busy||d.targets.length>=20} onClick={()=>d.setTargets([...d.targets,{name:'',resistant:false,immune:false,vulnerable:false}])}>{l('增加目标','Add target')}</button>
 <label className="flex gap-2 items-center"><input data-testid="heart-storm-confirm" type="checkbox" checked={d.confirmed} onChange={e=>d.setConfirmed(e.target.checked)}/>{l('施法开始时，所选目标均为10尺内可见生物','At the start of casting, all chosen creatures are visible within 10 ft')}</label>
 <p>{l('无豁免；伤害按术士等级的一半向下取整。结果记在本次施法中，请同步目标生命值。','No save; damage is half your sorcerer level, rounded down. Results are recorded with this cast; apply them to target HP.')}</p>
 </>}
 </>}
 {d.last&&<div data-testid="heart-storm-receipt"><p>{l(`风暴之心：基础伤害${d.last.baseDamage}`,`Heart of the Storm: base damage ${d.last.baseDamage}`)} · {d.last.damageType}</p>{d.last.targets.map(t=><p key={t.name}>{t.name}: {t.damage}</p>)}</div>}
 </div>;
}
