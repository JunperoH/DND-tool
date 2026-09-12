import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {hasShadowDarkness} from '../../../shared/shadow-magic';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput} from './styles';
export function ShadowDarknessStatus({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}){
 const [seconds,setSeconds]=useState('60'),[confirmed,setConfirmed]=useState(false);
 const {error,run}=useCombatResolution(character,busy,onAction),combat=readCombatState(character.combat_state_json);
 const last=combat.classState.spellCasts.find(c=>c.spellId==='darkness');
 const effect=combat.classState.sorcerer.shadowDarkness;
 const active=!!effect&&effect.castId===combat.concentrationCastId&&combat.concentration==='darkness'&&effect.remainingSeconds>0;
 if(!hasShadowDarkness(character)&&!active)return null;
 const l=(cn:string,en:string)=>zh?cn:en;
 return <div data-testid="shadow-darkness-status" className="space-y-2 text-sm">
 <p>{l('赠送黑暗术不占术士已知法术名额。法术位施放不会赋予看穿魔法黑暗的能力。','Darkness is a bonus known spell. Casting with a spell slot does not grant sight through magical darkness.')}</p>
 {last?.shadowDarkness&&<p data-testid="shadow-darkness-receipt">{l(`最近以幽暗之瞳施放：2环，合计消耗${last.sorceryPoints}术法点，未扣法术位。`,`Last Eyes of the Dark cast: level 2, ${last.sorceryPoints} total sorcery points, no spell slot spent.`)}</p>}
 <p data-testid="shadow-darkness-sight">{active?l(`幽暗之瞳：可看穿本次黑暗术；剩余${effect.remainingSeconds}游戏秒，仍需专注。`,`Eyes of the Dark: see through this Darkness; ${effect.remainingSeconds} game seconds remaining, concentration required.`):l('当前没有术法点施放的黑暗术可视效果。','No active sight from a sorcery-point Darkness cast.')}</p>
 {active&&<><label>{l('经过秒数','Elapsed seconds')}<input data-testid="shadow-darkness-seconds" className={combatInput} type="number" min="1" value={seconds} onChange={e=>setSeconds(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="shadow-darkness-elapsed" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('确认游戏时间已经过','Confirm this game time has elapsed')}</label>
 <button data-testid="shadow-darkness-time" className={combatButton} disabled={busy||!confirmed||!Number.isInteger(Number(seconds))||Number(seconds)<=0} onClick={()=>void run({ability:'shadow-darkness-time',seconds:Number(seconds),elapsedInGame:true})}>{l('推进时间','Advance time')}</button></>}
 {error&&<p role="alert">{l('操作未保存，请重试。','Not saved. Please retry.')}</p>}
 </div>;
}
