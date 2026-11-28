import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState,type CombatState } from '../../../shared/combat';
import { ownsFoeSlayer,planFoeSlayerAfter } from '../../../shared/foe-slayer';
import { FOE_SLAYER,type FoeSlayerChoice } from '../../../shared/foe-slayer-state';
import { ENEMY_TYPES,enemyTypeLabels } from '../../../shared/ranger-enemy-state';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { useCombatResolution } from './useCombatResolution';
import { RollResult } from './RollResult';
import { combatInput,combatButton,combatPrimary } from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>};
export function FoeSlayerChoiceFields({value,onChange,target,zh}:{value?:FoeSlayerChoice;onChange:(value:FoeSlayerChoice|undefined)=>void;target:string;zh:boolean}){
 const l=(cn:string,en:string)=>zh?cn:en;
 return <div className="min-w-0 space-y-2" data-testid="foe-slayer-choice"><label className="block">{l('屠灭众敌资格','Foe Slayer eligibility')}<select className={combatInput} aria-label={l('屠灭众敌资格','Foe Slayer eligibility')} value={value?.source??''} onChange={e=>onChange(e.target.value==='mark'?{source:'mark',beforeEffects:true}:e.target.value==='enemy'?{source:'enemy',beforeEffects:true,enemy:{target,type:'aberration',confirmed:true}}:undefined)}><option value="">{l('不使用','Do not use')}</option><option value="enemy">{l('已选择的宿敌类型／种族','Chosen Favored Enemy type / race')}</option><option value="mark">{l('本击绑定的宿怨标记','Favored Foe mark bound to this hit')}</option></select></label>
 {value?.source==='enemy'&&<><label className="block">{l('屠灭目标生物类型','Foe Slayer target type')}<select className={combatInput} aria-label={l('屠灭目标生物类型','Foe Slayer target type')} value={value.enemy.type} onChange={e=>onChange({...value,enemy:{...value.enemy,target,type:e.target.value as typeof value.enemy.type,race:''}})}>{[...ENEMY_TYPES,'humanoid' as const].map(type=><option key={type} value={type}>{enemyTypeLabels[type][zh?0:1]}</option>)}</select></label>{value.enemy.type==='humanoid'&&<label className="block">{l('屠灭目标人形种族','Foe Slayer target race')}<input className={combatInput} maxLength={60} value={value.enemy.race??''} onChange={e=>onChange({...value,enemy:{...value.enemy,target,race:e.target.value}})}/></label>}</>}
 </div>;
}
export function FoeSlayerStatus({character,zh}:{character:CharacterRecord;zh:boolean}){
 const combat=readCombatState(character.combat_state_json),bonus=combatAbilityModifier(character,'wis');
 return <p className="text-sm" data-testid="foe-slayer-status">{zh?'每个自己回合一次，命中与伤害共用。武器或法术攻击行可在掷骰前选择，或在结果尚未应用时追加。':'Once on your own turn, shared by attack and damage. Select on the weapon or spell attack row before rolling, or add before the result is applied.'} {zh?'感知调整值':'WIS modifier'} {bonus>=0?'+':''}{bonus} · {combat.classState.usedThisTurn.includes(FOE_SLAYER)?zh?'本回合已使用':'Used this turn':zh?'本回合未使用':'Not used this turn'}</p>;
}
function AfterWindow({window,...props}:Props&{window:CombatState['classState']['foeSlayerWindows'][number]}){
 const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,props.onAction);
 const [choice,setChoice]=useState<FoeSlayerChoice>(),[confirmed,setConfirmed]=useState(false);
 let valid=false;try{valid=!!choice&&!!planFoeSlayerAfter(character,combat,window.roll.id,choice);}catch{/* Inline eligibility explains the disabled action. */}
 const adjustment=window.adjustmentId?combat.history.find(row=>row.id===window.adjustmentId):undefined;
 return <div className="min-w-0 space-y-2 rounded border border-success-edge p-3 text-sm" data-testid={`foe-slayer-window-${window.roll.kind}`}>
 <p>{l('原始结果','Original result')}: {window.roll.total} · {window.attack.target} · {window.roll.kind==='attack'?l('命中','Attack'):l('伤害','Damage')}</p>
 {adjustment?<RollResult record={adjustment} zh={zh}/>:!window.closed&&<><FoeSlayerChoiceFields value={choice} onChange={setChoice} target={window.attack.target} zh={zh}/>
 <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('此结果的效果尚未应用','The effects of this result have not been applied')}</label>
 <button className={combatPrimary} disabled={busy||!valid||!confirmed} onClick={()=>{if(choice)void resolution.run({ability:'foe-slayer-after',rollId:window.roll.id,choice});}}>{l('追加屠灭众敌加值','Add Foe Slayer modifier')}</button>
 <button className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'close-foe-slayer-roll',rollId:window.roll.id,effectsApplied:true})}>{l('效果已应用／关闭追加窗口','Effects applied / close modifier window')}</button>
 {choice&&!valid&&<p>{l('当前等级、回合或目标资格不满足；也可能本回合已使用。','Current level, turn or target is ineligible, or the turn use is spent.')}</p>}</>}
 {resolution.error&&<p role="alert">{l('加值未保存，请检查当前结果和资格。','Modifier not saved; check the current result and eligibility.')}</p>}
 </div>;
}
export function FoeSlayerAfterControls({weaponId,...props}:Props&{weaponId:string}){
 const combat=readCombatState(props.character.combat_state_json);
 if(!ownsFoeSlayer(props.character))return null;
 return <div className="min-w-0 space-y-2" data-testid="foe-slayer-after">{combat.classState.foeSlayerWindows.filter(window=>window.weaponId===weaponId&&window.attack.foe?.turn===combat.classState.turn&&(!window.closed||window.adjustmentId)).map(window=><AfterWindow {...props} window={window} key={window.roll.id}/>)}</div>;
}
