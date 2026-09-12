import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {incomingAttackMode} from '../../../shared/incoming-attacks';
import {conditionLabels,type Condition} from '../../../shared/effect-state';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function TranceIncomingControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction);
 const [attacker,setAttacker]=useState(''),[modifier,setModifier]=useState('0'),[distance,setDistance]=useState('5'),[raw,setRaw]=useState('');
 const [otherMode,setOther]=useState<'normal'|'advantage'|'disadvantage'|'both'>('normal'),[visibleAttacker,setVisible]=useState(false),[ignoreInvisibility,setIgnore]=useState(false);
 const context={attacker:attacker.trim(),modifier:Number(modifier),distance:Number(distance),otherMode,visibleAttacker,ignoreInvisibility},plan=incomingAttackMode(character,combat,context),count=plan.mode==='normal'?1:2;
 const dice=raw.trim()?raw.trim().split(/[\s,，]+/).map(Number):undefined;
 const valid=!!attacker.trim()&&modifier.trim()!==''&&Number.isInteger(Number(modifier))&&Math.abs(Number(modifier))<=1000&&distance.trim()!==''&&Number.isFinite(Number(distance))&&Number(distance)>=0&&Number(distance)<=100000&&(!dice||dice.length===count&&dice.every(n=>Number.isInteger(n)&&n>=1&&n<=20));
 const last=combat.history.find(r=>r.incomingAttack),kept=last?(last.mode==='disadvantage'?Math.min(...last.rows[0].dice):Math.max(...last.rows[0].dice)):null;
 const label=(source:string)=>conditionLabels[source as Condition]?.[zh?0:1]??({external:l('其他来源','Other sources'),reckless:l('鲁莽攻击','Reckless Attack'),dodge:l('闪避','Dodge'),glimmer:l('发光','Glimmer')}[source]??source);
 return <div data-testid="trance-incoming" className="space-y-2 rounded border border-border p-3">
 <p className="font-medium">{l('对本人的攻击','Attack against you')}</p>
 <label className="block">{l('攻击者','Attacker')}<input data-testid="incoming-attacker" className={combatInput} maxLength={100} value={attacker} onChange={e=>setAttacker(e.target.value)}/></label>
 <label className="block">{l('攻击者命中修正','Attacker’s attack modifier')}<input data-testid="incoming-modifier" className={combatInput} value={modifier} onChange={e=>setModifier(e.target.value)}/></label>
 <label className="block">{l('攻击者距离（尺）','Attacker distance (ft)')}<input data-testid="incoming-distance" className={combatInput} value={distance} onChange={e=>setDistance(e.target.value)}/></label>
 <label className="block">{l('攻击者及场景的其他优势／劣势（不含本卡状态）','Other attacker / scene sources (excluding this sheet’s conditions)')}<select data-testid="incoming-other" className={combatInput} value={otherMode} onChange={e=>setOther(e.target.value as typeof otherMode)}>{(['normal','advantage','disadvantage','both'] as const).map((v,i)=><option key={v} value={v}>{(zh?['无','优势','劣势','两者都有']:['None','Advantage','Disadvantage','Both'])[i]}</option>)}</select></label>
 <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={visibleAttacker} onChange={e=>setVisible(e.target.checked)}/>{l('本人可以看见攻击者（用于闪避）','You can see the attacker (for Dodge)')}</label>
 <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={ignoreInvisibility} onChange={e=>setIgnore(e.target.checked)}/>{l('本次忽略本人的隐形收益','Ignore your invisibility benefit for this attack')}</label>
 <p>{l('优势来源','Advantage sources')}: {plan.advantageSources.map(label).join(' / ')||l('无','None')} · {l('劣势来源','Disadvantage sources')}: {plan.disadvantageSources.map(label).join(' / ')||l('无','None')}</p>
 {plan.tranceId&&<p>{l('秩序恍惚禁止优势生效；已有劣势仍保留。攻击者不使用最低10。','Trance of Order prevents advantage; existing disadvantage remains. The attacker does not use your minimum of 10.')}</p>}
 <p data-testid="incoming-mode">{count}d20 · {plan.mode==='normal'?l('普通','Normal'):plan.mode==='advantage'?l('取高','Keep highest'):l('取低','Keep lowest')}</p>
 <label className="block">{l('原始d20点数（留空自动）','Raw d20 results (blank to roll)')}<input data-testid="incoming-raw" className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/></label>
 <button data-testid="incoming-roll" className={combatPrimary} disabled={busy||!valid||character.life_status==='dead'} onClick={()=>void resolution.run({ability:'trance-incoming',...context,rolls:dice})}>{l('掷对本人的攻击','Roll attack against you')}</button>
 {last&&<p data-testid="incoming-result">{last.incomingAttack!.attacker}: d20 [{last.rows[0].dice.join(', ')}] · {last.formula} = {last.total} · {kept===1?l('自然1未命中','Natural 1: miss'):kept===20?l('自然20暴击','Natural 20: critical hit'):last.incomingAttack!.criticalOnHit?l('由DM确认命中；命中即暴击','Confirm the hit with the DM; a hit is critical'):l('由DM确认命中','Confirm the hit with the DM')}</p>}
 <p>{l('确认命中后，在受伤入口应用本次伤害与减免。','After confirming a hit, apply its damage and reductions in Damage received.')}</p>
 {resolution.error&&<p role="alert">{l('未保存，请核对当前状态与原始骰数。','Not saved; check the current state and raw dice count.')}</p>}
 </div>;
}
