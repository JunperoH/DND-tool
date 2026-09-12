import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel, combatAbilityModifier, parseCombatJson } from '../../../shared/combat-character';
import { CHANNEL_RESOURCE, clericSaveDC, destroyUndeadCR, type ClericAbility, type ClericSelection } from '../../../shared/cleric-combat';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';
import { ClericAreaResults, ClericHealingResults, ClericNotice, InterventionResult } from './ClericResults';

type Props = {character:CharacterRecord; zh:boolean; busy:boolean; onAction:(action:CharacterAction)=>Promise<boolean>};
type TargetForm = {name:string;creature:'undead'|'beast'|'plant'|'other';cr:string;self:boolean;hp:string;maxHp:string;amount:string;rolls:string};
const makeTarget=(ability:ClericAbility):TargetForm=>({name:'',creature:ability==='turn-undead'?'undead':ability==='charm-animals'?'beast':'other',cr:'',self:false,hp:'',maxHp:'',amount:'',rolls:''});
const dice=(value:string)=>value.trim().split(/[ ,，]+/).map(Number);
const validDice=(value:string,sides:number)=>!!value.trim() && dice(value).length===2 && dice(value).every((n)=>Number.isInteger(n)&&n>=1&&n<=sides);
export function ClericControls(props:Props & {ability:ClericAbility}) {
  const {character,zh,busy,ability}=props,l=(cn:string,en:string)=>zh?cn:en;
  const combat=readCombatState(character.combat_state_json),level=classLevel(character,'cleric'),state=combat.classState.cleric;
  const resource=parseCombatJson<Record<string,{used:number;max:number}>>(character.feature_resources_json,{})[CHANNEL_RESOURCE],remaining=(resource?.max??0)-(resource?.used??0);
  const [targets,setTargets]=useState<TargetForm[]>([makeTarget(ability)]),[confirmed,setConfirmed]=useState(false),[manual,setManual]=useState(false),[raw,setRaw]=useState(''),[request,setRequest]=useState('');
  const [friendlyTo,setFriendlyTo]=useState(''),[targetNotCharmer,setTargetNotCharmer]=useState(false);
  const charmed=activeConditions(character,combat).has('charmed');
  const resolution=useCombatResolution(character,busy,props.onAction);
  const intervention=ability==='divine-intervention',life=ability==='preserve-life',peace=ability==='balm-peace',area=!intervention&&!life&&!peace;
  const update=(index:number,next:Partial<TargetForm>)=>setTargets(targets.map((target,i)=>i===index?{...target,...next}:target));
  const friendlyNames=friendlyTo.split(/[,，\n]/).map((name)=>name.trim()).filter(Boolean);
  const wisdom=combatAbilityModifier(character,'wis'),peaceFormula=`2d6 ${wisdom<0?'−':'+'} ${Math.abs(wisdom)}`;
  const names=targets.map((target)=>target.self?character.name:target.name.trim());
  const total=targets.reduce((sum,target)=>sum+(Number(target.amount)||0),0);
  const cap=(target:TargetForm)=>Math.max(0,Math.floor(Number(target.self?character.max_hp:target.maxHp)/2)-Number(target.self?character.current_hp:target.hp));
  const invalid=busy || cannotAct(character,combat) || !combat.classState.ownTurn || (intervention
    ? !request.trim() || state.intervention.waitForRest || state.intervention.secondsLeft>0 || (level<20&&manual&&(!raw.trim()||!Number.isInteger(Number(raw))||Number(raw)<1||Number(raw)>100))
    : !remaining || !confirmed || (ability==='charm-animals' && (friendlyNames.length>40 || new Set(friendlyNames.map((name)=>name.toLocaleLowerCase())).size!==friendlyNames.length || friendlyNames.some((name)=>name.length>100))) || (area && charmed && !targetNotCharmer) || ((life||peace)&&!targets.length) || new Set(names.map((name)=>name.toLocaleLowerCase())).size!==names.length || names.some((name)=>!name) || targets.some((target)=>
      (ability==='turn-undead' && target.cr!=='' && (!Number.isFinite(Number(target.cr))||Number(target.cr)<0||Number(target.cr)>100)) ||
      (life && (!target.amount.trim()||!Number.isInteger(Number(target.amount))||Number(target.amount)<1||Number(target.amount)>cap(target)||(!target.self&&(!target.hp.trim()||!target.maxHp.trim()||!Number.isInteger(Number(target.hp))||!Number.isInteger(Number(target.maxHp))||Number(target.hp)<0||Number(target.maxHp)<1)))) ||
      (peace && (target.name.trim().toLocaleLowerCase()===character.name.trim().toLocaleLowerCase() || (manual&&!validDice(target.rolls,6))))) || (life && (total>5*level || targets.filter((target)=>target.self).length>1)) || (ability==='radiance-dawn'&&manual&&!validDice(raw,10)));
  async function run() {
    if(invalid)return;
    let selection:ClericSelection;
    if(intervention)selection={ability,request:request.trim(),roll:manual&&level<20?Number(raw):undefined};
    else if(life)selection={ability,eligibleTargets:true,targets:targets.map((target)=>({name:target.self?character.name:target.name.trim(),self:target.self,amount:Number(target.amount),hp:Number(target.hp)||0,maxHp:Number(target.maxHp)||1,creature:'other'}))};
    else if(peace)selection={ability,eligibleMovement:true,targets:targets.map((target)=>({name:target.name.trim(),rolls:manual?dice(target.rolls):undefined}))};
    else selection={ability,eligibleTargets:true,targetNotCharmer,friendlyTo:ability==='charm-animals'?friendlyNames:[],targets:targets.map((target)=>({name:target.name.trim(),creature:target.creature,cr:target.cr.trim()?Number(target.cr):null})),rolls:ability==='radiance-dawn'&&manual?dice(raw):undefined};
    if(await resolution.run(selection))setConfirmed(false);
  }
  const confirmLabel=life?l('圣徽已展示；目标在 30 尺内，均非不死生物或构装体','Holy symbol presented; targets within 30 ft, none undead or constructs'):peace?l('本动作移动不超过当前速度；每个其他目标都经过 5 尺内，且各只治疗一次','Move up to current speed during this action; pass within 5 ft of each other target and heal each once'):ability==='turn-undead'?l('已展示圣徽并祈祷；目标均为 30 尺内能看见或听见我的不死生物','Holy symbol and prayer; each target is undead within 30 ft that can see or hear me'):ability==='charm-animals'?l('已展示圣徽并呼唤神名；目标均为 30 尺内能看见我的野兽或植物','Holy symbol and deity invoked; each target is a beast or plant within 30 ft that can see me'):ability==='orders-demand'?l('已展示圣徽；选定目标均在 30 尺内，且能看见或听见我','Holy symbol presented; chosen targets within 30 ft can see or hear me'):l('已展示圣徽；目标均为 30 尺内的敌对生物，且没有全身掩护','Holy symbol presented; hostile targets within 30 ft have no total cover');
  return <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]" data-testid="cleric-controls">
    {!intervention && <p>{l('引导神力','Channel Divinity')} {remaining}/{resource?.max??0} · {area?`${ability==='radiance-dawn'?l('体质','CON'):l('感知','WIS')} DC ${clericSaveDC(character)}`:life?l(`分配 ${total}/${5*level} HP；最多恢复到各目标半血`,`Allocate ${total}/${5*level} HP; restore each target to at most half HP`):l(`每名目标 ${peaceFormula} HP，至少 1`,`Each target: ${peaceFormula} HP, minimum 1`)}</p>}
    {ability==='turn-undead' && destroyUndeadCR(character)!==null && <p>{l(`摧毁不死生物：豁免失败且 CR ≤ ${destroyUndeadCR(character)}`,`Destroy Undead: failed save and CR ≤ ${destroyUndeadCR(character)}`)}</p>}
    {ability==='charm-animals' && <label className="block space-y-1"><span>{l('额外指定的友善对象（逗号分隔，可留空）','Additional friendly creatures (comma separated, optional)')}</span><input className={combatInput} maxLength={4000} value={friendlyTo} onChange={(e)=>setFriendlyTo(e.target.value)}/></label>}
    {area&&charmed&&<label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={targetNotCharmer} onChange={(e)=>setTargetNotCharmer(e.target.checked)}/><span>{l('这些目标均不是魅惑我的生物','None of these targets is charming me')}</span></label>}
    {ability==='radiance-dawn' && <p>{l(`伤害 2d10 + ${level} 光耀；同时驱散 30 尺内魔法黑暗。`,`Damage: 2d10 + ${level} radiant; dispel magical darkness within 30 ft.`)}</p>}
    {intervention?<><label className="block space-y-1"><span>{l('请求神祇提供的援助','Aid requested from your deity')}</span><textarea className={combatInput} maxLength={300} value={request} onChange={(e)=>setRequest(e.target.value)}/></label><p>{level>=20?l('20 级自动成功；具体援助由 DM 决定。','Level 20 succeeds automatically; the DM decides the aid.'):l(`d100 ≤ ${level} 成功；失败后长休恢复，成功后等待七天。`,`d100 ≤ ${level} succeeds; recover after a long rest on failure or seven days on success.`)}</p>{state.intervention.waitForRest&&<p>{l('长休后可重试','Retry after a long rest')}</p>}{state.intervention.secondsLeft>0&&<p>{l('七天冷却尚未结束，可在游戏时间面板推进已过去的时间。','Seven-day cooldown is active; advance elapsed time in the game-time panel.')}</p>}</>:<>
      <div className="space-y-2">{targets.map((target,index)=><div key={index} data-testid={`channel-input-target-${index}`} className="space-y-2 rounded border border-[#d6d0c7] p-3">
        <div className="flex items-center justify-between gap-2"><strong>{l(`目标 ${index+1}`,`Target ${index+1}`)}</strong><button className={combatButton} disabled={busy} onClick={()=>setTargets(targets.filter((_,i)=>i!==index))}>{l('移除','Remove')}</button></div>
        {life && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={target.self} onChange={(e)=>update(index,{self:e.target.checked})}/><span>{l('治疗自身','Heal self')}</span></label>}
        {!target.self && <label className="block space-y-1"><span>{l('目标名称','Target name')}</span><input className={combatInput} maxLength={100} value={target.name} onChange={(e)=>update(index,{name:e.target.value})}/></label>}
        {ability==='charm-animals' && <select className={combatInput} aria-label={l('目标生物类型','Target creature type')} value={target.creature} onChange={(e)=>update(index,{creature:e.target.value as TargetForm['creature']})}><option value="beast">{l('野兽','Beast')}</option><option value="plant">{l('植物','Plant')}</option></select>}
        {ability==='turn-undead' && destroyUndeadCR(character)!==null && <label className="block space-y-1"><span>{l('挑战等级（未知可留空）','Challenge rating (leave blank if unknown)')}</span><input className={combatInput} type="number" min={0} step="any" value={target.cr} onChange={(e)=>update(index,{cr:e.target.value})}/></label>}
        {life && <>{!target.self && <div className="grid gap-2 sm:grid-cols-2"><label className="block space-y-1"><span>{l('目标当前 HP','Target current HP')}</span><input className={combatInput} type="number" min={0} value={target.hp} onChange={(e)=>update(index,{hp:e.target.value})}/></label><label className="block space-y-1"><span>{l('目标最大 HP','Target maximum HP')}</span><input className={combatInput} type="number" min={1} value={target.maxHp} onChange={(e)=>update(index,{maxHp:e.target.value})}/></label></div>}<label className="block space-y-1"><span>{l('分配治疗 HP','Healing HP allocated')} · {l('最多','Max')} {cap(target)}</span><input className={combatInput} aria-label={l('分配治疗 HP','Healing HP allocated')} type="number" min={1} max={cap(target)} value={target.amount} onChange={(e)=>update(index,{amount:e.target.value})}/></label></>}
        {peace&&manual&&<label className="block space-y-1"><span>{l('实体 2d6（两颗，空格分隔）','Physical 2d6 (two dice, space separated)')}</span><input className={combatInput} value={target.rolls} onChange={(e)=>update(index,{rolls:e.target.value})}/></label>}
      </div>)}</div><button className={combatButton} disabled={busy||targets.length>=40} onClick={()=>setTargets([...targets,makeTarget(ability)])}>{l('添加目标','Add target')}</button>
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e)=>setConfirmed(e.target.checked)}/><span>{confirmLabel}</span></label>
    </>}
    {(ability==='radiance-dawn'||peace||(intervention&&level<20)) && <><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e)=>setManual(e.target.checked)}/><span>{l('录入实体骰','Enter physical dice')}</span></label>{manual&&!peace&&<label className="block space-y-1"><span>{intervention?l('d100 结果（1–100）','d100 result (1–100)'):l('实体 2d10（两颗，空格分隔）','Physical 2d10 (two dice, space separated)')}</span><input className={combatInput} value={raw} onChange={(e)=>setRaw(e.target.value)}/></label>}</>}
    {intervention&&manual&&level<20&&<p>{l('百分位骰的总结果 00 请按 100 录入。','Enter a percentile total of 00 as 100.')}</p>}
    <button data-testid="resolve-cleric-action" className={combatPrimary} disabled={invalid} onClick={(e)=>{if(e.detail<2)void run();}}>{intervention?l('祈求神圣干预','Request Divine Intervention'):l('使用并结算','Use & resolve')}</button>
    <ClericNotice {...props} resolution={resolution}/>
    {area&&<ClericAreaResults {...props}/>} {(life||peace)&&<ClericHealingResults {...props}/>} {intervention&&<InterventionResult {...props}/>}
  </div>;
}
