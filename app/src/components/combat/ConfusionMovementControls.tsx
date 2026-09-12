import {isSurprised} from '../../../shared/initiative';
import {WalkingSpeedOption} from './WalkingSpeedOption';
import type {z} from 'zod';
import {confusionRouteSegmentSchema} from '../../../shared/confusion-turn-state';
import {levitateMovementActive} from '../../../shared/levitate-movement';
import {useState} from 'react';
import {currentMovement} from '../../../shared/movement-budget';
import {movementLocomotion,type MovementLocomotion} from '../../../shared/movement-speeds';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellSaveSession} from '../../../shared/spell-save-state';
import {readCombatState} from '../../../shared/combat';
import {confusionDirections} from '../../../shared/confusion-turn-state';
import {selfConfusionActive} from '../../../shared/self-confusion';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
type Behavior=NonNullable<SpellSaveSession['targets'][number]['confusionTurns']>[number];
export function ConfusionMovementControls({character,session,index,behavior,zh,busy,onAction}:{character:CharacterRecord;session:SpellSaveSession;index:number;behavior:Behavior;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction),combat=readCombatState(character.combat_state_json),receipt=behavior.movement;
 const [priorSegments,setPriorSegments]=useState<z.infer<typeof confusionRouteSegmentSchema>[]>([]);
 const draftCost=priorSegments.reduce((sum,segment)=>sum+segment.cost,0);
 const [walkingSpeed,setWalkingSpeed]=useState(false);
 const [fixedSupport,setFixedSupport]=useState(false);
 const [locomotion,setLocomotion]=useState<MovementLocomotion>('walk'),[feet,setFeet]=useState(''),[cost,setCost]=useState(''),[route,setRoute]=useState(''),[basis,setBasis]=useState(''),[obstacle,setObstacle]=useState(''),[confirmed,setConfirmed]=useState(false),[mode,setMode]=useState<'walk'|'umbral'|'pliable'|'other'>('walk'),[inside,setInside]=useState(false);
 const ledger=currentMovement(combat),speed=movementLocomotion(character,combat,locomotion,walkingSpeed).speed,budget=isSurprised(combat)?'0':speed===null?'':String(Math.max(0,speed*(1+ledger.dashes.length)-ledger.spent-draftCost));
 const segmentValid=[budget,feet,cost].every(v=>v.trim()&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=10000)&&Number(cost)<=Number(budget)&&Number(cost)>=Number(feet);
 const valid=segmentValid&&(!isSurprised(combat)||!!obstacle.trim())&&(Number(cost)===Number(budget)||!!obstacle.trim());
 const segment={walkingSpeed,mode,locomotion,fixedSupport,budget:Number(budget),feet:Number(feet),cost:Number(cost),route,basis,endsInsideObject:mode==='umbral'?inside:undefined};
 const ready=segmentValid&&!!route.trim()&&!!basis.trim()&&confirmed&&(Number(feet)===0||!levitateMovementActive(combat)||(fixedSupport&&locomotion==='climb'));
 const active=!receipt&&!behavior.applied&&behavior.ownTurn===combat.classState.turn&&combat.classState.ownTurn&&selfConfusionActive(combat,session.cast.id);
 return <div data-testid="confusion-movement" className="space-y-2">
 {receipt&&<p data-testid="confusion-movement-receipt">{l('移动','Movement')}: {receipt.feet+(receipt.priorSegments??[]).reduce((sum,part)=>sum+part.feet,0)} ft · {l('消耗','Spent')} {receipt.cost+(receipt.priorSegments??[]).reduce((sum,part)=>sum+part.cost,0)} ft{!receipt.priorSegments?.length&&<> · {receipt.route}</>} · {receipt.obstacle}</p>}
 {receipt?.priorSegments?.length? [...receipt.priorSegments,receipt].map((part,i)=><p key={i}>{i+1}. {part.route} · {part.feet} ft · {l('消耗','Spent')} {part.cost} ft · {part.basis}</p>):null}
 {active&&<>{isSurprised(combat)&&<p data-testid="confusion-surprise">{l('突袭期间无法使用移动力。距离和消耗填0，并记录受阻原因。','Surprise prevents movement. Enter zero distance and cost, and record the reason.')}</p>}<p>{l(`按地图向${confusionDirections[behavior.direction!-1][0]}用尽本回合移动力；地形、爬行、移动方式与障碍需在桌上核对。`,`Use this turn’s movement toward ${confusionDirections[behavior.direction!-1][1]} on the map. Verify terrain, crawling, movement modes and obstacles at the table.`)}</p>
 {priorSegments.length>0&&<div data-testid="confusion-move-draft"><p>{l('待保存路线（尚未扣除移动力）','Route draft (movement not yet spent)')}</p>{priorSegments.map((part,i)=><p key={i}>{i+1}. {part.route} · {part.feet} ft · {l('消耗','Spent')} {part.cost} ft</p>)}<button className={combatButton} disabled={busy} onClick={()=>{setPriorSegments([]);setConfirmed(false);}}>{l('清空分段重新填写','Clear route segments')}</button></div>}
 <label>{l('移动方式','Movement mode')}<select className={combatInput} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="walk">{l('普通路线','Ordinary route')}</option><option value="umbral">{l('幽暗形态穿越','Umbral passage')}</option><option value="pliable">{l('血肉启示狭缝','Pliable-body passage')}</option></select></label>
 <label>{l('使用速度','Speed to use')}<select data-testid="confusion-move-locomotion" className={combatInput} value={locomotion} onChange={e=>setLocomotion(e.target.value as MovementLocomotion)}>{([['walk','步行','Walking'],['climb','攀爬','Climbing'],['swim','游泳','Swimming'],['fly','飞行','Flying']] as const).map(([value,cn,en])=><option key={value} value={value}>{l(cn,en)}</option>)}</select></label><p>{l(`本回合已消耗${ledger.spent}尺移动；没有已记录的速度来源时不能保存。`,`${ledger.spent} ft already spent this turn; a recorded speed source is required.`)}</p><label>{l('剩余移动力（尺）','Remaining movement (ft)')}<input data-testid="confusion-move-budget" className={combatInput} value={budget} readOnly/></label>
 {(locomotion==='climb'||locomotion==='swim')&&<WalkingSpeedOption zh={zh} value={walkingSpeed} onChange={v=>{setWalkingSpeed(v);setConfirmed(false);}}/>}
 {levitateMovementActive(combat)&&<label className="flex min-h-11 gap-2"><input data-testid="confusion-fixed-support" type="checkbox" checked={fixedSupport} onChange={e=>setFixedSupport(e.target.checked)}/>{l('浮空中：选择攀爬速度，通过触及的固定支撑推拉','Levitated: select Climbing and push or pull against fixed support within reach')}</label>}
 <label>{l('实际移动距离（尺）','Distance moved (ft)')}<input data-testid="confusion-move-feet" className={combatInput} value={feet} onChange={e=>setFeet(e.target.value)}/></label>
 <label>{l('移动消耗（尺）','Movement spent (ft)')}<input data-testid="confusion-move-cost" className={combatInput} value={cost} onChange={e=>setCost(e.target.value)}/></label>
 <label>{l('路线与终点','Route and destination')}<input data-testid="confusion-move-route" className={combatInput} maxLength={300} value={route} onChange={e=>setRoute(e.target.value)}/></label>
 <label>{l('移动力及消耗依据','Basis for movement budget and cost')}<input data-testid="confusion-move-basis" className={combatInput} maxLength={300} value={basis} onChange={e=>setBasis(e.target.value)}/></label>
 <label>{l('无法继续移动的障碍（未用尽时必填）','Obstacle preventing further movement (required if movement remains)')}<input data-testid="confusion-move-obstacle" className={combatInput} maxLength={300} value={obstacle} onChange={e=>setObstacle(e.target.value)}/></label>
 {mode==='umbral'&&<label><input type="checkbox" checked={inside} onChange={e=>setInside(e.target.checked)}/>{l('结束时仍在物体内','Ends inside an object')}</label>}
 <label className="flex gap-2"><input data-testid="confusion-move-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已按指定方向结算地图移动，全部移动额度或阻挡原因已核对','Resolved movement in the required direction on the map; all movement or blocking obstacles accounted for')}</label>
 <button data-testid="confusion-move-add" className={combatButton} disabled={busy||!ready||Number(feet)<=0||priorSegments.length>=19} onClick={()=>{setPriorSegments([...priorSegments,segment]);setFeet('');setCost('');setRoute('');setBasis('');setObstacle('');setConfirmed(false);}}>{l('加入此段，继续填写下一段','Add segment and continue route')}</button>
 <button data-testid="confusion-move-save" className={combatButton} disabled={busy||(Number(feet)>0&&levitateMovementActive(combat)&&(!fixedSupport||locomotion!=='climb'))||!valid||!route.trim()||!basis.trim()||!confirmed} onClick={()=>void resolution.run({ability:'spell-confusion-move',walkingSpeed,priorSegments:priorSegments.length?priorSegments:undefined,castId:session.cast.id,index,behaviorId:behavior.id,direction:behavior.direction!,mode,locomotion,fixedSupport,budget:Number(budget),feet:Number(feet),cost:Number(cost),route,basis,obstacle,endsInsideObject:mode==='umbral'?inside:undefined,allMovementAccounted:true})}>{l('保存指定方向移动','Save required-direction movement')}</button>
 </>}
 {resolution.error&&<p role="alert">{l('未保存，请核对移动方向、消耗、当前状态与依据。','Not saved; check direction, costs, current state and basis.')}</p>}
 </div>;
}
