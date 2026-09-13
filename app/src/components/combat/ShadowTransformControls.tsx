import {isSurprised} from '../../../shared/initiative';
import {WalkingSpeedOption} from './WalkingSpeedOption';
import {levitateMovementActive} from '../../../shared/levitate-movement';
import {selfConfusionMovementIssue} from '../../../shared/self-confusion';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {activeUmbral} from '../../../shared/shadow-transform';
import {cannotAct} from '../../../shared/conditions';
import {sorceryBonusUsed} from '../../../shared/sorcerer-combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>;ability:'shadow-walk'|'umbral-form'};
export function ShadowTransformControls({character,zh,busy,onAction,ability}:Props){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer,form=state.umbral,active=activeUmbral(character,combat),resolution=useCombatResolution(character,busy,onAction);
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[feet,setFeet]=useState(30),[origin,setOrigin]=useState<'dim'|'darkness'>('dim'),[destination,setDestination]=useState<'dim'|'darkness'>('dim'),[visible,setVisible]=useState(false);
 const [walkingSpeed,setWalkingSpeed]=useState(false);
 const [fixedSupport,setFixedSupport]=useState(false);
 const [route,setRoute]=useState(''),[move,setMove]=useState(5),[available,setAvailable]=useState(false),[inside,setInside]=useState(false),[position,setPosition]=useState(false),[seconds,setSeconds]=useState(6),[elapsed,setElapsed]=useState(false);
 const turnBlocked=busy||cannotAct(character,combat)||!combat.classState.ownTurn||(character.current_hp??0)<=0,bonusBlocked=turnBlocked||sorceryBonusUsed(combat);
 const event=combat.classState.events.find(e=>e.id===resolution.lastId);
 const checkbox=(id:string,value:boolean,set:(v:boolean)=>void,label:string)=><label className="flex min-h-11 items-start gap-2"><input className="mt-1" data-testid={id} type="checkbox" checked={value} onChange={e=>set(e.target.checked)}/><span>{label}</span></label>;
 return <div className="min-w-0 space-y-3" data-testid="shadow-transform-controls">
 {ability==='shadow-walk'?<>
 {state.surge?.planarPosition&&<p data-testid="shadow-plane">{l('本次传送限于位面：','This teleport stays on plane: ')}{state.surge.planarPosition.plane}</p>}
 <p>{l('附赠动作传送至120尺内可见且未被占据的空间；起点和落点均须为微光或黑暗。','Bonus action: teleport to a visible, unoccupied space within 120 ft. Both origin and destination must be in dim light or darkness.')}</p>
 <label className="block space-y-1">{l('起点','Origin')}<input data-testid="shadow-from" className={combatInput} maxLength={160} value={from} onChange={e=>setFrom(e.target.value)}/></label>
 <label className="block space-y-1">{l('起点光照','Origin light')}<select className={combatInput} value={origin} onChange={e=>setOrigin(e.target.value as typeof origin)}><option value="dim">{l('微光','Dim light')}</option><option value="darkness">{l('黑暗','Darkness')}</option></select></label>
 <label className="block space-y-1">{l('落点','Destination')}<input data-testid="shadow-to" className={combatInput} maxLength={160} value={to} onChange={e=>setTo(e.target.value)}/></label>
 <label className="block space-y-1">{l('落点光照','Destination light')}<select className={combatInput} value={destination} onChange={e=>setDestination(e.target.value as typeof destination)}><option value="dim">{l('微光','Dim light')}</option><option value="darkness">{l('黑暗','Darkness')}</option></select></label>
 <label className="block space-y-1">{l('距离（尺）','Distance (ft)')}<input data-testid="shadow-feet" className={combatInput} type="number" min={0} max={120} value={feet} onChange={e=>setFeet(Number(e.target.value))}/></label>
 {checkbox('shadow-visible',visible,setVisible,l('确认落点可见且未被占据','Confirm destination is visible and unoccupied'))}
 <button data-testid="shadow-walk" className={combatPrimary} disabled={bonusBlocked||!from.trim()||!to.trim()||!visible||feet<0||feet>120} onClick={()=>void resolution.run({ability,destinationPlane:state.surge?.planarPosition?.plane,from,to,feet,originLight:origin,destinationLight:destination,destinationVisibleUnoccupied:true})}>{l('幽影漫步 · 附赠动作','Shadow Walk · bonus action')}</button>
 {state.shadowWalk&&<p data-testid="shadow-walk-receipt">{state.shadowWalk.from} → {state.shadowWalk.to} · {state.shadowWalk.feet} {l('尺','ft')}</p>}
 </>:<>
 <p>{l('6术法点，附赠动作，持续1分钟；对除力场和光耀之外的所有伤害具有抗性。无需专注，失能或死亡结束。','6 SP, bonus action, 1 minute: resistance to all damage except force and radiant. No concentration; ends if incapacitated or dead.')}</p>
 <p data-testid="umbral-status">{active?l(`幽暗形态 · 剩余${form!.remaining}秒`,`Umbral Form · ${form!.remaining}s remaining`):l('幽暗形态未生效','Umbral Form inactive')}</p>
 {form?.ended&&<p>{l('结束原因：','Ended: ')}{({expired:l('时间到期','expired'),incapacitated:l('失能','incapacitated'),'source-lost':l('能力来源失效','feature unavailable'),dismissed:l('主动解除','dismissed')})[form.ended]}</p>}
 <button data-testid="umbral-manifest" className={combatPrimary} disabled={bonusBlocked} onClick={()=>void resolution.run({ability,manifest:true})}>{active?l('重新变化 · 6术法点','Transform again · 6 SP'):l('进入幽暗形态 · 6术法点','Enter Umbral Form · 6 SP')}</button>
 {active&&<button data-testid="umbral-dismiss" className={combatButton} disabled={bonusBlocked} onClick={()=>void resolution.run({ability,manifest:false})}>{l('解除 · 附赠动作','Dismiss · bonus action')}</button>}
 {form?.insideObject&&<p role="status" className="font-semibold">{active?l('当前在物体内：结束自己的回合将承受5点力场伤害。','Currently inside an object: ending your turn deals 5 force damage.'):l('形态已结束，但位置仍在物体内；请按实际裁定处理位置并更新记录。','Form ended while inside an object; resolve your position at the table and update the record.')}</p>}
 {active&&<>
 <p>{l('穿过其他生物或物体视为困难地形；倒地爬行再增加移动消耗。请核对本回合剩余移动。','Moving through creatures or objects counts as difficult terrain; crawling adds further movement cost. Check your remaining movement this turn.')}</p>
 <label className="block space-y-1">{l('穿越路线','Route through creatures or objects')}<input data-testid="umbral-route" className={combatInput} maxLength={160} value={route} onChange={e=>setRoute(e.target.value)}/></label>
 <label className="block space-y-1">{l('穿越距离（尺）','Distance through (ft)')}<input data-testid="umbral-feet" className={combatInput} type="number" min={1} value={move} onChange={e=>setMove(Number(e.target.value))}/></label>
 {checkbox('umbral-available',available,setAvailable,l('确认有足够的剩余移动距离支付费用','Confirm enough movement remains to pay the cost'))}
 {checkbox('umbral-inside',inside,setInside,l('移动结束仍在物体内','Movement ends inside an object'))}
 {levitateMovementActive(combat)&&<WalkingSpeedOption zh={zh} value={walkingSpeed} onChange={setWalkingSpeed}/>}
 {levitateMovementActive(combat)&&<label className="flex min-h-11 gap-2"><input data-testid="passage-support" type="checkbox" checked={fixedSupport} onChange={e=>setFixedSupport(e.target.checked)}/>{l('浮空中：通过触及的固定物体或表面推拉移动','Levitated: push or pull against fixed support within reach')}</label>}
 <button data-testid="umbral-move" className={combatButton} disabled={turnBlocked||isSurprised(combat)||(levitateMovementActive(combat)&&!fixedSupport)||!!selfConfusionMovementIssue(combat)||!route.trim()||!available||move<=0} onClick={()=>void resolution.run({ability:'umbral-move',fixedSupport,walkingSpeed,feet:move,route,movementAvailable:true,endsInsideObject:inside}).then(ok=>{if(ok)setAvailable(false);})}>{l('记录穿越移动','Record movement through')}</button>
 {form?.move&&<p data-testid="umbral-move-receipt">{l(`上次穿越${form.move.feet}尺，消耗${form.move.cost}尺移动：`,`Last moved ${form.move.feet} ft, costing ${form.move.cost} ft movement: `)}{form.move.route}</p>}
 </>}
 {form&&<>
 {checkbox('umbral-position-confirm',position,setPosition,l('按实际位置确认更新物体内／外状态','Confirm an update from your actual position'))}
 <button data-testid="umbral-position" className={combatButton} disabled={busy||!position} onClick={()=>void resolution.run({ability:'umbral-position',insideObject:!form.insideObject,positionConfirmed:true}).then(ok=>{if(ok)setPosition(false);})}>{form.insideObject?l('记录已到物体外','Record now outside objects'):l('记录仍在物体内','Record inside an object')}</button>
 <label className="block space-y-1">{l('经过的游戏秒数','Elapsed game seconds')}<input data-testid="umbral-seconds" className={combatInput} type="number" min={1} value={seconds} onChange={e=>setSeconds(Number(e.target.value))}/></label>
 {checkbox('umbral-elapsed',elapsed,setElapsed,l('确认游戏中已经过这些时间','Confirm this time elapsed in game'))}
 <button data-testid="umbral-time" className={combatButton} disabled={busy||!elapsed||!Number.isInteger(seconds)||seconds<=0} onClick={()=>void resolution.run({ability:'umbral-time',seconds,elapsedInGame:true}).then(ok=>{if(ok)setElapsed(false);})}>{l('推进游戏时间','Advance game time')}</button>
 </>}
 </>}
 {bonusBlocked&&<p>{l('变化和传送需要自己的回合、能够行动及可用附赠动作。','Transformation and teleportation require your own turn, ability to act and an available bonus action.')}</p>}
 {event&&<p role="status">{zh?event.summary:event.summaryEn}</p>}
 {resolution.error&&<p role="alert">{l('操作未完成，请检查资源、回合及当前状态。','Action did not complete; check resources, turn and current state.')}</p>}
 </div>;
}
