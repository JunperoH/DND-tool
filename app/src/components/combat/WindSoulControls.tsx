import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {combatAbilityModifier} from '../../../shared/combat-character';
import {cannotAct} from '../../../shared/conditions';
import {windSoulFlight} from '../../../shared/wind-soul';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function WindSoulControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [names,setNames]=useState(''),[confirmed,setConfirmed]=useState(false),[seconds,setSeconds]=useState('3600'),[elapsed,setElapsed]=useState(false),[source,setSource]=useState<'normal'|'surge'>('normal');
 const combat=readCombatState(character.combat_state_json),soul=combat.classState.sorcerer.windSoul,limit=Math.max(0,3+combatAbilityModifier(character,'cha')),targets=names.split('\n').map(s=>s.trim()).filter(Boolean),resolution=useCombatResolution(character,busy,onAction),l=(a:string,b:string)=>zh?a:b;
 return <div className="space-y-2 text-sm" data-testid="wind-soul-controls">
 <p data-testid="wind-soul-flight">{l(`魔法飞行${windSoulFlight(character,combat)??0}尺；免疫闪电与雷鸣伤害`,`Magical flight ${windSoulFlight(character,combat)??0} ft; immune to lightning and thunder damage`)}</p>
 <p>{l(`以动作分享给30尺内至多${limit}个生物，自己降为30尺，所有效果持续1小时。每短休／长休一次。`,`As an action, share with up to ${limit} creatures within 30 ft. Your speed becomes 30 ft; all grants last 1 hour. Once per short or long rest.`)}</p>
 <label className="block">{l('受益者（每行一名）','Recipients (one per line)')}<textarea data-testid="wind-soul-targets" className={combatInput} value={names} onChange={e=>setNames(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="wind-soul-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('受益者均在30尺内；确认分享并接受自身降速一小时','Recipients are within 30 ft; confirm sharing and your reduced speed for one hour')}</label>
 <select className={combatInput} aria-label={l('动作来源','Action source')} value={source} onChange={e=>setSource(e.target.value as typeof source)}><option value="normal">{l('普通动作','Normal action')}</option><option value="surge">{l('动作如潮','Action Surge')}</option></select>
 <button data-testid="wind-soul-share" className={combatPrimary} disabled={busy||cannotAct(character,combat)||!combat.classState.ownTurn||!!soul?.used||!confirmed||targets.length>limit||(source==='normal'?combat.classState.attacks.normalUsed:!combat.classState.attacks.surgeAvailable)} onClick={()=>void resolution.run({ability:'wind-soul',targets,within30:true,source})}>{soul?.used?l('分享次数已用，休息后恢复','Sharing spent; rest to recover'):l('分享飞行 · 动作','Share flight · action')}</button>
 {soul?.share&&<><div data-testid="wind-soul-receipt"><p>{l(`剩余${soul.share.remaining}游戏秒`,`Remaining ${soul.share.remaining} game seconds`)}</p>{soul.share.targets.map(t=><p key={t}>{t}: {soul.share!.remaining?l('30尺魔法飞行','30 ft magical flight'):l('已到期','Expired')}</p>)}</div>
 <p>{l('请将飞行效果同步到受益者角色卡；无需维持在30尺内，也不需要专注。','Apply the grants to recipient sheets. They need not remain within 30 ft; concentration is not required.')}</p>
 <label className="block">{l('经过的游戏秒数','Elapsed game seconds')}<input data-testid="wind-soul-seconds" className={combatInput} type="number" min={1} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="wind-soul-elapsed" type="checkbox" checked={elapsed} onChange={e=>setElapsed(e.target.checked)}/>{l('确认游戏中已实际经过此时间','This time has elapsed in the game')}</label>
 <button data-testid="wind-soul-time" className={combatPrimary} disabled={busy||!elapsed||!Number.isInteger(Number(seconds))||Number(seconds)<=0} onClick={()=>void resolution.run({ability:'wind-soul-time',seconds:Number(seconds),elapsedInGame:true})}>{l('推进时间','Advance time')}</button></>}
 {resolution.error&&<p role="alert">{resolution.error}</p>}
 </div>;
}
