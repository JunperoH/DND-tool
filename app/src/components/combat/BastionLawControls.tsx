import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function BastionLawControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const combat=readCombatState(character.combat_state_json),ward=combat.classState.sorcerer.bastion,l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction);
 const [target,setTarget]=useState<'self'|'other'>('self'),[name,setName]=useState(''),[points,setPoints]=useState(1),[feet,setFeet]=useState(30),[visible,setVisible]=useState(false),[source,setSource]=useState<'normal'|'surge'>('normal'),[count,setCount]=useState(1),[taken,setTaken]=useState(false);
 return <div data-testid="bastion-controls" className="space-y-3">
 <p>{l('动作，消耗1至5术法点，每点建立1d8护盾。再次使用替换旧护盾；长休结束，短休与失能不结束。','Action: spend 1–5 sorcery points for that many d8 ward dice. Reusing replaces the previous ward. Ends on long rest; persists through short rest and incapacitation.')}</p>
 <label>{l('护盾对象','Ward target')}<select data-testid="bastion-target" className={combatInput} value={target} onChange={e=>setTarget(e.target.value as 'self'|'other')}><option value="self">{l('自己','Self')}</option><option value="other">{l('另一生物','Another creature')}</option></select></label>
 {target==='other'&&<><label>{l('目标名称','Target name')}<input data-testid="bastion-name" className={combatInput} value={name} maxLength={100} onChange={e=>setName(e.target.value)}/></label><label>{l('距离（尺）','Distance (ft)')}<input data-testid="bastion-feet" className={combatInput} type="number" min={0} max={30} value={feet} onChange={e=>setFeet(Number(e.target.value))}/></label></>}
 {target==='other'&&<label className="flex gap-2"><input data-testid="bastion-visible" type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>{l('确认能看见护盾对象','Confirm I can see the ward target')}</label>}
 <label>{l('术法点／d8数量','Sorcery points / d8 count')}<select data-testid="bastion-points" className={combatInput} value={points} onChange={e=>setPoints(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
 <label>{l('动作来源','Action source')}<select className={combatInput} value={source} onChange={e=>setSource(e.target.value as 'normal'|'surge')}><option value="normal">{l('通常动作','Normal action')}</option><option value="surge">{l('动作如潮','Action Surge')}</option></select></label>
 <button data-testid="bastion-create" className={combatPrimary} disabled={busy||(target==='other'&&!visible)||!combat.classState.ownTurn||cannotAct(character,combat)||(target==='other'&&(!name.trim()||feet<0||feet>30))} onClick={()=>void resolution.run({ability:'bastion-of-law',target,name:target==='self'?character.name:name,points,feet:target==='self'?0:feet,visible,source}).then(ok=>{if(ok)setVisible(false);})}>{l('建立／替换护盾','Create / replace ward')}</button>
 {ward&&<><p data-testid="bastion-status">{ward.name} · {l(`剩余${ward.remaining}d8`,`Remaining ${ward.remaining}d8`)}</p>
 {ward.target==='self'?<p>{l('在生命值受伤入口的“伤害类型与修正”中选择本次消耗骰数。减伤自动计入抗性、临时生命和专注结算。','Select dice in the HP damage modifiers. Reduction feeds into resistance, temporary HP and concentration.')}</p>:<><p>{l('目标受伤时选择消耗骰数；所得减伤须在目标角色卡抗性之前应用。','When the target takes damage, expend dice here and apply the reduction before resistance on its sheet.')}</p><label>{l('本次消耗d8数量','Dice to expend')}<input data-testid="bastion-count" className={combatInput} type="number" min={1} max={ward.remaining} value={count} onChange={e=>setCount(Number(e.target.value))}/></label><label className="flex gap-2"><input data-testid="bastion-taken" type="checkbox" checked={taken} onChange={e=>setTaken(e.target.checked)}/>{l('目标正在承受伤害并选择消耗这些骰','Target is taking damage and chooses to expend these dice')}</label><button data-testid="bastion-spend" className={combatPrimary} disabled={busy||!taken||count<1||count>ward.remaining} onClick={()=>void resolution.run({ability:'bastion-external',wardId:ward.id,count,damageTaken:true}).then(ok=>{if(ok){setTaken(false);}})}>{l('消耗护盾骰','Expend ward dice')}</button></>}
 {ward.last&&<p data-testid="bastion-result">{ward.last.dice.join(' + ')} = {ward.last.total} {l('减伤','damage reduction')}</p>}</>}
 {resolution.error&&<p role="alert">{l('未完成：请核对动作、术法点、剩余护盾骰及原骰。','Failed: check action, sorcery points, remaining ward dice and entered rolls.')}</p>}
 </div>;
}
