import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState,type CombatState} from '../../../shared/combat';
import {ownsEmpoweredHealing} from '../../../shared/spell-healing';
import {cannotAct} from '../../../shared/conditions';
import {SORCERY_POINTS} from '../../../shared/sorcerer-combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>};
type Session=CombatState['classState']['sorcerer']['healing'][number];
const numbers=(v:string)=>v.trim()?v.trim().split(/[\s,，]+/).map(Number):[];
function Target({session,index,...props}:Props&{session:Session;index:number}){
 const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json),entry=session.targets[index],roll=entry.roll,resolution=useCombatResolution(character,busy,props.onAction);
 const [target,setTarget]=useState(entry.name),[raw,setRaw]=useState(''),[confirmed,setConfirmed]=useState(false),[selected,setSelected]=useState<number[]>([]),[replacement,setReplacement]=useState(''),[now,setNow]=useState(false);
 const values=numbers(raw),replacements=numbers(replacement),valid=(dice:number[],count:number)=>dice.length===count&&dice.every(v=>Number.isInteger(v)&&v>=1&&v<=session.sides),resource=JSON.parse(character.feature_resources_json||'{}')[SORCERY_POINTS];
 const sharedLocked=session.sharedDice&&(index!==0||session.targets.some(t=>t.roll?.applied));
 const eligible=!sharedLocked&&ownsEmpoweredHealing(character)&&!cannotAct(character,combat)&&!roll?.applied&&!roll?.empowered&&roll?.windowOpen&&roll?.turn===combat.classState.turn&&combat.classState.sorcerer.healingUsedTurn!==combat.classState.turn;
 const common={castId:session.cast.id,index};
 return <div data-testid="spell-healing-target" className="space-y-2 rounded border border-border p-3 text-sm">
 <p>{l('治疗','Healing')} · {session.count}d{session.sides} {session.bonus>=0?'+':'−'} {Math.abs(session.bonus)}</p>
 {!roll&&session.sharedDice&&index!==0?<p>{l('等待第一目标的共用治疗骰','Waiting for the shared roll at the first target')}</p>:!roll?<>
 <label className="block">{l('治疗目标','Healing target')}<input data-testid="healing-target" className={combatInput} value={target} disabled={busy||!!entry.name} onChange={e=>setTarget(e.target.value)}/></label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="healing-eligible" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('目标符合射程与法术条件，且不是亡灵或构装体','Target meets range and spell conditions and is neither undead nor a construct')}</label>
 <label className="block">{l('原始治疗骰（留空自动）','Raw healing dice (blank to roll)')}<input data-testid="healing-dice" className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/></label>
 <button data-testid="roll-healing" className={combatPrimary} disabled={busy||!target.trim()||!confirmed||!!raw.trim()&&!valid(values,session.count)} onClick={()=>void resolution.run({ability:'roll-spell-healing',...common,target,eligibleTarget:true,rolls:raw.trim()?values:undefined})}>{l('记录本次治疗骰','Roll healing for this cast')}</button>
 </>:<>
 <p data-testid="healing-total">{entry.name} · [{roll.values.join(', ')}] {session.bonus>=0?'+':'−'} {Math.abs(session.bonus)} = {roll.total}</p>
 {roll.empowered&&<p>{l('强效治疗已使用；原骰','Empowered Healing used; original dice')} [{roll.original.join(', ')}]</p>}
 {eligible&&<div className="space-y-2"><p>{l('强效治疗：选择要重掷的骰，消耗1术法点，每回合一次。必须采用新结果。','Empowered Healing: choose dice to reroll for 1 sorcery point, once per turn. Use the new results.')}</p>
 {roll.values.map((v,i)=><label className="inline-flex min-h-11 items-center gap-2 pr-4" key={i}><input data-testid={`healing-select-${i}`} type="checkbox" checked={selected.includes(i)} onChange={e=>setSelected(e.target.checked?[...selected,i].sort((a,b)=>a-b):selected.filter(n=>n!==i))}/>{i+1}: {v}</label>)}
 <label className="flex min-h-11 items-center gap-2"><input data-testid="healing-now" type="checkbox" checked={now} onChange={e=>setNow(e.target.checked)}/>{l('仍在结算刚掷出的治疗骰，尚未应用治疗','Still resolving these healing dice; healing has not been applied')}</label>
 <label className="block">{l('替换骰（按序，留空自动）','Replacement dice (in order; blank to roll)')}<input data-testid="healing-replacements" className={combatInput} value={replacement} onChange={e=>setReplacement(e.target.value)}/></label>
 <button data-testid="empower-healing" className={combatPrimary} disabled={busy||!now||!selected.length||!resource||resource.used>=resource.max||!!replacement.trim()&&!valid(replacements,selected.length)} onClick={()=>void resolution.run({ability:'empower-spell-healing',...common,rollId:roll.id,stillResolving:true,dice:selected,rolls:replacement.trim()?replacements:undefined})}>{l('使用强效治疗','Use Empowered Healing')}</button></div>}
 {roll.applied?<p data-testid="healing-applied">{l('已在目标卡处理','Applied on target sheet')}</p>:<button data-testid="apply-healing" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'apply-spell-healing',...common,rollId:roll.id,appliedOnTarget:true})}>{l('已在目标卡恢复生命','Healing applied on target sheet')}</button>}
 </>}
 {resolution.error&&<p role="alert">{l('未保存，请核对治疗原骰、时机和术法点。','Not saved: check healing dice, timing and sorcery points.')}</p>}
 </div>;
}
function HealingSession({session,...props}:Props&{session:Session}){
 const resolution=useCombatResolution(props.character,props.busy,props.onAction),[names,setNames]=useState(''),[shared,setShared]=useState(true),[eligible,setEligible]=useState(false);
 const targets=names.split(/[\n,，]+/).map(t=>t.trim()).filter(Boolean),valid=targets.length>0&&targets.length<=session.maxTargets&&new Set(targets.map(t=>t.toLocaleLowerCase())).size===targets.length;
 return <section data-testid="spell-healing-session" className="space-y-2"><p>{props.zh?session.cast.name:session.cast.nameEn} · {props.zh?'本次施法治疗':'Healing for this cast'}</p>{!session.targets.length&&<div className="space-y-2"><label className="block">{props.zh?'治疗目标（最多6人，逗号分隔）':'Healing targets (up to 6, comma-separated)'}<textarea data-testid="group-healing-targets" className={combatInput} value={names} onChange={e=>setNames(e.target.value)}/></label><label className="flex min-h-11 items-center gap-2"><input data-testid="group-healing-shared" type="checkbox" checked={shared} onChange={e=>setShared(e.target.checked)}/>{props.zh?'这些目标使用同一组治疗骰（取消则逐目标掷骰）':'These targets share one healing roll (uncheck to roll separately)'}</label><label className="flex min-h-11 items-center gap-2"><input data-testid="group-healing-eligible" type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/>{props.zh?'目标符合本次法术的射程、区域和条件，且非亡灵／构装体':'Targets meet this spell’s range, area and conditions and are not undead or constructs'}</label><button data-testid="choose-healing-targets" className={combatPrimary} disabled={props.busy||!eligible||!valid} onClick={()=>void resolution.run({ability:'choose-healing-targets',castId:session.cast.id,targets,sharedDice:shared,eligibleTargets:true})}>{props.zh?'确认治疗目标':'Confirm healing targets'}</button></div>}{session.sharedDice&&<p>{props.zh?'共用治疗骰：任一目标确认治疗后，整组不能再重掷。':'Shared healing roll: confirming any target locks rerolls for the entire group.'}</p>}{session.targets.map((_,index)=><Target key={index} {...props} session={session} index={index}/>)}<button className={combatButton} disabled={props.busy} onClick={()=>void resolution.run({ability:'close-spell-healing',castId:session.cast.id,resolvedOrCancelled:true})}>{props.zh?'关闭已处理或取消的治疗记录':'Close resolved or cancelled healing record'}</button></section>;
}
export function SpellHealingControls({spellId,orphanOnly,...props}:Props&{spellId?:string;orphanOnly?:boolean}){
 const sessions=readCombatState(props.character.combat_state_json).classState.sorcerer.healing.filter(s=>orphanOnly?!props.character.spells.some(spell=>spell.spell_id===s.cast.spellId):s.cast.spellId===spellId);
 return <>{sessions.map(session=><HealingSession key={session.cast.id} {...props} session={session}/>)}</>;
}
