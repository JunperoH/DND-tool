import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellSaveSession} from '../../../shared/spell-save-state';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatButton} from './styles';
export function GreaseSelfControls({character,session,zh,busy,onAction}:{character:CharacterRecord;session:SpellSaveSession;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const area=readCombatState(character.combat_state_json).classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease'),resolution=useCombatResolution(character,busy,onAction),l=(a:string,b:string)=>zh?a:b;
 const [inside,setInside]=useState(false);
 if(!area)return null;
 const active=area.seconds>0&&!area.ending,state=area.greaseSelf,linked=typeof area.selfTargetIndex==='number';
 const position=(value:'entered'|'left'|'inside'|'outside')=>resolution.run({ability:'spell-grease-position',castId:session.cast.id,position:value,positionConfirmed:true});
 return <div data-testid="grease-self-controls" className="space-y-2">
 {linked&&<><p data-testid="grease-self-position">{!state?l('本人当前位置尚未恢复。','Your current position has not been restored.'):state.inside?l('本人在区域内','Self is inside'):l('本人在区域外','Self is outside')}</p>
 <p data-testid="grease-pending">{l('待结算触发','Pending triggers')}: {state?.events.filter(e=>!e.saveId).length??0}</p>
 {active&&(state?<button className={combatButton} data-testid="grease-position-change" disabled={busy} onClick={()=>void position(state.inside?'left':'entered')}>{state.inside?l('本人已实际离开区域','I actually left the area'):l('本人已实际进入区域','I actually entered the area')}</button>:<><button className={combatButton} disabled={busy} onClick={()=>void position('inside')}>{l('确认目前在区域内','Confirm currently inside')}</button><button className={combatButton} disabled={busy} onClick={()=>void position('outside')}>{l('确认目前在区域外','Confirm currently outside')}</button></>)}
 <p>{l('位置按钮只登记地图上已经发生的变化，不发放移动距离。回合结束仍在区域内会新增一次豁免。','Position buttons record changes already made on the map; they grant no movement. Ending your turn inside adds one save.')}</p>
 </>}
 {!linked&&active&&session.targets.length>0&&<details><summary>{l('关联现有本人目标（旧记录或手动添加）','Link an existing self target (legacy or manually added)')}</summary><label className="flex gap-2"><input type="checkbox" checked={inside} onChange={e=>setInside(e.target.checked)}/>{l('本人目前在区域内','I am currently inside the area')}</label>{session.targets.map((t,index)=><button key={index} className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'spell-grease-identify-self',castId:session.cast.id,index,targetIsSelf:true,inside,positionConfirmed:true})}>{l(`确认「${t.name}」是本人，只关联后续触发`,`Confirm “${t.name}” is me; link future triggers only`)}</button>)}</details>}
 {resolution.error&&<p role="alert">{l('未保存，请核对当前区域、本人目标与实际位置变化。','Not saved; check area, self target and actual position change.')}</p>}
 </div>;
}
