import type {CharacterRecord} from '../../../shared/character-document';
import {readCombatState} from '../../../shared/combat';
import {availableSurgeActions} from '../../../shared/surge-actions';
import {combatInput} from './styles';
export function SurgeActionChoice({character,zh,value,onChange}:{character:CharacterRecord;zh:boolean;value:string;onChange:(value:string)=>void}){
 const records=availableSurgeActions(readCombatState(character.combat_state_json));
 if(!records.length&&!value)return null;
 return <label className="block">{zh?'使用浪涌额外动作':'Use a Wild Magic extra action'}<select data-testid="feature-wild-action" className={combatInput} value={value} onChange={e=>onChange(e.target.value)}><option value="">{zh?'不使用浪涌额外动作':'Do not use a Wild Magic extra action'}</option>{records.map(r=><option key={r.sourceId} value={r.sourceId}>{zh?'立即浪涌动作':'Immediate Wild Magic action'} · {r.sourceId.slice(0,8)}</option>)}</select>{value&&!records.some(r=>r.sourceId===value)&&<span>{zh?'所选浪涌动作已失效。':'The selected Wild Magic action is no longer available.'}</span>}</label>;
}
