import {useEffect,useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {ReincarnationAction} from '../../../shared/reincarnation-action';
import type {ReincarnationState} from '../../../shared/reincarnation-state';
import {readCombatState} from '../../../shared/combat';
import {pendingReincarnation} from '../../../shared/reincarnation';
import {api,type RaceSummary} from '../../lib/api';
import {ruleLabel,type RuleLabel} from '../../lib/rule-labels';
import {useCombatResolution} from './useCombatResolution';
import {ReincarnationBody} from './ReincarnationBody';
import {combatButton,combatInput,combatPrimary} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>;onReincarnation:(action:ReincarnationAction)=>Promise<boolean>};
type Event=ReincarnationState['events'][number];

export function ReincarnationChoice({character,zh,busy,onAction,recordId}:Omit<Props,'onReincarnation'>&{recordId:string}){
 const l=(a:string,b:string)=>zh?a:b,[repeat,setRepeat]=useState<''|'once'|'within-minute'>(''),resolution=useCombatResolution(character,busy,onAction);
 return <section data-testid="reincarnation-choice" className="min-w-0 space-y-2 rounded border p-3"><h4>{l('转生保护 · 一分钟','Reincarnate protection · one minute')}</h4>
 <p>{l('真正死亡时立即结算转生；倒地不触发。新身体、灵魂意愿与恢复生命在死亡后确认。','Resolve Reincarnate immediately on actual death; falling unconscious does not trigger it. Confirm the new body, soul decision and restored HP after death.')}</p>
 <label className="block">{l('DM裁定：持续期间的触发次数','DM ruling: repeat triggers during the minute')}<select data-testid="reincarnation-repeat" className={combatInput} value={repeat} onChange={e=>setRepeat(e.target.value as typeof repeat)}><option value="">{l('请选择','Choose')}</option><option value="once">{l('仅触发一次','Once only')}</option><option value="within-minute">{l('有效期内每次死亡均触发','Each death within the duration')}</option></select></label>
 <button data-testid="reincarnation-begin" className={combatPrimary} disabled={busy||!repeat} onClick={()=>repeat&&void resolution.run({ability:'wild-surge-effect',id:recordId,reincarnation:{repeat}})}>{l('开启转生保护','Begin Reincarnate protection')}</button>
 {resolution.error&&<p role="alert">{l('未能开启保护，请刷新后重试。','Protection was not saved; refresh and retry.')}</p>}</section>;
}

export function SurgeReincarnation(props:Props){
 const state=readCombatState(props.character.combat_state_json).classState.sorcerer.surge?.reincarnation;
 return state?<ReincarnationRecord {...props} state={state}/>:null;
}
function ReincarnationRecord({character,zh,busy,onAction,onReincarnation,state}:Props&{state:ReincarnationState}){
 const l=(a:string,b:string)=>zh?a:b,[labels,setLabels]=useState<RuleLabel[]>([]),[seconds,setSeconds]=useState('60'),resolution=useCombatResolution(character,busy,onAction),pending=pendingReincarnation(state);
 useEffect(()=>{let active=true;void Promise.all([api.getRuleLabels(),api.getRaces()]).then(([data,races])=>{if(active)setLabels([...races,...races.flatMap(race=>race.subraces),...data]);}).catch(()=>{});return()=>{active=false;};},[]);
 const bodyName=(event:Event)=>'selected'in event?ruleLabel(event.selected.body.subraceId??event.selected.body.raceId,labels,zh?'zh':'en'):'';
 return <section data-testid="reincarnation-record" className="min-w-0 space-y-3 rounded border p-3"><h4>{l('浪涌转生','Surge Reincarnate')}</h4>
 {state.windows.map(window=><p data-testid="reincarnation-window" key={window.id}>{window.seconds>0?l(`剩余 ${window.seconds} 秒`,`Remaining ${window.seconds} seconds`):l('保护已到期','Protection expired')} · {window.repeat==='once'?l('单次触发','Once only'):l('期间可再次触发','May trigger again within duration')} · {l(`已触发 ${window.triggered} 次`,`Triggered ${window.triggered} time(s)`)}</p>)}
 {!pending&&state.windows.some(window=>window.seconds>0)&&<div className="space-y-2"><label className="block">{l('经过的游戏时间（秒）','Elapsed game time (seconds)')}<input data-testid="reincarnation-seconds" className={combatInput} type="number" min={1} max={2592000} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label><button data-testid="reincarnation-time" className={combatButton} disabled={busy||!Number.isInteger(Number(seconds))||Number(seconds)<1||Number(seconds)>2592000} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:Number(seconds),elapsedInGame:true})}>{l('推进游戏时间','Advance game time')}</button></div>}
 {pending&&<p>{l('必须先完成这次即时转生，再继续行动或休息。新身体为成年身体，职业资源保持原有消耗。','Complete this immediate Reincarnate before continuing actions or rests. The new body is adult; class resources retain their spending.')}</p>}
 {pending?.status==='pending-soul'&&<SoulDecision key={pending.id} character={character} zh={zh} busy={busy} onReincarnation={onReincarnation} event={pending}/>}
 {pending?.status==='pending-body'&&<ReincarnationBody key={pending.id} character={character} zh={zh} busy={busy} onReincarnation={onReincarnation} event={pending} labels={labels}/>}
 {state.events.filter(event=>event.status==='failed'||event.status==='revived').map(event=><div key={event.id} className="rounded bg-muted/30 p-2" data-testid="reincarnation-outcome">{event.status==='revived'?<><p>{l('已转生','Reincarnated')} · {bodyName(event)} · {event.hitPoints}/{event.maxHp} HP</p><p>{event.hpRuling}</p></>:event.status==='failed'?<p>{l('未返回','Did not return')} · {event.reason==='not-humanoid'?l('死者不是类人生物','The dead creature is not humanoid'):event.reason==='unwilling'?l('灵魂不愿返回','The soul is unwilling'):l('灵魂不自由','The soul is not free')}</p>:null}{'selected'in event&&<p>{event.selected.roll!==null?`d100 = ${event.selected.roll}`:event.selected.ruling}</p>}</div>)}
 {resolution.error&&<p role="alert">{l('计时未更新，请刷新后重试。','Time was not updated; refresh and retry.')}</p>}</section>;
}
function SoulDecision({character,zh,busy,onReincarnation,event}:Pick<Props,'character'|'zh'|'busy'|'onReincarnation'>&{event:Extract<Event,{status:'pending-soul'}>}){
 const l=(a:string,b:string)=>zh?a:b,[decision,setDecision]=useState(''),[confirmed,setConfirmed]=useState(false),[mode,setMode]=useState('roll'),[dice,setDice]=useState(''),[races,setRaces]=useState<RaceSummary[]>([]),[raceId,setRaceId]=useState(''),[subraceId,setSubraceId]=useState(''),[ruling,setRuling]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{let active=true;void api.getRaces().then(data=>{if(active)setRaces(data);}).catch(()=>{});return()=>{active=false;};},[]);
 const race=races.find(row=>row.id===raceId),validDice=!dice.trim()||(Number.isInteger(Number(dice))&&Number(dice)>=1&&Number(dice)<=100);
 const valid=decision==='return'?confirmed&&(mode==='roll'?validDice:!!raceId&&!!ruling.trim()):['not-humanoid','soul-not-free','unwilling'].includes(decision);
 async function save(){
  const choice:ReincarnationAction&{type:'soul'}={type:'soul',requestId:crypto.randomUUID(),expectedRevision:character.revision??0,eventId:event.id,choice:decision==='return'?{returns:true,humanoid:true,soulFree:true,willing:true,body:mode==='roll'?{kind:'roll',roll:dice.trim()?Number(dice):undefined}:{kind:'dm',body:{raceId,subraceId:subraceId||null},ruling}}:{returns:false,reason:decision as 'not-humanoid'|'soul-not-free'|'unwilling'}};
  setError(!await onReincarnation(choice));
 }
 return <div className="space-y-2" data-testid="reincarnation-soul"><h5>{l('死亡后的资格与灵魂决定','Eligibility and soul decision after death')}</h5><label className="block">{l('转生决定','Return decision')}<select data-testid="reincarnation-decision" className={combatInput} value={decision} onChange={e=>setDecision(e.target.value)}><option value="">{l('请选择','Choose')}</option><option value="return">{l('返回新身体','Return in a new body')}</option><option value="not-humanoid">{l('死者不是类人生物','Not a humanoid')}</option><option value="soul-not-free">{l('灵魂不自由','Soul not free')}</option><option value="unwilling">{l('灵魂不愿返回','Soul unwilling')}</option></select></label>
 {decision==='return'&&<><label className="flex gap-2"><input data-testid="reincarnation-eligible" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('确认死者为类人生物，灵魂自由且愿意返回','Confirm a dead humanoid whose soul is free and willing to return')}</label><label className="block">{l('新身体决定方式','Choose the new body by')}<select data-testid="reincarnation-body-mode" className={combatInput} value={mode} onChange={e=>setMode(e.target.value)}><option value="roll">{l('转生表 d100','Reincarnate table d100')}</option><option value="dm">{l('DM指定种族','DM-selected race')}</option></select></label>
 {mode==='roll'?<label className="block">{l('d100（留空自动掷骰）','d100 (leave blank to roll automatically)')}<input data-testid="reincarnation-die" className={combatInput} type="number" min={1} max={100} value={dice} onChange={e=>setDice(e.target.value)}/></label>:<><label className="block">{l('种族','Race')}<select data-testid="reincarnation-race" className={combatInput} value={raceId} onChange={e=>{setRaceId(e.target.value);setSubraceId('');}}><option value="">{l('请选择','Choose')}</option>{races.map(row=><option key={row.id} value={row.id}>{zh?row.name_zh||row.name_en:row.name_en}</option>)}</select></label>{!!race?.subraces.length&&<label className="block">{l('亚种族（依种族规则选择）','Subrace (as required by race rules)')}<select data-testid="reincarnation-subrace" className={combatInput} value={subraceId} onChange={e=>setSubraceId(e.target.value)}><option value="">{l('未选择','Not selected')}</option>{race.subraces.map(row=><option key={row.id} value={row.id}>{zh?row.name_zh||row.name_en:row.name_en}</option>)}</select></label>}<label className="block">{l('DM裁定说明','DM ruling')}<input data-testid="reincarnation-body-ruling" className={combatInput} maxLength={500} value={ruling} onChange={e=>setRuling(e.target.value)}/></label></>}
 <p>{l('保存后固定该身体，不能通过刷新或重试重掷。','Saving freezes this body; refreshing or retrying cannot reroll it.')}</p></>}
 <button data-testid="reincarnation-soul-save" className={combatPrimary} disabled={busy||!valid} onClick={()=>void save()}>{l('保存灵魂决定','Save soul decision')}</button>{error&&<p role="alert">{l('决定未保存，请核对种族及必选亚种族，或刷新角色后重试。','Decision was not saved; check the race and required subrace, or refresh the character and retry.')}</p>}</div>;
}
