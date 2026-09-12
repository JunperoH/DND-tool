import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct} from '../../../shared/conditions';
import {sorceryBonusUsed} from '../../../shared/sorcerer-combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function StormGuideControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [raining,setRaining]=useState(false),[windy,setWindy]=useState(false),[direction,setDirection]=useState(''),[source,setSource]=useState<'normal'|'surge'>('normal');
 const combat=readCombatState(character.combat_state_json),guide=combat.classState.sorcerer.stormGuide,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction);
 const blocked=busy||cannotAct(character,combat)||!combat.classState.ownTurn,bonusBlocked=blocked||sorceryBonusUsed(combat);
 return <div className="space-y-2 text-sm" data-testid="storm-guide-controls">
 <p>{l('停雨范围为以你为中心的20尺半径球；控风范围为100尺半径球，不能改变风速。无需专注或术法点。','Rain suppression is a 20-ft-radius sphere centered on you; wind control is a 100-ft-radius sphere and does not change wind speed. No concentration or sorcery points.')}</p>
 <p data-testid="storm-guide-rain">{guide?.rain?l('停雨效果生效','Rain suppressed'):l('未启用停雨','Rain suppression inactive')}</p>
 <label className="flex gap-2"><input data-testid="storm-guide-raining" type="checkbox" checked={raining} onChange={e=>setRaining(e.target.checked)}/>{l('当前正在下雨','It is currently raining')}</label>
 <select className={combatInput} aria-label={l('动作来源','Action source')} value={source} onChange={e=>setSource(e.target.value as typeof source)}><option value="normal">{l('普通动作','Normal action')}</option><option value="surge">{l('动作如潮','Action Surge')}</option></select>
 <button data-testid="storm-guide-start-rain" className={combatPrimary} disabled={blocked||!raining||!!guide?.rain||(source==='normal'?combat.classState.attacks.normalUsed:!combat.classState.attacks.surgeAvailable)} onClick={()=>void resolution.run({ability:'storm-guide',mode:'rain',raining:true,source})}>{l('停止降雨 · 动作','Suppress rain · action')}</button>
 <button data-testid="storm-guide-end-rain" className={combatPrimary} disabled={bonusBlocked||!guide?.rain} onClick={()=>void resolution.run({ability:'storm-guide',mode:'end-rain'})}>{l('结束停雨 · 附赠动作','End suppression · bonus action')}</button>
 <label className="flex gap-2"><input data-testid="storm-guide-windy" type="checkbox" checked={windy} onChange={e=>setWindy(e.target.checked)}/>{l('当前正在刮风','It is currently windy')}</label>
 <label className="block">{l('风吹向的方向','Direction the wind blows')}<input data-testid="storm-guide-direction" className={combatInput} maxLength={100} value={direction} onChange={e=>setDirection(e.target.value)}/></label>
 <button data-testid="storm-guide-wind" className={combatPrimary} disabled={bonusBlocked||!windy||!direction.trim()} onClick={()=>void resolution.run({ability:'storm-guide',mode:'wind',windy:true,direction})}>{l('改变风向 · 附赠动作','Change wind · bonus action')}</button>
 <p data-testid="storm-guide-wind-status">{guide?.wind?l(`风向：${guide.wind.direction}；${guide.wind.ownEnds===2||!combat.classState.ownTurn?'持续至下回合结束':'在本回合结束时到期'}`,`Wind: ${guide.wind.direction}; ${guide.wind.ownEnds===2||!combat.classState.ownTurn?'until the end of your next turn':'expires at the end of this turn'}`):l('无风向控制','No wind control')}</p>
 {resolution.error&&<p role="alert">{resolution.error}</p>}
 </div>;
}
