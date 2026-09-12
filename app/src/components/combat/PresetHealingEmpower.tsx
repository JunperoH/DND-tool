import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellRollSession} from '../../../shared/spell-roll-state';
import {readCombatState} from '../../../shared/combat';
import {ownsEmpoweredHealing} from '../../../shared/spell-healing';
import {SORCERY_POINTS} from '../../../shared/sorcerer-combat';
import {cannotAct} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function PresetHealingEmpower({character,session,index,zh,busy,onAction}:{character:CharacterRecord;session:SpellRollSession;index:number;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [selected,setSelected]=useState<string[]>([]),[raw,setRaw]=useState(''),[confirmed,setConfirmed]=useState(false),resolution=useCombatResolution(character,busy,onAction),combat=readCombatState(character.combat_state_json),damage=session.instances[index].damage,l=(cn:string,en:string)=>zh?cn:en;
 if(!damage?.healing?.length)return null;
 if(damage.healingEmpowered)return <p data-testid="preset-healing-empowered">{l('强效治疗已使用；原骰','Empowered Healing used; original dice')} {damage.healing.map(p=>`[${p.dice.map(d=>d.original).join(', ')}]`).join(' + ')}</p>;
 if(!ownsEmpoweredHealing(character)||damage.healingApplied||!damage.healingWindow?.open||damage.healingWindow.turn!==combat.classState.turn||cannotAct(character,combat)||combat.classState.sorcerer.healingUsedTurn===combat.classState.turn)return null;
 const dice=selected.map(k=>{const [part,die]=k.split(':').map(Number);return {part,die};}),rolls=raw.trim()?raw.trim().split(/[\s,，]+/).map(Number):[],resource=JSON.parse(character.feature_resources_json||'{}')[SORCERY_POINTS];
 const valid=!raw.trim()||rolls.length===dice.length&&rolls.every((v,i)=>Number.isInteger(v)&&v>=1&&v<=damage.healing![dice[i].part].sides);
 return <div data-testid="preset-healing-empower" className="space-y-2"><p>{l('强效治疗：选择治疗骰重掷，消耗1术法点；不改动伤害骰。','Empowered Healing: select healing dice to reroll for 1 sorcery point; damage dice are unchanged.')}</p>
 {damage.healing.flatMap((p,part)=>p.dice.map((v,die)=>{const key=`${part}:${die}`;return <label key={key} className="inline-flex min-h-11 items-center gap-2 pr-3"><input data-testid={`preset-healing-die-${part}-${die}`} type="checkbox" checked={selected.includes(key)} onChange={e=>setSelected(e.target.checked?[...selected,key]:selected.filter(k=>k!==key))}/>{zh?p.name:p.nameEn||p.name} {die+1}: {v.value} (d{p.sides})</label>;}))}
 <label className="flex min-h-11 items-center gap-2"><input data-testid="preset-healing-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('这些是本次法术实际恢复生命的原骰，刚掷出且尚未应用；不含药水或其他能力','These are this spell’s just-rolled healing dice, not yet applied; no potions or other abilities')}</label>
 <label className="block">{l('替换骰（按选择顺序，留空自动）','Replacement dice (selection order; blank to roll)')}<input data-testid="preset-healing-replacements" className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/></label>
 <button data-testid="empower-preset-healing" className={combatPrimary} disabled={busy||!confirmed||!dice.length||!valid||!resource||resource.used>=resource.max} onClick={()=>void resolution.run({ability:'empower-preset-healing',castId:session.cast.id,index,damageId:damage.id,expectedHealingRevision:damage.healingRevision,spellHealingDice:true,stillResolving:true,dice,rolls:raw.trim()?rolls:undefined})}>{l('使用强效治疗','Use Empowered Healing')}</button>
 {resolution.error&&<p role="alert">{l('未保存，请检查治疗骰、时机和术法点。','Not saved: check healing dice, timing and sorcery points.')}</p>}</div>;
}
