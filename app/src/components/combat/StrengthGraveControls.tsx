import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import {hasStrengthGrave} from '../../../shared/strength-grave';
import {readCombatState} from '../../../shared/combat';
import type {DamageOptions} from './DamageModifiers';
import {combatInput} from './styles';
export function StrengthGraveControls({character,zh,options,onChange}:{character:CharacterRecord;zh:boolean;options:DamageOptions;onChange:(next:DamageOptions)=>void}){
 const [raw,setRaw]=useState(options.strengthGrave?.rolls?.join(' ')??'');
 if(!hasStrengthGrave(character))return null;
 const state=readCombatState(character.combat_state_json).classState.sorcerer.grave,choice=options.strengthGrave,l=(a:string,b:string)=>zh?a:b;
 return <div data-testid="strength-grave-controls" className="space-y-2 rounded border p-2">
 <p>{l('终焉之力：伤害将生命降至0时进行魅力豁免，DC为5＋实际受到的伤害。成功改为1生命；只有成功才消耗次数，长休恢复。不能用于光耀伤害或重击。','Strength of the Grave: when damage drops HP to 0, make a CHA save, DC 5 + damage taken. Success leaves 1 HP and spends the use until a long rest. Not available against radiant damage or critical hits.')}</p>
 <p data-testid="strength-grave-availability">{state?.used?l('已成功使用，需长休恢复','Used successfully; long rest required'):l('可用；失败不消耗次数','Ready; failure does not spend the use')}</p>
 <label className="flex gap-2"><input data-testid="strength-grave-enable" type="checkbox" checked={!!choice} disabled={!!state?.used&&!choice} onChange={e=>{setRaw('');onChange({...options,strengthGrave:e.target.checked?{saveMode:'normal'}:undefined});}}/>{l('本次伤害若归零，尝试终焉之力（先选择伤害类型）','Attempt on this damage if HP drops to 0 (select damage type first)')}</label>
 {choice&&<><label>{l('魅力豁免方式','CHA save mode')}<select data-testid="strength-grave-mode" className={combatInput} value={choice.saveMode} onChange={e=>{setRaw('');onChange({...options,strengthGrave:{...choice,saveMode:e.target.value as 'normal'|'advantage'|'disadvantage',rolls:undefined}});}}>{['normal','advantage','disadvantage'].map((m,i)=><option key={m} value={m}>{(zh?['正常','优势','劣势']:['Normal','Advantage','Disadvantage'])[i]}</option>)}</select></label>
 <label>{l('实体d20原骰，空格分隔；留空自动掷骰','Physical d20 results, space separated; blank to roll')}<input data-testid="strength-grave-rolls" className={combatInput} value={raw} onChange={e=>{setRaw(e.target.value);onChange({...options,strengthGrave:{...choice,rolls:e.target.value.trim()?e.target.value.trim().split(/\s+/).map(Number):undefined}});}}/></label>
 <label>{l('其他已结算豁免加值（不含角色自带加值）','Other resolved save modifier (excludes character bonus)')}<input data-testid="strength-grave-bonus" className={combatInput} type="number" min="-100" max="100" value={choice.adjustment?.bonus??0} onChange={e=>onChange({...options,strengthGrave:{...choice,adjustment:Number(e.target.value)?{bonus:Number(e.target.value),reason:choice.adjustment?.reason??''}:undefined}})}/></label>
 {choice.adjustment&&<label>{l('加值来源与已结算骰值','Modifier source and resolved dice')}<input data-testid="strength-grave-reason" className={combatInput} value={choice.adjustment.reason} onChange={e=>onChange({...options,strengthGrave:{...choice,adjustment:{...choice.adjustment!,reason:e.target.value}}})}/></label>}
 </>}
 {state?.last&&<p data-testid="strength-grave-result">{l(`最近豁免 ${state.last.total} / DC ${state.last.dc}：${state.last.passed?'成功，保留1生命':'失败，未消耗次数'}`,`Last save ${state.last.total} / DC ${state.last.dc}: ${state.last.passed?'success, retained 1 HP':'failed, use not spent'}`)}</p>}
 </div>;
}
