import {SurgeActionChoice} from './SurgeActionChoice';
import {actionSourceAvailable} from '../../../shared/surge-actions';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function DraconicPresence({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer.presence,aura=state?.aura;
 const resolution=useCombatResolution(character,busy,onAction);
 const [wildActionId,setWildActionId]=useState('');
 const [mode,setMode]=useState<'awe'|'fear'>('awe'),[replace,setReplace]=useState(false),[name,setName]=useState(''),[target,setTarget]=useState(''),[total,setTotal]=useState(''),[confirmed,setConfirmed]=useState(false),[immune,setImmune]=useState(false),[seconds,setSeconds]=useState('60'),[elapsed,setElapsed]=useState(false),[source,setSource]=useState<'normal'|'surge'>('normal');
 const [saveInput,setSaveInput]=useState<'auto'|'physical'|'total'>('auto'),[advantage,setAdvantage]=useState(false),[disadvantage,setDisadvantage]=useState(false),[bonus,setBonus]=useState('0'),[physical,setPhysical]=useState(''),[note,setNote]=useState('');
 const dice=physical.trim()?physical.trim().split(/[ ,，]+/).map(Number):[];
 const count=advantage===disadvantage?1:2;
 const inputReady=saveInput==='total'?total!==''&&Number.isInteger(Number(total))&&Math.abs(Number(total))<=100:bonus!==''&&Number.isInteger(Number(bonus))&&Math.abs(Number(bonus))<=100&&(saveInput==='auto'||dice.length===count&&dice.every(d=>Number.isInteger(d)&&d>=1&&d<=20));
 const chosen=state?.targets.find(t=>t.id===target),active=!!aura&&!aura.ended;
 const points=JSON.parse(character.feature_resources_json||'{}')['rule:sorcerer:font-of-magic'];
 const blocked=busy||cannotAct(character,combat)||(!combat.classState.ownTurn&&!wildActionId)||(points?.max??0)-(points?.used??0)<5||!actionSourceAvailable(combat,{source,wildActionId:wildActionId||undefined});
 return <div className="space-y-2" data-testid="draconic-presence-panel">
 <SurgeActionChoice character={character} zh={zh} value={wildActionId} onChange={setWildActionId}/>
 <p>{l('动作 · 5术法点 · 60尺 · 专注至多1分钟。敌对生物在范围内开始回合时进行感知豁免。','Action · 5 sorcery points · 60 ft · concentration, up to 1 minute. Hostile creatures save at the start of their turns within the aura.')}</p>
 <select aria-label={l('灵光类型','Aura mode')} data-testid="presence-mode" className={combatInput} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="awe">{l('敬畏：魅惑','Awe: charmed')}</option><option value="fear">{l('恐惧：恐慌','Fear: frightened')}</option></select>
 <select aria-label={l('动作来源','Action source')} className={combatInput} value={source} onChange={e=>setSource(e.target.value as typeof source)}><option value="normal">{l('普通动作','Normal action')}</option><option value="surge">{l('动作如潮额外动作','Action Surge')}</option></select>
 {!!combat.concentration&&<label className="flex items-center gap-2"><input data-testid="presence-replace" type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>{l('结束当前专注并替换','End and replace current concentration')}</label>}
 <button className={combatPrimary} data-testid="presence-start" disabled={blocked||!!combat.concentration&&!replace} onClick={()=>void resolution.run({ability:'draconic-presence',wildActionId:wildActionId||undefined,mode,source,actionAvailable:true,replaceConcentration:replace})}>{l('开启灵光 · 5术法点','Start aura · 5 points')}</button>
 {aura&&<p data-testid="presence-status">{active?l(`灵光生效 · ${aura.remaining}秒 · 感知 DC ${aura.dc}`,`Active · ${aura.remaining} s · Wisdom DC ${aura.dc}`):l('灵光已结束','Aura ended')}</p>}
 {active&&<button className={combatButton} data-testid="presence-end" disabled={busy} onClick={()=>void resolution.run({ability:'presence-end'})}>{l('结束专注','End concentration')}</button>}
 {state&&<>
 <label className="block">{l('新目标名称（同一生物沿用已有目标）','New target name (reuse existing entries for the same creature)')}<input className={combatInput} data-testid="presence-name" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
 <button className={combatButton} data-testid="presence-add" disabled={busy||!name.trim()} onClick={()=>void resolution.run({ability:'presence-target',name})}>{l('登记目标','Add target')}</button>
 <select className={combatInput} aria-label={l('目标','Target')} data-testid="presence-target" value={target} onChange={e=>{setTarget(e.target.value);setConfirmed(false);setImmune(false);}}><option value="">{l('选择已有目标','Choose existing target')}</option>{state.targets.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
 {chosen&&<p data-testid="presence-target-status">{chosen.immuneSeconds?l(`免疫剩余 ${chosen.immuneSeconds}秒`,`Immune for ${chosen.immuneSeconds} s`):chosen.affectedBy&&active?l(aura!.mode==='awe'?'被你魅惑，直到灵光结束':'因你恐慌，直到灵光结束',aura!.mode==='awe'?'Charmed by you until aura ends':'Frightened of you until aura ends'):l('未受此灵光状态影响','No aura condition')}{chosen.saves.length>0&&` · ${chosen.saves.at(-1)!.total} / DC ${chosen.saves.at(-1)!.dc}`}</p>}
 <label className="block">{l('豁免记录方式','Save input')}<select className={combatInput} data-testid="presence-input-mode" value={saveInput} onChange={e=>{setSaveInput(e.target.value as typeof saveInput);setConfirmed(false);}}><option value="auto">{l('直接掷d20','Roll d20')}</option><option value="physical">{l('录入实体d20','Enter physical d20')}</option><option value="total">{l('录入已结算总值','Enter resolved total')}</option></select></label>
 {saveInput==='total'?<label className="block">{l('感知豁免最终总值（包含骰点及所有修正）','Final Wisdom save total (dice and all modifiers)')}<input data-testid="presence-total" className={combatInput} type="number" min={-100} max={100} value={total} onChange={e=>setTotal(e.target.value)}/></label>:<>
 <label className="flex items-center gap-2"><input data-testid="presence-advantage" type="checkbox" checked={advantage} onChange={e=>setAdvantage(e.target.checked)}/>{l('本次豁免具有优势','Advantage on this save')}</label>
 <label className="flex items-center gap-2"><input data-testid="presence-disadvantage" type="checkbox" checked={disadvantage} onChange={e=>setDisadvantage(e.target.checked)}/>{l('本次豁免具有劣势','Disadvantage on this save')}</label>
 <p>{l(`掷${count}颗d20；优势与劣势同时存在时相互抵消。`,`Roll ${count} d20; advantage and disadvantage cancel each other.`)}</p>
 <label className="block">{l('感知豁免总修正（含熟练及其他已结算加减值）','Wisdom save modifier (including proficiency and resolved adjustments)')}<input data-testid="presence-bonus" type="number" min={-100} max={100} className={combatInput} value={bonus} onChange={e=>setBonus(e.target.value)}/></label>
 {saveInput==='physical'&&<label className="block">{l('实体骰原值（用空格分隔）','Physical d20 faces (space separated)')}<input data-testid="presence-dice" className={combatInput} value={physical} onChange={e=>setPhysical(e.target.value)}/></label>}
 <label className="block">{l('修正依据（可选）','Modifier notes (optional)')}<input data-testid="presence-note" className={combatInput} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label>
 </>}
 {chosen?.saves.at(-1)?.roll&&<p data-testid="presence-roll-receipt">d20 [{chosen.saves.at(-1)!.roll!.dice.join(', ')}] · {({normal:l('普通','normal'),advantage:l('优势取高','advantage: highest'),disadvantage:l('劣势取低','disadvantage: lowest')})[chosen.saves.at(-1)!.roll!.mode]} · {l('修正','modifier')} {chosen.saves.at(-1)!.roll!.bonus} = {chosen.saves.at(-1)!.total}{chosen.saves.at(-1)!.roll!.note&&` · ${chosen.saves.at(-1)!.roll!.note}`}</p>}

 <label className="flex items-center gap-2"><input data-testid="presence-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('该敌对生物正在60尺范围内开始回合，记录本次豁免','This hostile creature starts its turn within 60 ft; record this save')}</label>
 <label className="flex items-center gap-2"><input type="checkbox" checked={immune} onChange={e=>setImmune(e.target.checked)}/>{l('目标免疫所选魅惑／恐慌状态','Target is immune to the selected charmed/frightened condition')}</label>
 <button className={combatPrimary} data-testid="presence-save" disabled={busy||!active||!chosen||!!chosen.immuneSeconds||!confirmed||!inputReady} onClick={()=>void resolution.run(saveInput==='total'?{ability:'presence-save',targetId:target,auraId:aura!.id,number:chosen!.saves.length+1,total:Number(total),hostileTurnStartsWithin60:true,conditionImmune:immune}:{ability:'presence-roll-save',targetId:target,auraId:aura!.id,number:chosen!.saves.length+1,advantage,disadvantage,bonus:Number(bonus),rolls:saveInput==='physical'?dice:undefined,note,hostileTurnStartsWithin60:true,conditionImmune:immune}).then(ok=>{if(ok)setConfirmed(false);})}>{saveInput==='auto'?l('掷骰并记录豁免','Roll and record save'):l('记录豁免','Record save')}</button>
 <p>{l('状态由本角色记录，请同步目标角色卡。离开范围不会自动解除已施加的状态；成功豁免后的免疫跨次使用保留24小时。','Conditions are recorded here; apply them to the target sheet. Leaving the radius does not end an existing condition. Successful-save immunity persists across activations for 24 hours.')}</p>
 <label className="block">{l('经过的游戏秒数','Elapsed game seconds')}<input data-testid="presence-seconds" className={combatInput} type="number" min={1} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label>
 <label className="flex items-center gap-2"><input data-testid="presence-elapsed" type="checkbox" checked={elapsed} onChange={e=>setElapsed(e.target.checked)}/>{l('确认游戏中确已经过此时间','This time has elapsed in the game')}</label>
 <button className={combatButton} data-testid="presence-time" disabled={busy||!elapsed||!Number.isInteger(Number(seconds))||Number(seconds)<=0} onClick={()=>void resolution.run({ability:'presence-time',seconds:Number(seconds),elapsedInGame:true})}>{l('推进时间','Advance time')}</button>
 </>}
 {resolution.error&&<p role="alert">{resolution.error}</p>}
 </div>;
}
