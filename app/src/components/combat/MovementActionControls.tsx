import {hasteLethargy} from '../../../shared/haste-state';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {activeConditions,cannotAct} from '../../../shared/conditions';
import {isSurprised} from '../../../shared/initiative';
import {selfConfusionMovementIssue,selfConfusionTurnIssue} from '../../../shared/self-confusion';
import {standingCost} from '../../../shared/movement-actions';
import {currentMovement} from '../../../shared/movement-budget';
import {actionSourceAvailable,availableSurgeActions} from '../../../shared/surge-actions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
export function MovementActionControls(props:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,props.onAction);
 const [source,setSource]=useState('normal'),[canStand,setCanStand]=useState(false),wild=source!=='normal'&&source!=='surge',choice={source:source==='surge'?'surge' as const:'normal' as const,wildActionId:wild?source:undefined};
 const dashReady=!hasteLethargy(combat)&&(combat.classState.ownTurn||wild)&&!cannotAct(character,combat)&&!isSurprised(combat)&&!selfConfusionTurnIssue(combat)&&actionSourceAvailable(combat,choice);
 const standing=standingCost(character,combat),ledger=currentMovement(combat),prone=activeConditions(character,combat).has('prone'),standReady=combat.classState.ownTurn&&!isSurprised(combat)&&!selfConfusionMovementIssue(combat)&&standing.speed!==null&&standing.speed>0&&standing.cost!==null&&ledger.spent+standing.cost<=standing.speed*(1+ledger.dashes.length);
 return <div className="space-y-2 border-b border-border pb-3"><label className="block">{l('疾走动作来源','Action source for Dash')}<select data-testid="dash-source" className={combatInput} value={source} onChange={e=>setSource(e.target.value)}><option value="normal">{l('普通动作','Normal action')}</option><option value="surge" disabled={!combat.classState.attacks.surgeAvailable}>{l('动作如潮','Action Surge')}</option>{availableSurgeActions(combat).map(r=><option key={r.sourceId} value={r.sourceId}>{l('浪涌立即额外动作','Immediate Wild Magic action')} · {r.sourceId.slice(0,8)}</option>)}</select></label>
 <button data-testid="movement-dash" className={combatButton} disabled={busy||!dashReady} onClick={()=>void resolution.run({ability:'ordinary-dash',...choice})}>{l('使用动作疾走','Use action to Dash')}</button>
 {prone&&<><p data-testid="standing-cost">{standing.cost===null?l('需先确认当前速度','A current speed is required'):l(`起身消耗${standing.cost}尺移动`, `Standing costs ${standing.cost} ft movement`)}</p><label className="flex min-h-11 items-center gap-2"><input data-testid="standing-confirm" type="checkbox" checked={canStand} onChange={e=>setCanStand(e.target.checked)}/>{l('当前位置与效果允许起身','Current position and effects permit standing')}</label><button data-testid="movement-stand" className={combatButton} disabled={busy||!standReady||!canStand} onClick={()=>void resolution.run({ability:'stand-up',canStand:true}).then(ok=>{if(ok)setCanStand(false);})}>{l('起身','Stand up')}</button></>}
 {resolution.error&&<p role="alert">{l('未保存，请核对动作来源、状态与移动额度。','Not saved; check action source, conditions and movement allowance.')}</p>}</div>;
}
