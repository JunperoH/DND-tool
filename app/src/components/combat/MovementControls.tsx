import {DimensionDoorMigration} from './DimensionDoorMigration';
import {DimensionDoorScene} from './DimensionDoorScene';
import {DimensionDoorCompanion} from './DimensionDoorCompanion';
import {HasteControls} from './HasteControls';
import {LongstriderControls} from './LongstriderControls';
import {WalkingSpeedOption} from './WalkingSpeedOption';
import {MovementActionControls} from './MovementActionControls';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {MovementLocomotion} from '../../../shared/movement-speeds';
import {ordinaryMovementCost,ordinaryMovementIssue} from '../../../shared/ordinary-movement';
import {currentMovement} from '../../../shared/movement-budget';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function MovementControls(props:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json),ledger=currentMovement(combat),resolution=useCombatResolution(character,busy,props.onAction);
 const [walkingSpeed,setWalkingSpeed]=useState(false);
 const [locomotion,setLocomotion]=useState<MovementLocomotion>('walk'),[feet,setFeet]=useState('5'),[route,setRoute]=useState(''),[difficult,setDifficult]=useState(false),[confirmed,setConfirmed]=useState(false);
 const preview=ordinaryMovementCost(character,combat,locomotion,Number(feet),difficult,walkingSpeed),remaining=preview.speed===null?null:Math.max(0,preview.speed*(1+ledger.dashes.length)-ledger.spent),issue=ordinaryMovementIssue(character,combat);
 const valid=feet.trim()&&Number.isFinite(Number(feet))&&Number(feet)>0&&Number(feet)<=10000&&remaining!==null&&preview.cost<=remaining&&!(preview.prone&&locomotion==='fly');
 return <details data-testid="movement-controls" className="rounded border border-border p-3"><summary>{l('移动','Movement')}</summary><div className="mt-3 space-y-2">
 {combat.turnMode === 'tracked' && <MovementActionControls {...props}/>}
 <LongstriderControls {...props}/>
 <HasteControls {...props}/>
 <DimensionDoorCompanion {...props}/>
 <DimensionDoorScene {...props}/>
 <DimensionDoorMigration {...props}/>
 {combat.turnMode === 'manual' ? <p>{l('移动距离与行动时机由 DM 裁定，无需逐段登记。', 'The DM adjudicates movement and timing; no segment tracking needed.')}</p> : <>
 <p data-testid="movement-budget">{l(`本回合已用${ledger.spent}尺 · 疾走${ledger.dashes.length}次`,`${ledger.spent} ft spent this turn · ${ledger.dashes.length} Dash(es)`)}</p>
 <label className="block">{l('使用速度','Speed to use')}<select data-testid="movement-mode" className={combatInput} value={locomotion} onChange={e=>{setLocomotion(e.target.value as MovementLocomotion);setConfirmed(false);}}>{([['walk','步行／爬行','Walking / crawling'],['climb','攀爬','Climbing'],['swim','游泳','Swimming'],['fly','飞行','Flying']] as const).map(([value,cn,en])=><option key={value} value={value}>{l(cn,en)}</option>)}</select></label>
 {(locomotion==='climb'||locomotion==='swim')&&<WalkingSpeedOption zh={zh} value={walkingSpeed} onChange={v=>{setWalkingSpeed(v);setConfirmed(false);}}/>}
 <p data-testid="movement-remaining">{remaining===null?l('没有已记录的速度来源','No recorded speed source'):l(`剩余${remaining}尺移动力`,`${remaining} ft movement remaining`)}</p>
 <label className="block">{l('移动距离（尺）','Distance (ft)')}<input data-testid="movement-feet" className={combatInput} type="number" min={1} value={feet} onChange={e=>{setFeet(e.target.value);setConfirmed(false);}}/></label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="movement-difficult" type="checkbox" checked={difficult} onChange={e=>{setDifficult(e.target.checked);setConfirmed(false);}}/>{l('此段为困难地形','This segment is difficult terrain')}</label>
 <p>{l(`本段消耗${Number.isFinite(preview.cost)?preview.cost:'—'}尺；不同地形分段登记。`,`This segment costs ${Number.isFinite(preview.cost)?preview.cost:'—'} ft; record different terrain in separate segments.`)}</p>
 <label className="block">{l('路线与终点','Route and destination')}<input data-testid="movement-route" className={combatInput} maxLength={300} value={route} onChange={e=>{setRoute(e.target.value);setConfirmed(false);}}/></label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="movement-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已核对路线通行、空间与地图位置','Route, available space and map position checked')}</label>
 {issue&&<p>{l('当前不能从此入口移动。请核对本人回合、状态；浮空术和困惑术使用各自的移动入口。','Movement is unavailable here. Check your turn and conditions; use the dedicated Levitate or Confusion controls when affected.')}</p>}
 <button data-testid="movement-save" className={combatPrimary} disabled={busy||!!issue||!valid||!route.trim()||!confirmed} onClick={()=>void resolution.run({ability:'ordinary-move',walkingSpeed,locomotion,feet:Number(feet),difficult,route,pathConfirmed:true}).then(ok=>{if(ok)setConfirmed(false);})}>{l('记录移动','Record movement')}</button>
 {resolution.error&&<p role="alert">{l('移动未保存，请核对当前状态与剩余额度。','Movement was not saved; check current state and remaining allowance.')}</p>}
 </>}
 </div></details>;
}
