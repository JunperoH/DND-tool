import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput} from './styles';

export function SurgeFireTouch({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const state=readCombatState(character.combat_state_json).classState.sorcerer.surge;
 const effect=state?.fireTouch,records=state?.ignitions??[],l=(a:string,b:string)=>zh?a:b;
 const [object,setObject]=useState(''),[holder,setHolder]=useState<'self'|'unattended'>('unattended'),[confirmed,setConfirmed]=useState(false);
 const resolution=useCombatResolution(character,busy,onAction);
 if(!effect&&!records.length)return null;
 return <section data-testid="surge-fire-touch" className="space-y-2">
  {effect&&effect.seconds>0&&<><p>{l(`触碰可燃物起火 · 剩余${effect.seconds}秒`,`Touched flammable objects ignite · ${effect.seconds}s remaining`)}</p>
   <p>{l('自己穿戴或携带的可燃物也适用；其他生物穿戴或携带的物品除外。','Includes your own worn or carried flammable objects; excludes objects worn or carried by another creature.')}</p>
   <label className="block">{l('触碰的物品','Touched object')}<input data-testid="ignite-object" className={combatInput} maxLength={160} value={object} onChange={e=>{setObject(e.target.value);setConfirmed(false);}}/></label>
   <label className="block">{l('物品位置','Object location')}<select data-testid="ignite-holder" className={combatInput} value={holder} onChange={e=>{setHolder(e.target.value as typeof holder);setConfirmed(false);}}><option value="unattended">{l('无人穿戴或携带','Not worn or carried')}</option><option value="self">{l('自己穿戴或携带','Worn or carried by you')}</option></select></label>
   <label className="flex gap-2"><input data-testid="ignite-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('刚刚触碰，此物可燃且未由其他生物穿戴或携带','Just touched; flammable and not worn or carried by another creature')}</label>
   <button data-testid="ignite-submit" className={combatButton} disabled={busy||!object.trim()||!confirmed} onClick={()=>void resolution.run({ability:'wild-surge-ignite',sourceId:effect.sourceId,object,holder,flammable:true,touchedNow:true}).then(ok=>{if(ok){setObject('');setConfirmed(false);}})}>{l('记录物品起火','Record object ignited')}</button>
   <button data-testid="ignite-time" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:60,elapsedInGame:true})}>{l('游戏时间经过60秒','Advance game time 60s')}</button>
  </>}
  {records.length>0&&<><p>{l('最近起火记录；效果到期不自动灭火。燃烧伤害与灭火在桌面结算。','Recent ignitions; expiry does not extinguish these fires. Resolve burning damage and extinguishing at the table.')}</p>{records.map(r=><p data-testid="ignition-record" key={r.id}>{r.object} · {r.holder==='self'?l('自己穿戴／携带','Worn/carried by you'):l('无人穿戴／携带','Not worn/carried')} · {l('已起火','Ignited')}</p>)}</>}
  {resolution.error&&<p role="alert">{l('未保存，请核对当前效果和物品。','Not saved; check the current effect and object.')}</p>}
 </section>;
}
