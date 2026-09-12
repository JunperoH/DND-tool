import {TranceIncomingControls} from './TranceIncomingControls';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {sorceryBonusUsed} from '../../../shared/sorcerer-combat';
import {cannotAct} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function TranceOrderControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer.trance,resolution=useCombatResolution(character,busy,onAction);
 const [minimum,setMinimum]=useState(true),[seconds,setSeconds]=useState('60');
 const unavailable=busy||!combat.classState.ownTurn||cannotAct(character,combat)||character.current_hp!<=0||sorceryBonusUsed(combat);
 return <div data-testid="trance-controls" className="space-y-2">
 <p>{l('附赠动作进入秩序恍惚，持续1分钟。对你的攻击不能受益于优势；自己的攻击、属性检定与豁免可将d20的9或以下视作10。','Enter Trance of Order as a bonus action for 1 minute. Attacks against you cannot benefit from advantage; you can treat your attack, check and save d20 rolls of 9 or lower as 10.')}</p>
 <p data-testid="trance-status">{l(`剩余${state?.remaining??0}秒；${state?.used?'再次使用消耗5术法点':'长休次数可用'}`,`${state?.remaining??0} seconds remain; ${state?.used?'reuse costs 5 sorcery points':'long-rest use available'}`)}</p>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="trance-minimum" type="checkbox" checked={minimum} onChange={e=>setMinimum(e.target.checked)}/>{l('选用低骰按10处理','Choose to treat low d20 rolls as 10')}</label>
 <button data-testid="trance-start" className={combatPrimary} disabled={unavailable} onClick={()=>void resolution.run({ability:'trance-of-order',applyMinimum:minimum})}>{state?.used?l('附赠动作 · 支付5术法点','Bonus action · Pay 5 SP'):l('附赠动作 · 使用秩序恍惚','Bonus action · Enter Trance')}</button>
 {!!state?.remaining&&<button data-testid="trance-change-minimum" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'trance-minimum',applyMinimum:minimum})}>{l('更改后续低骰处理','Change subsequent low-roll handling')}</button>}
 {state&&<label className="block space-y-1">{l('经过的游戏秒数','Elapsed game seconds')}<input data-testid="trance-seconds" className={combatInput} value={seconds} onChange={e=>setSeconds(e.target.value)}/><button data-testid="trance-time" className={combatButton} disabled={busy||!Number.isInteger(Number(seconds))||Number(seconds)<=0||Number(seconds)>2592000} onClick={()=>void resolution.run({ability:'trance-time',seconds:Number(seconds),elapsedInGame:true})}>{l('记录经过时间','Record elapsed time')}</button></label>}
 <p>{l('属性、技能、工具、一般豁免、专注与死亡豁免、法术、普通武器、自定义及天然攻击已保留原骰并计入最低值；受击面板已接入优势禁用，其他场景来源由玩家录入。','Ability, skill, tool, general, concentration and death saves, spell, ordinary weapon, custom and natural attacks retain raw dice and apply the minimum automatically; incoming attacks prevent advantage, with other scene sources entered by the player.')}</p>
 <TranceIncomingControls character={character} zh={zh} busy={busy} onAction={onAction}/>
 {resolution.error&&<p role="alert">{l('未执行，请核对附赠动作、等级与术法点。','Not applied; check your bonus action, level and sorcery points.')}</p>}
 </div>;
}
