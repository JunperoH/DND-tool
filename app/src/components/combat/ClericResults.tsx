import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel, hasCombatFeature } from '../../../shared/combat-character';
import { clericProfiles, clericFeatures, type ClericAbility, type ClericSelection } from '../../../shared/cleric-combat';
import type { ChannelArea } from '../../../shared/cleric-state';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

type Props = {character:CharacterRecord; zh:boolean; busy:boolean; onAction:(action:CharacterAction)=>Promise<boolean>};
const outcomes = {pending:['待豁免','Awaiting save'],none:['不受影响','Unaffected'],turned:['被驱散','Turned'],destroyed:['摧毁','Destroyed'],charmed:['被魅惑','Charmed'],damage:['光耀伤害','Radiant damage'],ended:['效果已结束','Effect ended']};
export function ClericNotice({resolution,character,zh}:Pick<Props,'character'|'zh'> & {resolution:ReturnType<typeof useCombatResolution>}) {
  const event=readCombatState(character.combat_state_json).classState.events.find((entry)=>entry.id===resolution.lastId);
  return <>{event && <p role="status" className="text-sm text-[#355a50]">{zh?event.summary:event.summaryEn}</p>}{resolution.error && <p role="alert" className="text-sm text-[#a81f2b]">{zh?'未结算，请检查目标、剩余次数和当前状态；角色有更新时请刷新。':'Not resolved. Check targets, remaining uses and current state; refresh if the character changed.'}</p>}</>;
}
export function ClericAreaResults(props:Props & {ability:ClericAbility}) {
  const {character,zh,busy,ability}=props,l=(cn:string,en:string)=>zh?cn:en;
  const areas=readCombatState(character.combat_state_json).classState.cleric.areas.filter((area)=>area.ability===ability);
  const resolution=useCombatResolution(character,busy,props.onAction);
  return <div className="space-y-3">{[...areas].reverse().map((area)=><section key={area.id} data-testid="channel-area-result" className="space-y-2 rounded-md border border-[#c9c2b8] bg-[#faf7f0] p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{l('本次目标结果','Target results')} · DC {area.dc}</strong><button className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'end-channel-area',effectId:area.id})}>{l('关闭记录','Close record')}</button></div>
    <p>{area.ability==='radiance-dawn'?l(`本次伤害 ${area.damage}；目标成功减半，再处理抗性。`,`Base damage ${area.damage}; halve on a successful save, then apply resistance.`):area.ability==='orders-demand'?l('直到自己下回合结束，或目标受到伤害。','Until the end of your next turn or until the target takes damage.'):l(`剩余 ${area.secondsLeft} 秒；目标受到伤害即结束。`,`${area.secondsLeft} seconds left; taking damage ends the effect.`)}</p>
    {area.ability==='charm-animals' && <p>{l('被魅惑时友善于：你','While charmed, friendly to: you')}{area.friendlyTo.length?' · '+area.friendlyTo.join(', '):''}</p>}
    {area.ability==='turn-undead' && <p className="text-sm">{l('被驱散者不能反应，须尽量远离你，不能自愿进入你 30 尺内；动作限疾走或挣脱，无法移动时可闪避。','A turned creature cannot react, must move away and cannot willingly come within 30 ft. Its action is Dash or escape; it may Dodge if unable to move.')}</p>}
    {area.targets.map((target,index)=><ChannelTarget key={index} {...props} area={area} index={index} target={target}/>)}
  </section>)}<ClericNotice {...props} resolution={resolution}/></div>;
}
function ChannelTarget(props:Props & {area:ChannelArea;index:number;target:ChannelArea['targets'][number]}) {
  const {character,zh,busy,area,index,target}=props,l=(cn:string,en:string)=>zh?cn:en;
  const resolution=useCombatResolution(character,busy,props.onAction);
  const [result,setResult]=useState<'roll'|'passed'|'failed'|'immune'|''>(''),[bonus,setBonus]=useState(''),[mode,setMode]=useState<'normal'|'advantage'|'disadvantage'>('normal');
  const [manual,setManual]=useState(false),[raw,setRaw]=useState(''),[damageModifier,setDamageModifier]=useState<'normal'|'resistant'|'vulnerable'|'immune'>('normal'),[drop,setDrop]=useState(false),[cr,setCr]=useState('');
  const dice=raw.trim().split(/[ ,，]+/).map(Number),count=mode==='normal'?1:2;
  const invalid=busy || !result || (result==='roll' && (!bonus.trim() || !Number.isInteger(Number(bonus)) || Math.abs(Number(bonus))>100 || (manual && (!raw.trim() || dice.length!==count || dice.some((n)=>!Number.isInteger(n)||n<1||n>20)))));
  const resolve=()=>{if(!invalid && result)void resolution.run({ability:'channel-save',effectId:area.id,index,result,bonus:Number(bonus)||0,mode,rolls:result==='roll'&&manual?dice:undefined,damageModifier,dropHeld:drop});};
  const pending=target.save==='pending' && target.outcome!=='ended';
  return <div className="space-y-2 rounded border border-[#d6d0c7] bg-[#fffdfa] p-3" data-testid={`channel-target-${index}`}>
    <h4 className="font-semibold [overflow-wrap:anywhere]">{target.name} · {outcomes[target.outcome][zh?0:1]}{target.outcome==='damage'?` ${target.damage}`:''}</h4>
    {target.saveTotal!==null && <p>{l('豁免合计','Save total')}: {target.saveTotal} / DC {area.dc}</p>}
    {pending && <><select className={combatInput} aria-label={l('目标豁免方式','Target save resolution')} value={result} onChange={(e)=>setResult(e.target.value as typeof result)}><option value="">{l('选择豁免方式','Choose save resolution')}</option><option value="roll">{l('掷豁免','Roll save')}</option><option value="passed">{l('桌上豁免成功','Passed at the table')}</option><option value="failed">{l('桌上豁免失败','Failed at the table')}</option><option value="immune">{l('目标不受此效果影响','Target unaffected by this effect')}</option></select>
      {result==='roll' && <><label className="block space-y-1"><span>{l('目标当前豁免加值','Target current save modifier')}</span><input className={combatInput} type="number" value={bonus} onChange={(e)=>setBonus(e.target.value)}/></label><select className={combatInput} aria-label={l('目标豁免掷骰模式','Target save mode')} value={mode} onChange={(e)=>setMode(e.target.value as typeof mode)}><option value="normal">{l('普通','Normal')}</option><option value="advantage">{l('优势','Advantage')}</option><option value="disadvantage">{l('劣势','Disadvantage')}</option></select><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e)=>setManual(e.target.checked)}/><span>{l('录入实体 d20','Enter physical d20')}</span></label>{manual && <label className="block space-y-1"><span>{l(`原始 d20（${count} 颗，空格分隔）`,`Raw d20 (${count} dice, space separated)`)}</span><input className={combatInput} value={raw} onChange={(e)=>setRaw(e.target.value)}/></label>}</>}
      {area.ability==='radiance-dawn' && <select className={combatInput} aria-label={l('目标光耀伤害修正','Target radiant damage modifier')} value={damageModifier} onChange={(e)=>setDamageModifier(e.target.value as typeof damageModifier)}><option value="normal">{l('无额外减免','No additional modifier')}</option><option value="resistant">{l('光耀抗性','Radiant resistance')}</option><option value="vulnerable">{l('光耀易伤','Radiant vulnerability')}</option><option value="immune">{l('光耀免疫','Radiant immunity')}</option></select>}
      {area.ability==='orders-demand' && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={drop} onChange={(e)=>setDrop(e.target.checked)}/><span>{l('若豁免失败，丢弃持有物品','Drop held items on a failed save')}</span></label>}
      <button className={combatPrimary} disabled={invalid} onClick={(e)=>{if(e.detail<2)resolve();}}>{l('结算目标豁免','Resolve target save')}</button>
    </>}
    {area.ability==='turn-undead' && area.destroyCR!==null && target.cr===null && target.outcome!=='ended' && <div className="space-y-1"><p>{l(`若 CR ≤ ${area.destroyCR} 且豁免失败，则摧毁；未知 CR 需由 DM 确认。`,`A failed save destroys CR ≤ ${area.destroyCR}; confirm unknown CR with the DM.`)}</p><input className={combatInput} aria-label={l('DM 确认的挑战等级','DM-confirmed challenge rating')} type="number" min={0} step="any" value={cr} onChange={(e)=>setCr(e.target.value)}/><button className={combatButton} disabled={busy||!cr.trim()||!Number.isFinite(Number(cr))||Number(cr)<0||Number(cr)>100} onClick={()=>void resolution.run({ability:'channel-target-cr',effectId:area.id,index,cr:Number(cr)})}>{l('确认 CR','Confirm CR')}</button></div>}
    {target.dropped && <p>{l('目标已被要求丢弃持有物品。','The target must drop its held items.')}</p>}
    {!['pending','none','ended'].includes(target.outcome) && <div className="flex flex-wrap gap-2"><button className={combatButton} disabled={busy||target.applied} onClick={()=>void resolution.run({ability:'channel-target-end',effectId:area.id,index,reason:'applied'})}>{target.applied?l('已在目标卡落实','Applied on target sheet'):l('标记目标卡已处理','Mark applied on target sheet')}</button>{['turned','charmed'].includes(target.outcome) && <><button className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'channel-target-end',effectId:area.id,index,reason:'damaged'})}>{l('目标受伤，效果结束','Target took damage; end effect')}</button><button className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'channel-target-end',effectId:area.id,index,reason:'ended'})}>{l('记录效果已结束','Record effect ended')}</button></>}</div>}
    <ClericNotice {...props} resolution={resolution}/>
  </div>;
}
export function ClericHealingResults(props:Props & {ability:ClericAbility}) {
  const {character,zh,busy,ability}=props,l=(cn:string,en:string)=>zh?cn:en,resolution=useCombatResolution(character,busy,props.onAction);
  const records=readCombatState(character.combat_state_json).classState.cleric.healing.filter((entry)=>entry.ability===ability);
  return <div className="space-y-2">{[...records].reverse().map((record)=><section className="space-y-2 rounded border border-[#c9c2b8] p-3" data-testid="channel-healing-result" key={record.id}>
    <strong>{l('本次治疗','Healing results')}</strong>{record.targets.map((target,index)=><div className="flex flex-wrap items-center justify-between gap-2" key={index}><span>{target.name} · +{target.amount} HP</span><button className={combatButton} disabled={busy||target.applied} onClick={()=>void resolution.run({ability:'channel-healing-applied',effectId:record.id,index})}>{target.applied?l('已处理','Applied'):l('标记目标已治疗','Mark healed on target sheet')}</button></div>)}
    <button className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'end-channel-healing',effectId:record.id})}>{l('关闭治疗记录','Close healing record')}</button>
  </section>)}<ClericNotice {...props} resolution={resolution}/></div>;
}
export function InterventionResult(props:Props) {
  const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,resolution=useCombatResolution(character,busy,props.onAction),[ruling,setRuling]=useState('');
  const attempt=readCombatState(character.combat_state_json).classState.cleric.intervention.attempt;
  if(!attempt)return null;
  return <section className="space-y-2 rounded border border-[#c9c2b8] p-3" data-testid="intervention-result"><p>{l('请求','Request')}: {attempt.request}</p><strong>{attempt.success?l('祈求成功','Successful request'):l('祈求失败','Request failed')} · {attempt.roll===null?l('20 级自动成功','Level 20 automatic success'):`d100=${attempt.roll}`}</strong>{attempt.ruling?<p>{l('DM 裁定','DM ruling')}: {attempt.ruling}</p>:attempt.success?<><label className="block space-y-1"><span>{l('DM 决定的具体援助','Aid decided by the DM')}</span><textarea className={combatInput} maxLength={500} value={ruling} onChange={(e)=>setRuling(e.target.value)}/></label><button className={combatButton} disabled={busy||!ruling.trim()} onClick={()=>void resolution.run({ability:'intervention-ruling',attemptId:attempt.id,ruling:ruling.trim()})}>{l('记录 DM 裁定','Record DM ruling')}</button></>:null}<ClericNotice {...props} resolution={resolution}/></section>;
}
export function ClericEffects(props:Props) {
  const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,resolution=useCombatResolution(character,busy,props.onAction),[minutes,setMinutes]=useState('1');
  const state=readCombatState(character.combat_state_json).classState.cleric;
  if(classLevel(character,'cleric')<2 && !state.areas.length && !state.healing.length && !state.intervention.attempt)return null;
  const duration=state.intervention.secondsLeft;
  const totalMinutes=Math.ceil(duration/60),days=Math.floor(totalMinutes/1440),hours=Math.floor(totalMinutes%1440/60),minutePart=totalMinutes%60;
  const remainingTime=[days?l(`${days} 天`,`${days} d`):'',hours?l(`${hours} 小时`,`${hours} h`):'',minutePart?l(`${minutePart} 分钟`,`${minutePart} min`):''].filter(Boolean).join(' ');
  const available=(ability:ClericAbility)=>hasCombatFeature(character,'cleric',clericProfiles[ability].level,clericFeatures[ability]);
  return <section className="space-y-2 rounded-md border border-[#c9c2b8] bg-[#fffdfa] p-4 text-sm [overflow-wrap:anywhere]" data-testid="cleric-effects"><h3 className="font-semibold">{l('引导神力与游戏时间','Channel Divinity & game time')}</h3><p>{l('各领域与圣武士共用引导神力次数；短休或长休恢复。','Domains and paladin share Channel Divinity uses; restored by a short or long rest.')}</p>
    <p>{l('各目标豁免、伤害与治疗结果在对应能力行内处理。','Resolve target saves, damage and healing directly in each ability row.')}</p>
    {state.intervention.waitForRest && <p>{l('神圣干预：等待长休后重试。','Divine Intervention: retry after a long rest.')}</p>}
    {duration>0 && <p>{l(`神圣干预：剩余 ${remainingTime}。`,`Divine Intervention: ${remainingTime} remaining.`)}</p>}
    <label className="block space-y-1"><span>{l('场外经过的分钟数','Minutes elapsed outside combat')}</span><input className={combatInput} type="number" min={1} max={10080} value={minutes} onChange={(e)=>setMinutes(e.target.value)}/></label><button className={combatButton} disabled={busy||!minutes.trim()||!Number.isInteger(Number(minutes))||Number(minutes)<1||Number(minutes)>10080} onClick={()=>void resolution.run({ability:'cleric-time',minutes:Number(minutes)} satisfies ClericSelection)}>{l('推进游戏时间','Advance game time')}</button>
    {[...new Set(state.areas.map((area)=>area.ability))].filter((ability)=>!available(ability)).map((ability)=><ClericAreaResults key={ability} {...props} ability={ability}/>)}
    {[...new Set(state.healing.map((record)=>record.ability))].filter((ability)=>!available(ability)).map((ability)=><ClericHealingResults key={ability} {...props} ability={ability}/>)}
    {!available('divine-intervention')&&state.intervention.attempt&&<InterventionResult {...props}/>}
    <ClericNotice {...props} resolution={resolution}/>
  </section>;
}
