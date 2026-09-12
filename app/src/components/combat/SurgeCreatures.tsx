import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {surgeCreatureKind} from '../../../shared/surge-creatures';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>};

export function SurgeCreatureChoice({recordId,roll,...props}:Props&{recordId:string;roll:number}){
 const {zh,busy}=props,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(props.character,busy,props.onAction);
 const [creature,setCreature]=useState(''),[location,setLocation]=useState(''),[feet,setFeet]=useState('5'),[confirmed,setConfirmed]=useState(false),[unoccupied,setUnoccupied]=useState(false);
 const kind=surgeCreatureKind(roll),valid=!!creature.trim()&&!!location.trim()&&!!feet.trim()&&Number.isFinite(Number(feet))&&Number(feet)>=0&&Number(feet)<=5&&confirmed&&(kind!=='modron'||unoccupied);
 return <div data-testid="surge-creature-choice" className="space-y-2">
 <p>{kind==='modron'?l('DM选择并控制一个魔冢，出现在5尺内未被占据的位置，1分钟后消失。','The DM chooses and controls a modron. It appears in an unoccupied space within 5 ft and disappears after one minute.'):l('一个由DM控制的独角兽出现在5尺内，1分钟后消失。','A DM-controlled unicorn appears within 5 ft and disappears after one minute.')}</p>
 <label className="block">{kind==='modron'?l('DM选择的魔冢种类及标记','DM-selected modron type and token'):l('独角兽名称或场景标记','Unicorn name or scene token')}<input data-testid="surge-creature-name" className={combatInput} maxLength={160} value={creature} onChange={e=>setCreature(e.target.value)}/></label>
 <label className="block">{l('出现位置','Appearance location')}<input data-testid="surge-creature-location" className={combatInput} maxLength={160} value={location} onChange={e=>setLocation(e.target.value)}/></label>
 <label className="block">{l('距触发者的距离（尺）','Distance from caster (ft)')}<input data-testid="surge-creature-feet" className={combatInput} type="number" min={0} max={5} value={feet} onChange={e=>setFeet(e.target.value)}/></label>
 {kind==='modron'&&<label className="flex min-h-11 items-center gap-2"><input data-testid="surge-creature-unoccupied" type="checkbox" checked={unoccupied} onChange={e=>setUnoccupied(e.target.checked)}/>{l('出现位置未被占据','The appearance space is unoccupied')}</label>}
 <label className="flex min-h-11 items-center gap-2"><input data-testid="surge-creature-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已按DM裁定在场景中放置，由DM控制','Placed in the scene as ruled by the DM; controlled by the DM')}</label>
 <button data-testid="surge-creature-create" className={combatPrimary} disabled={busy||!valid} onClick={()=>void resolution.run({ability:'wild-surge-effect',id:recordId,creature:{creature,location,feet:Number(feet),unoccupied,dmControlled:true,placedInScene:true}})}>{l('记录出现并开始1分钟计时','Record appearance and start one-minute timer')}</button>
 {resolution.error&&<p role="alert">{l('记录未保存，请核对浪涌结果与位置。','Record was not saved; check the surge result and placement.')}</p>}
 </div>;
}

export function SurgeCreatures(props:Props){
 const {zh,busy}=props,l=(a:string,b:string)=>zh?a:b,records=readCombatState(props.character.combat_state_json).classState.sorcerer.surge?.creatures??[],resolution=useCombatResolution(props.character,busy,props.onAction);
 if(!records.length)return null;
 return <section data-testid="surge-creatures" className="space-y-3 rounded border border-border p-3"><h3>{l('浪涌出现的生物','Creatures from Wild Magic')}</h3><p>{l('生物由DM控制；生命、行动和后续位置在其场景记录中处理。出现位置是初始位置。','The DM controls these creatures; track their HP, actions and later movement in the scene. Locations below are initial placements.')}</p>
 {records.map(r=><div key={r.id} data-testid="surge-creature-record" className="space-y-2"><p>{r.kind==='flumph'?l('气孢','Flumph'):r.kind==='modron'?l('魔冢','Modron'):l('独角兽','Unicorn')} · {r.creature} · {r.location} · {r.feet} ft</p>{r.fearSource&&<p data-testid="flumph-fear">{l(`出现时恐惧施法者：${r.fearSource}；后续状态由DM在生物记录处理`,`Frightened of caster on appearance: ${r.fearSource}; the DM tracks subsequent conditions on the creature`)}</p>}<p data-testid="surge-creature-timer">{r.seconds>0?l(`剩余${r.seconds}秒`,`${r.seconds}s remaining`):r.departure?l('已记录在场景中消失','Disappearance recorded in scene'):l('已到消失时间，请移除场景中的生物','Time to disappear; remove the creature from the scene')}</p>
 {r.seconds>0?<button data-testid="surge-creature-time" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:r.seconds,elapsedInGame:true})}>{l('经过剩余游戏时间','Advance remaining game time')}</button>:!r.departure&&<button data-testid="surge-creature-depart" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-creature-departed',id:r.id,removedFromScene:true})}>{l('已在场景中移除','Removed from scene')}</button>}</div>)}
 {resolution.error&&<p role="alert">{l('操作未保存，请核对剩余时间。','Action was not saved; check the remaining time.')}</p>}
 </section>;
}
