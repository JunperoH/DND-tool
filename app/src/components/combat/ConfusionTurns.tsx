import {ConfusionMovementControls} from './ConfusionMovementControls';
import {ConfusionAttackControls} from './ConfusionAttackControls';
import {useState} from 'react';
import {readCombatState} from '../../../shared/combat';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {spellTargetEffectIssue,type SpellSaveSession} from '../../../shared/spell-save-state';
import {confusionDirections} from '../../../shared/confusion-turn-state';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
export function ConfusionTurns({session,index,character,zh,busy,onAction}:{session:SpellSaveSession;index:number;character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const target=session.targets[index],last=target.saves.at(-1),turns=target.confusionTurns??[],l=(a:string,b:string)=>zh?a:b;
 const active=last?.result==='failed'&&last.applied&&!spellTargetEffectIssue(session,index,readCombatState(character.combat_state_json));
 const [roll,setRoll]=useState(''),[direction,setDirection]=useState(''),[names,setNames]=useState(''),[confirmed,setConfirmed]=useState(false),resolution=useCombatResolution(character,busy,onAction);
 const candidates=names.split('\n').map(n=>n.trim()).filter(Boolean),valid=(v:string,max:number)=>!v.trim()||(Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=max);
 const combat=readCombatState(character.combat_state_json),area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='confusion'&&(a.selfTargetIndex??0)===index);
 const ownReady=!area||(combat.classState.ownTurn&&area.selfTurn===combat.classState.turn&&!turns.some(t=>t.ownTurn===combat.classState.turn));
 const pending=turns.some(t=>!t.applied);
 return <div className="space-y-2" data-testid="confusion-turns">
 {active&&area&&!ownReady&&<p>{l('本人行为仅可在自己的回合开始时结算一次。','Your behavior can be resolved once at your own turn start.')}</p>}
 {active&&<><p>{l('困惑持续期间不能使用反应。每次该目标回合开始掷1d10；回合结束可再次进行感知豁免。','While affected, this target cannot take reactions. Roll 1d10 at each target turn start; it can repeat its Wisdom save at turn end.')}</p>
 <label>{l('行为d10（留空自动）','Behavior d10 (blank to roll)')}<input className={combatInput} data-testid="confusion-d10" value={roll} onChange={e=>{setRoll(e.target.value);setDirection('');setConfirmed(false);}}/></label>
 {Number(roll)===1&&<label>{l('方向d8（留空自动）：1北、2东北、3东、4东南、5南、6西南、7西、8西北','Direction d8 (blank to roll): 1 N, 2 NE, 3 E, 4 SE, 5 S, 6 SW, 7 W, 8 NW')}<input className={combatInput} data-testid="confusion-direction" value={direction} onChange={e=>setDirection(e.target.value)}/></label>}
 <label>{l('该目标触及范围内所有生物（每行一名；无人则留空）','All creatures within this target’s reach (one per line; blank if none)')}<textarea className={combatInput} data-testid="confusion-candidates" value={names} onChange={e=>{setNames(e.target.value);setConfirmed(false);}}/></label>
 <label className="flex gap-2"><input type="checkbox" data-testid="confusion-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l(`这是该目标第${(turns.at(-1)?.targetTurn??0)+1}次受影响回合的开始，触及范围内生物名单完整`,`This is affected target turn ${(turns.at(-1)?.targetTurn??0)+1} starting, and every creature in reach is listed`)}</label>
 <button className={combatButton} data-testid="confusion-roll" disabled={busy||!ownReady||pending||!confirmed||!valid(roll,10)||!valid(direction,8)||candidates.length>40||candidates.some(n=>n.length>100)||new Set(candidates.map(n=>n.toLocaleLowerCase())).size!==candidates.length} onClick={()=>void resolution.run({ability:'spell-confusion-turn',castId:session.cast.id,index,saveId:last!.id,targetTurn:(turns.at(-1)?.targetTurn??0)+1,startOfTargetTurn:true,roll:roll.trim()?Number(roll):undefined,direction:Number(roll)===1&&direction.trim()?Number(direction):undefined,candidates,allCreaturesInReach:true}).then(ok=>{if(ok){setConfirmed(false);setRoll('');setDirection('');}})}>{l('结算本回合困惑行为','Resolve this turn’s Confusion behavior')}</button>
 </>}
 {[...turns].reverse().map(t=><div key={t.id} data-testid="confusion-receipt" className="rounded border border-border p-2"><p>{l('目标回合','Target turn')} {t.targetTurn} · d10={t.roll}</p>
 <p>{t.behavior==='wander'?l(`用全部移动力向${confusionDirections[t.direction!-1][0]}移动（d8=${t.direction}），本回合不执行动作。`,`Use all movement toward ${confusionDirections[t.direction!-1][1]} (d8=${t.direction}); take no action this turn.`):t.behavior==='attack'?l(`使用动作近战攻击随机目标：${t.candidates[t.chosen!]}。`,`Use the action for a melee attack against randomly selected ${t.candidates[t.chosen!]}.`):t.behavior==='normal'?l('本回合可正常行动和移动；困惑仍禁止反应。','Act and move normally this turn; Confusion still prevents reactions.'):l('本回合不移动、不执行动作。','Do not move or take actions this turn.')}</p>
 {t.chosen!==null&&<p>{l('随机候选','Random candidates')}: {t.candidates.join(', ')} · {l('采用序号','Selected index')} {t.chosen+1}</p>}
 {area&&t.behavior==='wander'&&<ConfusionMovementControls character={character} session={session} index={index} behavior={t} zh={zh} busy={busy} onAction={onAction}/>}
 {area&&t.behavior==='attack'&&<ConfusionAttackControls character={character} session={session} index={index} behavior={t} zh={zh} busy={busy} onAction={onAction}/>}
 {t.applied?<p>{l('已落实','Applied')}</p>:<button className={combatButton} data-testid="confusion-apply" disabled={busy||!!(area&&combat.classState.ownTurn&&t.ownTurn===combat.classState.turn&&active&&((t.behavior==='attack'&&!t.strike?.damageId)||(t.behavior==='wander'&&!t.movement)))} onClick={()=>void resolution.run({ability:'spell-confusion-applied',castId:session.cast.id,index,behaviorId:t.id,resolvedAtTable:true})}>{l('已在目标卡及地图落实','Applied on target sheet and map')}</button>}</div>)}
 {resolution.error&&<p role="alert">{l('未保存，请核对当前豁免与目标回合。','Not saved; check the current save and target turn.')}</p>}
 </div>;
}
