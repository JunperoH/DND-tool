import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function TidesControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [kind,setKind]=useState<'attack'|'check'|'save'>('attack'),l=(a:string,b:string)=>zh?a:b,state=readCombatState(character.combat_state_json).classState.sorcerer.tides,resolution=useCombatResolution(character,busy,onAction),labels={attack:l('攻击检定','Attack roll'),check:l('属性检定','Ability check'),save:l('豁免','Saving throw')};
 return <div className="space-y-2" data-testid="tides-controls"><p>{l('为一次攻击、属性检定或豁免获得优势，长休恢复。先选类别，再在对应入口掷骰；实际掷骰才消耗。','Gain advantage on one attack roll, ability check or saving throw; recharges on a long rest. Select the kind, then roll in its entry; rolling spends the use.')}</p>
 <p data-testid="tides-status">{state?.used?l('已使用，等待长休或符合规则的DM浪涌','Spent; awaiting a long rest or qualifying DM surge'):state?.armed?l(`待用于：${labels[state.armed]}`,`Selected for: ${labels[state.armed]}`):l('可使用','Available')}</p>
 <label className="block space-y-1">{l('下一次检定类别','Next roll kind')}<select data-testid="tides-kind" className={combatInput} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{Object.entries(labels).map(([value,text])=><option key={value} value={value}>{text}</option>)}</select></label>
 <button data-testid="tides-arm" className={combatPrimary} disabled={busy||state?.used} onClick={()=>void resolution.run({ability:'tides-of-chaos',kind})}>{l('为下次检定选用混乱之潮','Select Tides for next roll')}</button>
 {state?.armed&&<button data-testid="tides-cancel" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'tides-of-chaos',kind:null})}>{l('取消待用','Cancel selection')}</button>}
 <p>{l('使用已关联角色动作的攻击、属性检定（含先攻）或豁免入口；独立本地骰组不会消耗此次数。','Use tracked character attack, ability-check (including initiative) or saving-throw entries; independent local dice do not spend this use.')}</p>
 {state?.last&&<p>{l('上次关联检定：','Last linked roll: ')}{labels[state.last.kind]}</p>}
 {resolution.error&&<p role="alert">{l('选择未完成，请刷新核对可用次数。','Selection failed; refresh and check the available use.')}</p>}
 </div>;
}
