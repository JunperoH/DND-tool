import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellRollSession} from '../../../shared/spell-roll-state';
import {readCombatState} from '../../../shared/combat';
import {hasBombardment,bombardmentDice} from '../../../shared/spell-bombardment';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function SpellBombardmentControls({character,session,index,zh,busy,onAction}:{character:CharacterRecord;session:SpellRollSession;index:number;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [selected,setSelected]=useState(''),[raw,setRaw]=useState(''),resolution=useCombatResolution(character,busy,onAction),l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),damage=session.instances[index].damage;
 if(!damage)return null;
 if(damage.bombardment)return <p data-testid="bombardment-receipt">{l('法术轰击','Spell Bombardment')} · 1d{damage.bombardment.sides} = {damage.bombardment.value}</p>;
 if(!hasBombardment(character))return null;
 const dice=bombardmentDice(damage),choice=dice.find(d=>`${d.part}:${d.die}`===selected)??dice[0],valid=!raw.trim()||(Number.isInteger(Number(raw))&&Number(raw)>=1&&!!choice&&Number(raw)<=choice.sides),closed=damage.applied||damage.locked||damage.rolledTurn!==combat.classState.turn||combat.classState.sorcerer.bombardmentTurn===combat.classState.turn;
 return <div className="space-y-2" data-testid="bombardment-controls"><p>{l('法术轰击：选择本次法术掷出最大值的一颗伤害骰，追加同面数一骰；每回合一次。','Spell Bombardment: choose a maximum face rolled for this spell and add one die of the same size; once per turn.')}</p>
 {choice&&<><label className="block space-y-1">{l('触发骰','Trigger die')}<select data-testid="bombardment-die" className={combatInput} value={`${choice.part}:${choice.die}`} onChange={e=>setSelected(e.target.value)}>{dice.map(d=><option key={`${d.part}:${d.die}`} value={`${d.part}:${d.die}`}>{l('分项','Part')} {d.part+1} · {l('骰','die')} {d.die+1} · d{d.sides} = {d.sides}</option>)}</select></label><label className="block space-y-1">{l('追加骰原值（留空自动掷骰）','Additional die (blank to roll automatically)')}<input data-testid="bombardment-raw" className={combatInput} type="number" value={raw} onChange={e=>setRaw(e.target.value)}/></label></>}
 <button data-testid="bombardment-use" className={combatPrimary} disabled={busy||closed||!choice||!valid} onClick={()=>{if(choice)void resolution.run({ability:'spell-bombardment',castId:session.cast.id,index,damageId:damage.id,expectedDamageRevision:damage.revision,part:choice.part,die:choice.die,roll:raw.trim()?Number(raw):undefined});}}>{l('追加法术轰击骰','Add Spell Bombardment die')}</button>
 {closed&&<p>{l('本回合已使用，或该伤害的调整时机已结束。','Already used this turn, or this damage adjustment window has ended.')}</p>}
 {!choice&&<p>{l('没有符合条件的最大骰值。','No eligible maximum die face.')}</p>}
 {resolution.error&&<p role="alert">{l('追加未完成，请核对当前骰点与回合。','Could not add the die; check current damage and turn.')}</p>}
 </div>;
}
