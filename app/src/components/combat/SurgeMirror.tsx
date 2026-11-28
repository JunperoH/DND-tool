import {actionSourceAvailable} from '../../../shared/surge-actions';
import {SurgeActionChoice} from './SurgeActionChoice';
import {activeMirror,mirrorInstances} from '../../../shared/surge-mirror-state';
import {useState} from 'react';
import { rollHitDie } from '@/lib/wizard-hit-points';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput,combatPrimary} from './styles';
export function SurgeMirror({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),mirror=activeMirror(combat),resolution=useCombatResolution(character,busy,onAction);
 const [key,setKey]=useState(''),[attack,setAttack]=useState(''),[bonus,setBonus]=useState('0'),[confirmed,setConfirmed]=useState(false),[dismiss,setDismiss]=useState(false),[bypass,setBypass]=useState<'none'|'cannot-see'|'other-senses'|'true-sight'>('none');
 const [source,setSource]=useState<'normal'|'surge'>('normal'),[wildActionId,setWildActionId]=useState('');
 const [endTarget,setEndTarget]=useState('all'),[endReason,setEndReason]=useState<'dispelled'|'other'>('dispelled'),[endNote,setEndNote]=useState(''),[endConfirmed,setEndConfirmed]=useState(false);
 const ongoing=mirrorInstances(combat).filter(m=>m.seconds>0&&m.duplicates>0&&!m.ended),endIds=ongoing.filter(m=>endTarget==='all'||m.castId===endTarget).map(m=>m.castId);
 if(!mirror)return null;
 const active=mirror.seconds>0&&mirror.duplicates>0,valid=(raw:string,min:number,max:number)=>!!raw.trim()&&Number.isInteger(Number(raw))&&Number(raw)>=min&&Number(raw)<=max;
 return <div className="space-y-2" data-testid="surge-mirror"><p>{l('镜影术防御','Mirror Image defense')} · {mirror.origin==='spell'?l('普通施法','Spell cast'):l('狂野浪涌','Wild Magic Surge')}</p>{mirrorInstances(combat).filter(m=>m.seconds>0&&m.duplicates>0).length>1&&<p>{l('多次施放分别计时；剩余镜像较多者生效，相同则较新者生效。','Castings keep separate timers; more remaining duplicates take priority, then the newer casting.')}</p>}<p data-testid="mirror-state">{l(`镜影术：${mirror.duplicates}个镜像，剩余${mirror.seconds}秒`,`Mirror Image: ${mirror.duplicates} duplicates, ${mirror.seconds}s remaining`)}</p>
 {active&&<><p>{l('仅处理以本体为目标的攻击；非攻击伤害不影响镜像。填入命中加值后掷攻击骰，镜影转移另掷 d20。','Only attacks targeting you interact with duplicates; other damage does not affect them. Set the attack modifier and roll the attack. Redirection uses a separate d20.')}</p>
 <label>{l('本次攻击标识（每次不同）','Attack identifier (unique per attack)')}<input className={combatInput} data-testid="mirror-key" maxLength={60} value={key} onChange={e=>{setKey(e.target.value);setConfirmed(false);}}/></label>
 <label>{l('攻击者感知','Attacker perception')}<select className={combatInput} data-testid="mirror-bypass" value={bypass} onChange={e=>{setBypass(e.target.value as typeof bypass);setConfirmed(false);}}><option value="none">{l('受镜影影响','Affected by images')}</option><option value="cannot-see">{l('无法看见','Cannot see')}</option><option value="other-senses">{l('依赖非视觉感官','Relies on nonvisual senses')}</option><option value="true-sight">{l('看穿幻象','Perceives illusions as false')}</option></select></label>

 <button type="button" data-testid="mirror-roll-attack" className={combatButton} disabled={busy || Boolean(attack)} onClick={()=>{setAttack(String(rollHitDie(20)));setConfirmed(false);}}>{l('掷攻击骰','Roll attack')}{attack && ' · ' + attack}</button><label>{l('攻击加值','Attack modifier')}<input className={combatInput} data-testid="mirror-bonus" value={bonus} onChange={e=>setBonus(e.target.value)}/></label>
 <label className="block"><input type="checkbox" data-testid="mirror-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('这次是以本体为目标的攻击，感知条件已确认','This attack targets you; perception conditions confirmed')}</label>
 <button className={combatPrimary} data-testid="mirror-resolve" disabled={busy||!key.trim()||!confirmed||!valid(attack,1,20)||!valid(bonus,-100,100)||(false&&!valid('',1,20))} onClick={()=>void resolution.run({ability:'wild-surge-mirror-attack',castId:mirror.castId,attackKey:key,attackAgainstYou:true,bypass,attackRoll:Number(attack),attackBonus:Number(bonus)}).then(ok=>{if(ok){setKey('');setConfirmed(false);setAttack('');}})}>{l('结算本次镜影判定','Resolve this Mirror Image check')}</button>
 <button className={combatButton} data-testid="mirror-time" disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:60,elapsedInGame:true})}>{l('游戏时间经过60秒','Advance game time 60s')}</button>
 <SurgeActionChoice character={character} zh={zh} value={wildActionId} onChange={setWildActionId}/>
 <label>{l('解除镜影的动作来源','Action source for dismissal')}<select data-testid="mirror-dismiss-source" className={combatInput} value={source} onChange={e=>setSource(e.target.value as typeof source)}><option value="normal">{l('普通动作','Normal action')}</option><option value="surge">{l('动作如潮额外动作','Action Surge action')}</option></select></label>
 <label className="block"><input type="checkbox" data-testid="mirror-dismiss-confirm" checked={dismiss} onChange={e=>setDismiss(e.target.checked)}/>{l('确认有可用动作并用于解除镜影','Confirm an available action is spent dismissing the images')}</label><button className={combatButton} data-testid="mirror-dismiss" disabled={busy||!dismiss||(!combat.classState.ownTurn&&!wildActionId)||cannotAct(character,combat)||!actionSourceAvailable(combat,{source,wildActionId:wildActionId||undefined})} onClick={()=>void resolution.run({ability:'wild-surge-mirror-dismiss',source,wildActionId:wildActionId||undefined,castId:mirror.castId,actionAvailable:true})}>{l('使用动作解除','Dismiss with an action')}</button>
 </>}
 {ongoing.length>0&&<details data-testid="mirror-external-end"><summary>{l('记录外部效果结束镜影术','Record Mirror Image ended by an external effect')}</summary><div className="space-y-2">
 <label>{l('已经结束的施放','Castings that ended')}<select className={combatInput} data-testid="mirror-end-target" value={endTarget} onChange={e=>{setEndTarget(e.target.value);setEndConfirmed(false);}}><option value="all">{l('当前所有未结束施放','All ongoing castings')}</option>{ongoing.map((m,i)=><option key={m.castId} value={m.castId}>{l(`施放${i+1}：${m.duplicates}镜像／${m.seconds}秒`,`Casting ${i+1}: ${m.duplicates} duplicates / ${m.seconds}s`)}</option>)}</select></label>
 <select className={combatInput} aria-label={l('结束原因','End reason')} value={endReason} onChange={e=>{setEndReason(e.target.value as typeof endReason);setEndConfirmed(false);}}><option value="dispelled">{l('驱散已成功','Successfully dispelled')}</option><option value="other">{l('其他规则效果','Another rule effect')}</option></select>
 <label>{l('已结算的效果与依据','Resolved effect and explanation')}<input className={combatInput} maxLength={300} data-testid="mirror-end-note" value={endNote} onChange={e=>{setEndNote(e.target.value);setEndConfirmed(false);}}/></label>
 <label className="block"><input type="checkbox" data-testid="mirror-end-confirm" checked={endConfirmed} onChange={e=>setEndConfirmed(e.target.checked)}/>{l('确认上述施放已在桌面结算中结束','The selected castings have ended in the resolved table outcome')}</label>
 <button className={combatButton} data-testid="mirror-end-save" disabled={busy||!endIds.length||!endNote.trim()||!endConfirmed} onClick={()=>void resolution.run({ability:'mirror-image-ended',castIds:endIds,reason:endReason,note:endNote,resolvedAtTable:true}).then(ok=>{if(ok){setEndNote('');setEndConfirmed(false);setEndTarget('all');}})}>{l('记录结束','Record ending')}</button>
 </div></details>}
 {mirrorInstances(combat).filter(m=>m.ending).map(m=><p key={m.castId} data-testid="mirror-ended">{l('镜影术已结束：','Mirror Image ended: ')}{m.ending!.note}</p>)}
 {mirrorInstances(combat).flatMap(m=>m.attacks).slice(0,100).map(a=><p key={a.id} data-testid="mirror-result">{a.attackKey} · {l(`原镜像${a.before}；转移骰${a.redirectRoll??'—'}；镜像AC ${a.ac}；攻击${a.attackRoll}+${a.attackBonus}。`,`Duplicates before: ${a.before}; redirect ${a.redirectRoll??'—'}; duplicate AC ${a.ac}; attack ${a.attackRoll}+${a.attackBonus}. `)}{a.redirected?(a.destroyed?l('镜像被摧毁；本体不承伤','Duplicate destroyed; no damage to you'):l('未命中镜像；本体不承伤','Duplicate missed; no damage to you')):l('目标仍为本体，请继续按自身AC和承伤结算','Target remains you; continue with your own AC and incoming damage')}</p>)}
 </div>;
}
