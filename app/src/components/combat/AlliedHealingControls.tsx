import {useState} from 'react';
import { rollHitDie } from '@/lib/wizard-hit-points';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {ALLIED_HEALING} from '../../../shared/allied-healing';
import {ownsEmpoweredHealing} from '../../../shared/spell-healing';
import {cannotAct} from '../../../shared/conditions';
import {SORCERY_POINTS} from '../../../shared/sorcerer-combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function AlliedHealingControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(cn:string,en:string)=>zh?cn:en,state=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction);
 const [spell,setSpell]=useState<keyof typeof ALLIED_HEALING>('cure-wounds'),[level,setLevel]=useState(1),[caster,setCaster]=useState(''),[target,setTarget]=useState(''),[bonus,setBonus]=useState(0),[original,setOriginal]=useState<number[]>([]),[selected,setSelected]=useState<number[]>([]),[near,setNear]=useState(false),[now,setNow]=useState(false),[eligible,setEligible]=useState(false),[sourceId,setSourceId]=useState(()=>crypto.randomUUID());
 if(!ownsEmpoweredHealing(character))return null;
 const rule=ALLIED_HEALING[spell],count=rule.count+(level-rule.level)*rule.upcast,targets=target.split(/[\n,，]+/).map(v=>v.trim()).filter(Boolean),resource=JSON.parse(character.feature_resources_json||'{}')[SORCERY_POINTS];
 const valid=(values:number[],n:number)=>values.length===n&&values.every(v=>Number.isInteger(v)&&v>=1&&v<=rule.sides);
 const blocked=busy||cannotAct(character,state)||state.classState.sorcerer.healingUsedTurn===state.classState.turn||!resource||resource.used>=resource.max;
 return <section data-testid="allied-healing" className="space-y-2 text-sm">
 <p>{l('盟友强效治疗：重掷5尺内盟友刚掷出的治疗法术骰。与自身治疗共享每回合一次，消耗1术法点。','Empower an ally’s healing spell dice just rolled within 5 feet. Shares the once-per-turn use with your own healing and costs 1 sorcery point.')}</p>
 <label className="block">{l('掷骰的盟友','Ally rolling the dice')}<input data-testid="allied-healing-caster" className={combatInput} value={caster} onChange={e=>setCaster(e.target.value)}/></label>
 <label className="block">{l('治疗法术','Healing spell')}<select data-testid="allied-healing-spell" className={combatInput} value={spell} onChange={e=>{const key=e.target.value as typeof spell;setSpell(key);setLevel(ALLIED_HEALING[key].level);setBonus(key==='regenerate'?15:0);setOriginal([]);setSelected([]);}}>{Object.entries(ALLIED_HEALING).map(([id,r])=><option key={id} value={id}>{zh?r.name:r.nameEn}</option>)}</select></label>
 <label className="block">{l('实际施法环级','Actual spell level')}<select data-testid="allied-healing-level" className={combatInput} value={level} onChange={e=>{setLevel(Number(e.target.value));setOriginal([]);setSelected([]);}}>{Array.from({length:10-rule.level},(_,i)=>rule.level+i).map(n=><option key={n}>{n}</option>)}</select></label>
 <label className="block">{l('共享这组治疗骰的目标（逗号分隔）','Targets sharing these healing dice (comma-separated)')}<input data-testid="allied-healing-targets" className={combatInput} value={target} onChange={e=>setTarget(e.target.value)}/></label>
 <label className="block">{l('施法属性修正／法术固定加值','Spellcasting modifier / fixed spell bonus')}<input data-testid="allied-healing-bonus" className={combatInput} type="number" min={-100} max={100} value={bonus} disabled={['regenerate','aura-of-vitality','healing-spirit'].includes(spell)} onChange={e=>setBonus(Number(e.target.value))}/></label>
 <button type="button" data-testid="allied-healing-roll" className={combatButton} disabled={busy || valid(original,count)}
   onClick={()=>{setOriginal(Array.from({length:count},()=>rollHitDie(rule.sides)));setSelected([]);}}>
   {l('掷盟友治疗骰','Roll ally healing dice')} · {count}d{rule.sides}
 </button>
 {valid(original,count)&&original.map((v,i)=><label className="inline-flex min-h-11 items-center gap-2 pr-4" key={i}><input data-testid={`allied-healing-select-${i}`} type="checkbox" checked={selected.includes(i)} onChange={e=>setSelected(e.target.checked?[...selected,i].sort((a,b)=>a-b):selected.filter(n=>n!==i))}/>{i+1}: {v}</label>)}

 <label className="flex min-h-11 items-center gap-2"><input data-testid="allied-healing-near" type="checkbox" checked={near} onChange={e=>setNear(e.target.checked)}/>{l('掷骰的盟友在本人5尺内；不是仅治疗目标在5尺内','The ally rolling is within 5 feet of you; proximity of the healing target alone does not qualify')}</label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="allied-healing-now" type="checkbox" checked={now} onChange={e=>setNow(e.target.checked)}/>{l('这是刚掷出的法术治疗骰，尚未应用治疗；不包含生命骰、药水或伤害骰','These are just-rolled spell healing dice, not yet applied; no Hit Dice, potions or damage dice')}</label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="allied-healing-eligible" type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/>{l('目标合法，本次治疗触发、法术费用及剩余次数由盟友卡确认','Targets, healing trigger, spell costs and remaining uses are confirmed on the ally’s sheet')}</label>
 <button data-testid="empower-allied-healing" className={combatPrimary} disabled={blocked||!caster.trim()||!targets.length||targets.length>rule.targets||!valid(original,count)||!selected.length||selected.some(i=>i>=count)||!near||!now||!eligible||!Number.isInteger(bonus)} onClick={async()=>{if(await resolution.run({ability:'empower-allied-healing',sourceRollId:sourceId,caster,spellId:spell,level,targets,bonus,original,selected,withinFiveFeet:true,spellDiceNow:true,eligibleTargets:true})){setSourceId(crypto.randomUUID());setOriginal([]);setSelected([]);setNear(false);setNow(false);setEligible(false);}}}>{l('消耗1术法点重掷','Reroll for 1 sorcery point')}</button>
 {state.classState.sorcerer.alliedHealing.filter((r,i)=>!r.applied||i<3).map(r=><div key={r.id} data-testid="allied-healing-receipt" className="space-y-2 rounded border border-border p-3"><p>{r.caster} · {zh?r.name:r.nameEn} · {r.targets.join(', ')}</p><p>{l('原骰','Original')} [{r.original.join(', ')}] → [{r.values.join(', ')}] · {l('治疗','Healing')} {r.total}</p>{r.applied?<p>{l('已在目标卡处理','Applied on target sheets')}</p>:<button data-testid="apply-allied-healing" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'apply-allied-healing',id:r.id,appliedOnTargets:true})}>{l('已在所有目标卡处理治疗','Healing applied on all target sheets')}</button>}</div>)}
 {resolution.error&&<p role="alert">{l('未保存，请核对原骰、距离、时机及剩余术法点。','Not saved: check original dice, range, timing and sorcery points.')}</p>}
 </section>;
}
