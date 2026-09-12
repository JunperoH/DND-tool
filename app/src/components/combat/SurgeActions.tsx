import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct} from '../../../shared/conditions';
import {availableSurgeActions} from '../../../shared/surge-actions';
import {useCombatResolution} from './useCombatResolution';
import {combatButton} from './styles';
export function SurgeActions({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction),records=availableSurgeActions(combat);
 const pending=combat.classState.attacks.action;
 return <div className="space-y-2">{records.map(r=><section key={r.sourceId} data-testid="surge-extra-action"><p>{zh?'浪涌额外动作：立即使用，采取其他行动后失效。可在法术行选择此来源施法，或立即开始攻击动作。':'Wild Magic extra action: use immediately; another action ends this opportunity. Select this source on a spell row to cast, or start an Attack action now.'}</p><button data-testid="surge-extra-attack" className={combatButton} disabled={busy||cannotAct(character,combat)||!!pending&&!pending.expired&&pending.strikes.some(s=>!s.damageId)} onClick={()=>void resolution.run({ability:'start-attack-action',source:'other',reason:'Wild Magic Surge',actionAvailable:true,wildActionId:r.sourceId})}>{zh?'立即开始攻击动作':'Start immediate Attack action'}</button></section>)}{resolution.error&&<p role="alert">{zh?'额外动作未开始，请核对当前时机。':'Extra action did not start; check the current opportunity.'}</p>}</div>;
}
