import {hasTides,tidesReady} from '../../../shared/tides-chaos';
import {hasTrance,tranceMinimum} from '../../../shared/trance-order-state';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from '../../../shared/sorcerer-favored';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function FavoredDeathControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}){
 const combat=readCombatState(character.combat_state_json);
 const [tidesChoice,setTidesChoice]=useState<boolean|undefined>(undefined),[otherMode,setOtherMode]=useState<'normal'|'advantage'|'disadvantage'|'both'>('normal');
 const tides=tidesChoice??tidesReady(character,combat,'save'),tidesAvailable=hasTides(character)&&!combat.classState.sorcerer.tides?.used;
 const useTides=tides&&tidesAvailable,adv=useTides||otherMode==='advantage'||otherMode==='both',dis=otherMode==='disadvantage'||otherMode==='both',count=adv===dis?1:2;
 const [minimum,setMinimum]=useState(true);
 const [manual,setManual]=useState(false),[raw,setRaw]=useState(''),[bonus,setBonus]=useState('0'),[reason,setReason]=useState(''),[favorRaw,setFavorRaw]=useState(''),[favorManual,setFavorManual]=useState(false);
 const rawDice=raw.trim().split(/[\s,，]+/).map(Number);
 const resolution=useCombatResolution(character,busy,onAction),save=readCombatState(character.combat_state_json).classState.sorcerer.deathSave,l=(cn:string,en:string)=>zh?cn:en;
 if(!ownsFavoredByGods(character)&&!hasTrance(character)&&!hasTides(character)&&save?.status!=='pending')return null;
 const pending=save?.status==='pending'&&character.life_status==='dying'&&(character.current_hp??0)===0;
 const resource=JSON.parse(character.feature_resources_json||'{}')[FAVORED_BY_GODS_RESOURCE],available=ownsFavoredByGods(character)&&!!resource&&resource.used<resource.max;
 const dice=favorRaw.trim().split(/[\s,，]+/).map(Number),validFavor=!favorManual||(dice.length===2&&dice.every(n=>Number.isInteger(n)&&n>=1&&n<=4));
 const valid=Number.isInteger(Number(bonus))&&Number(bonus)>=-100&&Number(bonus)<=100&&(!Number(bonus)||!!reason.trim())&&(!manual||(raw.trim()!==''&&rawDice.length===count&&rawDice.every(n=>Number.isInteger(n)&&n>=1&&n<=20)));
 return <div data-testid="favored-death" className="space-y-2 rounded border border-border p-3 text-sm">
 <p>{ownsFavoredByGods(character)?l('掷死亡豁免；失败后可选择众神眷恩，再计入成败次数。自然1仍为两次失败，自然20恢复1生命。','Roll a death save; on failure, choose Favored by the Gods before applying counters. Natural 1 means two failures; natural 20 restores 1 HP.'):l('掷死亡豁免并记录成败次数；修正值不包含属性加值。','Roll a death save and record the outcome; the modifier does not include an ability modifier.')}</p>
 {tranceMinimum(character,readCombatState(character.combat_state_json))>1&&<p data-testid="death-trance">{l('秩序恍惚：选用时原始 d20 低于10按10结算，原始1不会计作两次失败；20仍恢复1生命。','Trance of Order: when selected, raw d20 below 10 is treated as 10; a raw 1 does not cause two failures. A 20 still restores 1 HP.')}</p>}
 {save&&<p data-testid="death-roll-result">d20 [{(save.dice??[save.roll]).join(' / ')}]{save.mode&&` (${save.mode})`}{save.tidesOfChaos&&l(' · 混乱之潮已使用',' · Tides of Chaos used')}{save.d20Minimum&&` → max(${save.d20Minimum}, ${save.roll})`} +{save.bonus}{save.favored&&` + 2d4 [${save.favored.join(', ')}]`} = {save.total} · {save.status==='pending'?l('失败待处理','Failed, awaiting decision'):save.status==='cancelled'?l('已取消','Cancelled'):l('已结算','Resolved')}</p>}
 {!pending&&character.life_status==='dying'&&<>
 {tranceMinimum(character,readCombatState(character.combat_state_json))>1&&<label className="flex min-h-11 items-center gap-2"><input data-testid="death-use-minimum" type="checkbox" checked={minimum} onChange={e=>setMinimum(e.target.checked)}/>{l('本次选用低骰按10处理','Treat a low roll as 10 for this save')}</label>}
 {hasTides(character)&&<label className="flex min-h-11 items-center gap-2"><input data-testid="death-use-tides" type="checkbox" disabled={busy||!tidesAvailable} checked={useTides} onChange={e=>setTidesChoice(e.target.checked)}/>{l('本次使用混乱之潮获得优势（掷骰时消耗）','Use Tides of Chaos for advantage (spent when rolled)')}</label>}
 <label>{l('其他优势／劣势','Other advantage / disadvantage')}<select data-testid="death-other-mode" className={combatInput} value={otherMode} onChange={e=>setOtherMode(e.target.value as typeof otherMode)}><option value="normal">{l('无','None')}</option><option value="advantage">{l('优势','Advantage')}</option><option value="disadvantage">{l('劣势','Disadvantage')}</option><option value="both">{l('两者都有','Both')}</option></select></label>
 <p data-testid="death-dice-preview">{count===1?'1d20':adv?'2d20kh1':'2d20kl1'}</p>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="death-roll-manual" type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)}/>{l('录入实体d20','Enter physical d20')}</label>
 {manual&&<input data-testid="death-roll-die" aria-label="d20" className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/>}
 <label>{l('死亡豁免总修正（默认0；不计属性）','Total death-save modifier (default 0; no ability modifier)')}<input className={combatInput} value={bonus} onChange={e=>setBonus(e.target.value)}/></label>
 {!!Number(bonus)&&<label>{l('修正来源（如法术或全豁免熟练）','Modifier source (such as a spell or proficiency in all saves)')}<input className={combatInput} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
 <button data-testid="death-roll-submit" className={combatPrimary} disabled={busy||!valid} onClick={()=>void resolution.run({ability:'roll-favored-death-save',applyMinimum:minimum,rolls:manual?rawDice:undefined,useTides,otherMode,bonus:Number(bonus),modifierReason:reason})}>{l('掷死亡豁免','Roll death save')}</button>
 </>}
 {pending&&<>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="death-favor-manual" type="checkbox" checked={favorManual} onChange={e=>setFavorManual(e.target.checked)}/>{l('录入实体2d4','Enter physical 2d4')}</label>
 {favorManual&&<input data-testid="death-favor-dice" aria-label="2d4" className={combatInput} value={favorRaw} onChange={e=>setFavorRaw(e.target.value)}/>}
 <button data-testid="death-favor-use" className={combatPrimary} disabled={busy||!available||!validFavor||(save.total>=10&&save.roll!==1)} onClick={()=>void resolution.run({ability:'resolve-favored-death-save',saveId:save.id,useFavored:true,stillResolving:true,rolls:favorManual?dice as [number,number]:undefined})}>{l('使用众神眷恩并结算','Use Favored by the Gods and resolve')}</button>
 <button data-testid="death-favor-decline" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'resolve-favored-death-save',saveId:save.id,useFavored:false,stillResolving:true})}>{l('不追加，确认原结果','Apply original result without adding')}</button>
 {!available&&<p>{l('众神眷恩没有可用次数。','No Favored by the Gods uses remain.')}</p>}
 </>}
 {resolution.error&&<p role="alert">{l('未保存，请检查生命状态、当前死亡豁免和骰点。','Not saved: check life status, the current death save and dice.')}</p>}
 </div>;
}
