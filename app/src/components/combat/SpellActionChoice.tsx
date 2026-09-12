import type {CharacterRecord} from '../../../shared/character-document';
import {readCombatState} from '../../../shared/combat';
import {availableSurgeActions} from '../../../shared/surge-actions';
import {combatInput} from './styles';
export function SpellActionChoice({character,zh,value,onChange}:{character:CharacterRecord;zh:boolean;value:string;onChange:(value:string)=>void}){
 const combat=readCombatState(character.combat_state_json),records=availableSurgeActions(combat);
 return <label className="block">{zh?'本次施法动作来源':'Action source for this cast'}<select data-testid="spell-wild-action" className={combatInput} value={value} onChange={e=>onChange(e.target.value)}><option value="">{zh?'普通动作':'Normal action'}</option><option value="surge" disabled={!combat.classState.attacks.surgeAvailable}>{zh?'动作如潮':'Action Surge'}</option>{records.map(r=><option key={r.sourceId} value={r.sourceId}>{zh?'浪涌立即额外动作':'Immediate Wild Magic action'} · {r.sourceId.slice(0,8)}</option>)}</select></label>;
}
