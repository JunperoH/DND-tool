import {selfConfusionActive} from '../../../shared/self-confusion';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct,activeConditions} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function BendLuckControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),records=combat.classState.sorcerer.bendLuck??[],resolution=useCombatResolution(character,busy,onAction);
 const [surgeSight,setSurgeSight]=useState(false);
 const sight=combat.classState.sorcerer.surge?.seeInvisible,conditions=activeConditions(character,combat),canUseSight=!!sight&&sight.seconds>0&&!conditions.has('blinded')&&!conditions.has('unconscious');
 const [target,setTarget]=useState(''),[kind,setKind]=useState<'attack'|'ability-check'|'saving-throw'>('attack'),[original,setOriginal]=useState('10'),[direction,setDirection]=useState<'bonus'|'penalty'>('bonus'),[visible,setVisible]=useState(false),[before,setBefore]=useState(false),[notCharmer,setNotCharmer]=useState(false),[roll,setRoll]=useState(''),[selected,setSelected]=useState('');
 const record=records.find(r=>r.id===selected)??records[0],valid=Number.isInteger(Number(original))&&Math.abs(Number(original))<=1000&&(!roll.trim()||(Number.isInteger(Number(roll))&&Number(roll)>=1&&Number(roll)<=4)),charmed=direction==='penalty'&&activeConditions(character,combat).has('charmed');
 const kinds={attack:l('攻击检定','Attack roll'),'ability-check':l('属性检定','Ability check'),'saving-throw':l('豁免','Saving throw')};
 return <div data-testid="bend-luck-controls" className="min-w-0 space-y-3">
 <p>{l('反应，2术法点：可见的其他生物进行攻击、属性检定或豁免后，在效果发生前，掷1d4作为加值或减值。','Reaction, 2 SP: after another visible creature makes an attack roll, ability check or saving throw, roll 1d4 as a bonus or penalty before effects occur.')}</p>
 <label className="block space-y-1">{l('其他生物','Other creature')}<input data-testid="bend-target" className={combatInput} maxLength={100} value={target} onChange={e=>{setTarget(e.target.value);setVisible(false);setSurgeSight(false);}}/></label>
 <label className="block space-y-1">{l('检定类别','Roll kind')}<select data-testid="bend-kind" className={combatInput} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{Object.entries(kinds).map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></label>
 <label className="block space-y-1">{l('调整前总值','Total before adjustment')}<input data-testid="bend-original" className={combatInput} type="number" value={original} onChange={e=>setOriginal(e.target.value)}/></label>
 <label className="block space-y-1">{l('调整方向','Adjustment')}<select data-testid="bend-direction" className={combatInput} value={direction} onChange={e=>setDirection(e.target.value as typeof direction)}><option value="bonus">{l('增加','Add')}</option><option value="penalty">{l('减少','Subtract')}</option></select></label>
 <label className="block space-y-1">{l('实体d4（留空自动掷骰）','Physical d4 (blank to roll automatically)')}<input data-testid="bend-die" className={combatInput} type="number" min={1} max={4} value={roll} onChange={e=>setRoll(e.target.value)}/></label>
 <label className="flex min-h-11 items-start gap-2"><input data-testid="bend-visible" type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/><span>{l('确认是我能看见的其他生物','Confirm this is another creature I can see')}</span></label>
 {(sight||surgeSight)&&<label className="flex min-h-11 items-start gap-2"><input data-testid="bend-surge-sight" type="checkbox" checked={surgeSight} disabled={!canUseSight&&!surgeSight} onChange={e=>{setSurgeSight(e.target.checked);setVisible(false);}}/><span>{l('目标隐形：使用浪涌视力，确认目标在视线内且其他遮蔽不妨碍看见','Invisible target: use surge sight; confirm line of sight and no other obstruction to seeing it')}</span></label>}
 {surgeSight&&!canUseSight&&<p>{l('浪涌视力已到期或当前无法视物。','Surge sight has expired or you cannot currently see.')}</p>}
 <label className="flex min-h-11 items-start gap-2"><input data-testid="bend-before" type="checkbox" checked={before} onChange={e=>setBefore(e.target.checked)}/><span>{l('检定已掷出，但效果尚未发生','The roll was made, but its effects have not occurred')}</span></label>
 {charmed&&<label className="flex min-h-11 items-start gap-2"><input data-testid="bend-not-charmer" type="checkbox" checked={notCharmer} onChange={e=>setNotCharmer(e.target.checked)}/><span>{l('确认减值目标并非魅惑我的生物','Confirm the penalty target is not charming me')}</span></label>}
 <button data-testid="bend-use" className={combatPrimary} disabled={busy||selfConfusionActive(combat)||(surgeSight&&!canUseSight)||cannotAct(character,combat)||combat.classState.reactionUsed||!target.trim()||!visible||!before||!valid||(charmed&&!notCharmer)} onClick={()=>void resolution.run({ability:'bend-luck',surgeSight:surgeSight&&sight?{sourceId:sight.sourceId,lineOfSight:true}:undefined,target,kind,original:Number(original),direction,otherVisibleCreature:true,beforeEffects:true,targetNotCharmer:notCharmer,roll:roll.trim()?Number(roll):undefined}).then(ok=>{if(ok){setSelected('');setBefore(false);setRoll('');}})}>{l('使用扭曲幸运 · 反应／2点','Use Bend Luck · reaction / 2 SP')}</button>
 {selfConfusionActive(combat)&&<p>{l('困惑术影响期间不能使用反应。','Confusion prevents reactions.')}</p>}
 {combat.classState.reactionUsed&&<p>{l('反应已使用，自己的下个回合开始时恢复。','Reaction spent; recovers at the start of your next turn.')}</p>}
 {record&&<><label className="block space-y-1">{l('调整记录','Adjustment record')}<select data-testid="bend-record" className={combatInput} value={record.id} onChange={e=>setSelected(e.target.value)}>{records.map(r=><option value={r.id} key={r.id}>{r.target} · {kinds[r.kind]} · {r.total}</option>)}</select></label>
 <p data-testid="bend-result">{record.target} · {kinds[record.kind]}: {record.original} {record.direction==='bonus'?'+':'−'} {record.die} = {record.total}</p>
 {record.surgeSightSourceId&&<p data-testid="bend-sight-source">{l('当时通过浪涌视力看见隐形目标。','Invisible target was seen using surge sight.')}</p>}
 <p>{l('把调整落实到原检定，再判断结果；攻击自然1／20等特殊规则保持不变。','Apply to the original roll before resolving it; special rules such as natural 1/20 on attacks still apply.')}</p>
 <button data-testid="bend-applied" className={combatButton} disabled={busy||record.applied} onClick={()=>void resolution.run({ability:'bend-luck-applied',id:record.id,appliedToRoll:true})}>{record.applied?l('已落实','Applied'):l('确认已落实到原检定','Confirm applied to original roll')}</button></>}
 {resolution.error&&<p role="alert">{l('操作未完成，请核对反应、术法点及当前状态。','Action did not complete; check reaction, sorcery points and current state.')}</p>}
 </div>;
}
