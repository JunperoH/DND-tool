import {isAstralPlane} from '../../../shared/surge-astral';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>};
export function AstralChoice({recordId,...props}:Props&{recordId:string}){
 const {zh,busy}=props,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(props.character,busy,props.onAction);
 const combat=readCombatState(props.character.combat_state_json),surge=combat.classState.sorcerer.surge;
 const active=surge?.planarPosition?isAstralPlane(surge.planarPosition.plane):surge?.astral?.some(r=>r.ownEnds>0);
 const [plane,setPlane]=useState(active?'Astral':''),[location,setLocation]=useState(''),[confirmed,setConfirmed]=useState(false),[ownTurn,setOwnTurn]=useState(true);
 return <div data-testid="astral-choice" className="space-y-2"><p>{l('前往星界，直到下一自己回合结束。保留原位面和位置，届时返回原位或最近未占据位置。','Travel to the Astral Plane until the end of your next turn, then return to the original space or the nearest unoccupied space.')}</p>
 <label className="block">{l('原位面','Original plane')}<input data-testid="astral-plane" className={combatInput} value={plane} maxLength={160} onChange={e=>setPlane(e.target.value)}/></label><label className="block">{l('原位置','Original space')}<input data-testid="astral-origin" className={combatInput} value={location} maxLength={160} onChange={e=>setLocation(e.target.value)}/></label>
 {combat.turnMode==='manual'&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={ownTurn} onChange={e=>{setOwnTurn(e.target.checked);setConfirmed(false);}}/>{l('传送发生在自己的回合中','Transport occurred on your own turn')}</label>}
 <label className="flex min-h-11 items-center gap-2"><input data-testid="astral-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已在场景中转移到星界','Transported to the Astral Plane in the scene')}</label><button data-testid="astral-create" className={combatPrimary} disabled={busy||!plane.trim()||!location.trim()||!confirmed} onClick={()=>void resolution.run({ability:'wild-surge-effect',id:recordId,astral:{plane,location,transportedInScene:true,onOwnTurn:combat.turnMode==='manual'?ownTurn:undefined}})}>{l('记录星界传送','Record Astral transport')}</button>
 {resolution.error&&<p role="alert">{l('未保存，请核对原位面与位置。','Not saved; check the original plane and space.')}</p>}</div>;
}
export function SurgeAstral(props:Props){
 const surge=readCombatState(props.character.combat_state_json).classState.sorcerer.surge,records=surge?.astral??[],position=surge?.planarPosition;
 return <div className="space-y-2">{position&&<p data-testid="astral-current-plane">{props.zh?'最近记录的位面：':'Last recorded plane: '}{isAstralPlane(position.plane)?(props.zh?'星界':'Astral Plane'):position.plane}{position.location?` · ${position.location}`:''}</p>}{records.map(r=><AstralResult key={r.id} {...props} record={r}/>)}</div>;
}
function AstralResult({record:r,...props}:Props&{record:NonNullable<NonNullable<ReturnType<typeof readCombatState>['classState']['sorcerer']['surge']>['astral']>[number]}){
 const {zh,busy}=props,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(props.character,busy,props.onAction);
 const [occupied,setOccupied]=useState(false),[location,setLocation]=useState(''),[confirmed,setConfirmed]=useState(false);
 return <section data-testid="astral-result" className="space-y-2 rounded border border-border p-3"><h3>{l('星界传送','Astral transport')}</h3><p>{r.plane} · {r.location}</p><p data-testid="astral-status">{r.returned?l(`已返回：${r.returned.location}`,`Returned: ${r.returned.location}`):r.ownEnds>0?l(`星界中；还需${r.ownEnds}次本人回合结束`,`In the Astral Plane; ${r.ownEnds} own-turn end(s) remaining`):l('已到返回时点；在场景中返回并登记落点','Return is due; return in the scene and record the destination')}</p>
 {r.ownEnds>0&&<p>{l('此效果不造成失能。目标、距离、区域和位面可达性须按星界中的实际场景判断。','This effect does not incapacitate you. Resolve targets, distances, areas and planar reach using the actual Astral scene.')}</p>}
 {!r.returned&&r.ownEnds===0&&<><label className="flex min-h-11 items-center gap-2"><input data-testid="astral-occupied" type="checkbox" checked={occupied} onChange={e=>{setOccupied(e.target.checked);setConfirmed(false);}}/>{l('原位置已被占据','The original space is occupied')}</label>{occupied&&<label className="block">{l('最近未占据位置','Nearest unoccupied space')}<input data-testid="astral-destination" className={combatInput} value={location} maxLength={160} onChange={e=>setLocation(e.target.value)}/></label>}<label className="flex min-h-11 items-center gap-2"><input data-testid="astral-return-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已返回规定的未占据位置','Returned to the required unoccupied space')}</label><button data-testid="astral-return" className={combatPrimary} disabled={busy||!confirmed||(occupied&&(!location.trim()||location.trim()===r.location))} onClick={()=>void resolution.run({ability:'wild-surge-astral-return',id:r.id,location:occupied?location:r.location,originalOccupied:occupied,nearestUnoccupied:true,returnedInScene:true})}>{l('保存返回位置','Save return destination')}</button></>}
 {resolution.error&&<p role="alert">{l('返回未保存，请核对时点和位置。','Return not saved; check timing and destination.')}</p>}</section>;
}
