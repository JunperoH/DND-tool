import {isSurprised} from '../../../shared/initiative';
import {WalkingSpeedOption} from './WalkingSpeedOption';
import {levitateMovementActive} from '../../../shared/levitate-movement';
import {selfConfusionMovementIssue} from '../../../shared/self-confusion';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {activeConditions,cannotAct} from '../../../shared/conditions';
import {fleshBenefits} from '../../../shared/revelation-flesh-state';
import {fleshActive,fleshSpeed} from '../../../shared/revelation-flesh';
import {sorceryBonusUsed} from '../../../shared/sorcerer-combat';
import {availableSorceryPoints} from '../../../shared/spell-metamagic';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function RevelationFleshControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const combat=readCombatState(character.combat_state_json),l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction),conditions=activeConditions(character,combat);
 const [walkingSpeed,setWalkingSpeed]=useState(false);
 const [fixedSupport,setFixedSupport]=useState(false);
 const [benefits,setBenefits]=useState<Array<typeof fleshBenefits[number]>>([]),[seconds,setSeconds]=useState('60'),[elapsed,setElapsed]=useState(false),[effect,setEffect]=useState(''),[nonmagical,setNonmagical]=useState(false),[movement,setMovement]=useState(false),[feet,setFeet]=useState('5'),[inches,setInches]=useState('1'),[route,setRoute]=useState('');
 const labels={sight:l('看见60尺内未被全身掩护遮挡的隐形生物','See invisible creatures within 60 ft, unless behind total cover'),flight:l('飞行速度等于步行速度，可悬浮','Fly at walking speed, with hover'),swim:l('游泳速度等于步行速度两倍，可水下呼吸','Swim at twice walking speed; breathe underwater'),pliable:l('身体及装备可穿过1英寸空间；5尺移动脱离擒抱或非魔法束缚','Body and gear fit through 1-inch gaps; 5 ft movement escapes a grapple or nonmagical restraint')};
 const blocked=busy||cannotAct(character,combat)||!combat.classState.ownTurn,forms=(combat.classState.sorcerer.flesh??[]).filter(f=>f.remaining>0),escapes=combat.selfEffects.flatMap(e=>e.conditions.filter(c=>c==='grappled'||c==='restrained').map(condition=>({id:e.id,condition,name:e.name,value:`${e.id}|${condition}`}))),selected=escapes.find(e=>e.value===effect);
 return <div className="space-y-3" data-testid="flesh-controls"><p>{l('附赠动作，每种效果消耗1术法点，持续10分钟，无需专注。','Bonus action: 1 sorcery point per benefit, lasting 10 minutes, without concentration.')}</p>
 {fleshBenefits.map(b=><label key={b} className="flex min-h-11 gap-2"><input data-testid={`flesh-${b}`} type="checkbox" checked={benefits.includes(b)} onChange={e=>setBenefits(e.target.checked?[...benefits,b]:benefits.filter(v=>v!==b))}/>{labels[b]}</label>)}
 <button data-testid="flesh-manifest" className={combatPrimary} disabled={blocked||sorceryBonusUsed(combat)||!benefits.length||availableSorceryPoints(character)<benefits.length} onClick={()=>void resolution.run({ability:'revelation-in-flesh',benefits})}>{l(`变形 · ${benefits.length}术法点`,`Transform · ${benefits.length} SP`)}</button>
 <div data-testid="flesh-status">{forms.length?forms.map(f=><p key={f.id}>{f.benefits.map(b=>labels[b]).join(' · ')} · {f.remaining}s</p>):l('当前没有生效的血肉启示。','No active Revelation in Flesh.')}</div>
 {fleshActive(character,combat,'flight')&&<p>{l(`飞行 ${fleshSpeed(character,combat,'flight')??'—'}尺，可悬浮`,`Fly ${fleshSpeed(character,combat,'flight')??'—'} ft, with hover`)}</p>}
 {fleshActive(character,combat,'swim')&&<p>{l(`游泳 ${fleshSpeed(character,combat,'swim')??'—'}尺，可水下呼吸`,`Swim ${fleshSpeed(character,combat,'swim')??'—'} ft; breathe underwater`)}</p>}
 {fleshActive(character,combat,'sight')&&<p>{conditions.has('blinded')?l('当前目盲，不能看见生物。','Currently blinded; you cannot see creatures.'):l('特殊视觉不穿透全身掩护；距离与目标仍须按场景确认。','This sight does not penetrate total cover; confirm target and distance in the scene.')}</p>}
 {fleshActive(character,combat,'pliable')&&<><label className="block">{l('脱离哪个来源','Escape source')}<select data-testid="flesh-escape-source" className={combatInput} value={effect} onChange={e=>{setEffect(e.target.value);setMovement(false);setNonmagical(false);}}><option value="">—</option>{escapes.map(e=><option key={e.value} value={e.value}>{e.name} · {e.condition}</option>)}</select></label>
 <label className="flex min-h-11 gap-2"><input data-testid="flesh-nonmagical" type="checkbox" checked={nonmagical} onChange={e=>setNonmagical(e.target.checked)}/>{l('若为束缚，确认不是魔法束缚','For restraints, confirm they are nonmagical')}</label>
 <label className="flex min-h-11 gap-2"><input data-testid="flesh-movement" type="checkbox" checked={movement} onChange={e=>setMovement(e.target.checked)}/>{l('确认本次有足够的剩余移动额度','Confirm enough movement remains for this use')}</label>
 <button data-testid="flesh-escape" className={combatButton} disabled={blocked||!!selfConfusionMovementIssue(combat)||!selected||!movement||(selected.condition==='restrained'&&!nonmagical)} onClick={()=>selected&&void resolution.run({ability:'flesh-escape',effectId:selected.id,condition:selected.condition as 'grappled'|'restrained',nonmagical,movementAvailable:true}).then(ok=>{if(ok){setMovement(false);setEffect('');}})}>{l('脱离 · 消耗5尺移动','Escape · 5 ft movement')}</button>
 <label className="block">{l('路径','Route')}<input className={combatInput} value={route} onChange={e=>setRoute(e.target.value)}/></label><label className="block">{l('距离（尺）','Distance (ft)')}<input className={combatInput} type="number" value={feet} onChange={e=>setFeet(e.target.value)}/></label><label className="block">{l('缝隙宽度（英寸）','Gap width (inches)')}<input className={combatInput} type="number" value={inches} min={1} onChange={e=>setInches(e.target.value)}/></label>
 {levitateMovementActive(combat)&&<WalkingSpeedOption zh={zh} value={walkingSpeed} onChange={setWalkingSpeed}/>}
 {levitateMovementActive(combat)&&<label className="flex min-h-11 gap-2"><input data-testid="passage-support" type="checkbox" checked={fixedSupport} onChange={e=>setFixedSupport(e.target.checked)}/>{l('浮空中：通过触及的固定物体或表面推拉移动','Levitated: push or pull against fixed support within reach')}</label>}
 <button className={combatButton} disabled={blocked||isSurprised(combat)||(levitateMovementActive(combat)&&!fixedSupport)||!!selfConfusionMovementIssue(combat)||!movement||!route.trim()||Number(feet)<=0||Number(inches)<1} onClick={()=>void resolution.run({ability:'flesh-move',fixedSupport,walkingSpeed,feet:Number(feet),spaceInches:Number(inches),route,movementAvailable:true}).then(ok=>{if(ok)setMovement(false);})}>{l('记录穿过狭缝','Record movement through gap')}</button></>}
 {!!forms.length&&<><label className="block">{l('经过游戏秒数','Elapsed game seconds')}<input data-testid="flesh-seconds" className={combatInput} type="number" min={1} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label><label className="flex min-h-11 gap-2"><input data-testid="flesh-elapsed" type="checkbox" checked={elapsed} onChange={e=>setElapsed(e.target.checked)}/>{l('确认时间已经过','Confirm time has elapsed')}</label><button data-testid="flesh-time" className={combatButton} disabled={busy||!elapsed||!Number.isInteger(Number(seconds))||Number(seconds)<=0} onClick={()=>void resolution.run({ability:'flesh-time',seconds:Number(seconds),elapsedInGame:true}).then(ok=>{if(ok)setElapsed(false);})}>{l('推进游戏时间','Advance game time')}</button></>}
 {resolution.error&&<p role="alert">{l('操作未完成，请核对状态、移动额度和输入。','Action failed; check conditions, movement budget and inputs.')}</p>}
 </div>;
}
