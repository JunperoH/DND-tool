import {selfConfusionActive} from '../../../shared/self-confusion';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
export function SurgeAreas({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const areas=readCombatState(character.combat_state_json).classState.sorcerer.surge?.areas??[];
 return <div className="space-y-3">{areas.map(area=><SurgeArea key={area.cast.id} area={area} character={character} zh={zh} busy={busy} onAction={onAction}/>)}</div>;
}
function SurgeArea({area,character,zh,busy,onAction}:{area:NonNullable<NonNullable<ReturnType<typeof readCombatState>['classState']['sorcerer']['surge']>['areas']>[number];character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction);
 const [reason,setReason]=useState<'wind'|'dispelled'|'other'>('dispelled'),[wind,setWind]=useState('10'),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false);
 return <section data-testid="surge-area" className="space-y-2 rounded border border-border p-3">
 <p>{zh?area.cast.name:area.cast.nameEn} · {area.location}</p><p>{area.cast.effective.range} · {l('不占专注；区域留在施放时的位置','No concentration; area stays at the casting location')}</p>
 <p data-testid="surge-area-time">{l('剩余秒数','Seconds remaining')}: {area.seconds}</p>
 {selfConfusionActive(readCombatState(character.combat_state_json),area.cast.id)&&<p>{l('本人受到困惑术影响，不能使用反应；保留目标记录以处理回合末豁免。','You are affected by Confusion and cannot react. Keep the target record for end-of-turn saves.')}</p>}
 <details><summary>{l('区域与目标规则','Area and target rules')}</summary><p className="whitespace-pre-wrap">{zh?area.rules:area.rulesEn}</p></details>
 {area.seconds>0&&<><p>{l('按地图核对区域、遮蔽与地形；在目标豁免面板处理适用的豁免，并在目标卡落实倒地或困惑行为。','Check area, obscurement and terrain on the map. Resolve applicable saves in the target panel and apply prone or confusion behavior on the target sheet.')}</p>
 <button className={combatButton} data-testid="surge-area-advance" disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:area.seconds,elapsedInGame:true})}>{l('经过剩余游戏时间','Advance remaining game time')}</button>
 <details><summary>{l('记录提前结束','Record an early ending')}</summary><div className="space-y-2">
 <select data-testid="surge-area-end-reason" className={combatInput} value={reason} onChange={e=>{setReason(e.target.value as typeof reason);setConfirmed(false);}}><option value="dispelled">{l('已被驱散','Dispelled')}</option>{area.cast.spellId==='fog-cloud'&&<option value="wind">{l('风吹散云雾','Wind dispersed fog')}</option>}<option value="other">{l('其他已结算规则','Other resolved rule')}</option></select>
 {reason==='wind'&&<label>{l('风速（英里／小时，至少10）','Wind speed (mph, at least 10)')}<input data-testid="surge-area-wind" className={combatInput} value={wind} onChange={e=>{setWind(e.target.value);setConfirmed(false);}}/></label>}
 <label>{l('已经发生的结束效果','Ending effect that has occurred')}<input data-testid="surge-area-note" className={combatInput} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="surge-area-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('该效果已在场景中结算','The effect has resolved in the scene')}</label>
 <button data-testid="surge-area-end" className={combatButton} disabled={busy||!confirmed||!note.trim()||(reason==='wind'&&(!wind.trim()||!Number.isFinite(Number(wind))||Number(wind)<10))} onClick={()=>void resolution.run({ability:'wild-surge-area-ended',castId:area.cast.id,reason,windMph:reason==='wind'?Number(wind):undefined,note,resolvedAtTable:true})}>{l('保存结束记录','Save ending')}</button>
 </div></details></>}
 {area.ending&&<p data-testid="surge-area-ended">{area.ending.note}</p>}{resolution.error&&<p role="alert">{l('未保存，请核对当前区域及结束依据。','Not saved; check the active area and ending conditions.')}</p>}
 </section>;
}
