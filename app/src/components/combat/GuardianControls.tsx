import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { guardianDC, guardianIssue, guardianLimit } from '../../../shared/perfected-guardian';
import { activeArmorModel, THUNDER_GAUNTLETS } from '../../../shared/armor-model';
import { buildRollActions } from '../../../shared/combat-rolls';
import type { GuardianRecord } from '../../../shared/perfected-guardian-state';
import { useCombatResolution } from './useCombatResolution';
import { WeaponActionControls } from './WeaponActionControls';
import { combatInput, combatPrimary, combatButton } from './styles';

type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function GuardianControls(props: Props) {
  const combat = readCombatState(props.character.combat_state_json), state = combat.classState.artificer.arcaneArmor.guardian;
  return <GuardianForm key={`${props.character.id}:${state?.records[0]?.id}:${state?.records[0]?.status}`} {...props}/>;
}
function GuardianForm({character, zh, busy, onAction}: Props) {
  const l = (cn:string,en:string)=>zh?cn:en, combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.arcaneArmor.guardian;
  const armor = activeArmorModel(character,combat), record = state?.records.find(r=>r.status==='pull'||r.status==='attack');
  const [target,setTarget]=useState(''),[size,setSize]=useState<'Tiny'|'Small'|'Medium'|'Large'|'Huge'>('Medium'),[distance,setDistance]=useState('30');
  const [confirmed,setConfirmed]=useState(false),[modifier,setModifier]=useState('0'),[raw,setRaw]=useState(''),[mode,setMode]=useState<'normal'|'advantage'|'disadvantage'>('normal');
  const resolution = useCombatResolution(character,busy,onAction), rolls = raw.trim()?raw.trim().split(/[\s,，]+/).map(Number):undefined;
  const valid = confirmed && !!target.trim() && Number(distance)>=0 && Number(distance)<=30 && Number.isInteger(Number(modifier)) && Math.abs(Number(modifier))<=1000
    && (!rolls || (rolls.length===(mode==='normal'?1:2)&&rolls.every(n=>Number.isInteger(n)&&n>=1&&n<=20)));
  return <section data-testid="guardian-controls" className="min-w-0 space-y-3 text-sm">
    <p data-testid="guardian-uses">{l('剩余次数','Uses remaining')} {Math.max(0,guardianLimit(character)-(state?.used??0))}/{guardianLimit(character)} · {l('长休恢复，短休不恢复','Restored on a long rest, not a short rest')} · DC {guardianDC(character)}</p>
    <p>{l('可见的巨型或更小生物在30尺内结束回合时，消耗反应使其进行力量豁免。失败后可拉拽最多25尺至空位；实际拉到5尺内，可进行同一次反应的一次近战武器攻击。','When a visible Huge or smaller creature ends its turn within 30 ft, spend your reaction to force a Strength save. On failure, pull it up to 25 ft to an unoccupied space. Pulling it within 5 ft allows one melee weapon attack as part of this reaction.')}</p>
    {record ? <GuardianFollowup key={`${record.id}:${record.status}`} character={character} zh={zh} busy={busy} onAction={onAction} record={record}/> : <>
      {guardianIssue(character,combat) && <p>{l('再次使用需要15级完美装甲、已穿戴守护者型号、可用反应及剩余次数。','To use again, you need level 15 Perfected Armor, worn Guardian armor, an available reaction and a remaining use.')}</p>}
      <label className="block">{l('结束回合的生物','Creature ending its turn')}<input data-testid="guardian-target" className={combatInput} maxLength={100} value={target} disabled={busy} onChange={e=>setTarget(e.target.value)}/></label>
      <label className="block">{l('体型','Size')}<select data-testid="guardian-size" className={combatInput} value={size} disabled={busy} onChange={e=>setSize(e.target.value as typeof size)}>{(['Tiny','Small','Medium','Large','Huge'] as const).map((s,i)=><option key={s} value={s}>{zh?['微型','小型','中型','大型','巨型'][i]:s}</option>)}</select></label>
      <label className="block">{l('触发时距离（尺）','Distance at trigger (ft)')}<input data-testid="guardian-distance" className={combatInput} type="number" min={0} max={30} value={distance} disabled={busy} onChange={e=>setDistance(e.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="guardian-trigger-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>{l('目标现在可见，且刚结束自己的回合','The target is visible and has just ended its own turn')}</label>
      <label className="block">{l('目标力量豁免加值','Target Strength save modifier')}<input data-testid="guardian-save-modifier" className={combatInput} type="number" value={modifier} disabled={busy} onChange={e=>setModifier(e.target.value)}/></label>
      <label className="block">{l('目标豁免优势／劣势','Target saving throw mode')}<select data-testid="guardian-save-mode" className={combatInput} value={mode} disabled={busy} onChange={e=>setMode(e.target.value as typeof mode)}><option value="normal">{l('普通','Normal')}</option><option value="advantage">{l('优势','Advantage')}</option><option value="disadvantage">{l('劣势','Disadvantage')}</option></select></label>
      <label className="block">{l('原始d20点数（空格分隔；留空自动）','Raw d20 results (space-separated; blank to roll)')}<input data-testid="guardian-save-raw" className={combatInput} value={raw} disabled={busy} onChange={e=>setRaw(e.target.value)}/></label>
      <button data-testid="guardian-activate" className={combatPrimary} disabled={busy||!valid||!!guardianIssue(character,combat)} onClick={e=>{if(e.detail<2&&armor)void resolution.run({ability:'perfected-guardian',armorId:armor.id,target,size,distance:Number(distance),visible:true,targetTurnEnded:true,saveModifier:Number(modifier),saveMode:mode,rolls});}}>{l('反应 · 结算力量豁免','Reaction · Resolve Strength save')}</button>
    </>}
    {state?.records.slice(0,3).map(r=><p data-testid="guardian-receipt" key={r.id}>{r.target} · {l('力量豁免','STR save')} {r.save.total} / DC {r.dc} · {r.save.passed?l('成功，不拉拽','Passed, no pull'):l('失败','Failed')}{r.movement&&` · ${r.movement.distance} ${l('尺至','ft to')} ${r.movement.destination}`}{r.attackTotal!==undefined&&` · ${l('命中','Attack')} ${r.attackTotal}`}{r.damageTotal!==undefined&&` · ${l('伤害','Damage')} ${r.damageTotal}`}{r.outcome==='miss'&&` · ${l('未命中','Missed')}`}{r.status==='closed'&&` · ${l('后续已关闭，不返还次数','Follow-up closed; use not refunded')}`}</p>)}
    {resolution.error&&<p role="alert">{l('未保存，请核对目标条件、豁免骰点和反应次数。','Not saved; check the trigger, saving throw dice and reaction uses.')}</p>}
  </section>;
}
function GuardianFollowup({character,zh,busy,onAction,record}: Props & {record:GuardianRecord}) {
  const l=(cn:string,en:string)=>zh?cn:en,resolution=useCombatResolution(character,busy,onAction);
  const [distance,setDistance]=useState(String(Math.min(25,record.distance))),[remaining,setRemaining]=useState(String(Math.max(0,record.distance-25))),[destination,setDestination]=useState(''),[confirmed,setConfirmed]=useState(false);
  const actions=buildRollActions(character).filter(a=>a.weapon&&!/ranged/i.test(a.weapon.subcategory??'')),[weaponId,setWeaponId]=useState(record.weaponId??THUNDER_GAUNTLETS),action=actions.find(a=>a.sourceId===weaponId);
  const valid=confirmed&&!!destination.trim()&&Number(distance)>=0&&Number(distance)<=25&&Number(remaining)>=0&&Number(remaining)<=record.distance&&Math.abs(record.distance-Number(remaining))<=Number(distance)+0.001&&Number(distance)<=record.distance+Number(remaining)+0.001;
  return <div data-testid="guardian-followup" className="space-y-3 rounded border border-border p-3">
    <strong>{record.target} · {l('同一次反应','Same reaction')}</strong>
    <p>{l('先完成此后续再开始其他活动；目标距离和空位由你与DM确认。','Finish this follow-up before other activity. Confirm the target distance and empty space with the DM.')}</p>
    {record.status==='pull'?<>
      <label className="block">{l('实际拉拽距离（尺）','Actual pull distance (ft)')}<input data-testid="guardian-pull-distance" className={combatInput} type="number" min={0} max={25} value={distance} disabled={busy} onChange={e=>setDistance(e.target.value)}/></label>
      <label className="block">{l('拉拽后距你（尺）','Final distance from you (ft)')}<input data-testid="guardian-final-distance" className={combatInput} type="number" min={0} max={30} value={remaining} disabled={busy} onChange={e=>setRemaining(e.target.value)}/></label>
      <label className="block">{l('目的地','Destination')}<input data-testid="guardian-destination" className={combatInput} maxLength={100} value={destination} disabled={busy} onChange={e=>setDestination(e.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="guardian-move-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>{l('已按合法直线拉拽到未占据位置，场景中已经应用','The legal straight pull to an unoccupied space has been applied in the scene')}</label>
      <button data-testid="guardian-pull" className={combatPrimary} disabled={busy||!valid} onClick={e=>{if(e.detail<2)void resolution.run({ability:'guardian-pull',pullId:record.id,distance:Number(distance),remaining:Number(remaining),destination,straightUnoccupied:true,appliedInScene:true});}}>{l('记录实际拉拽','Record the actual pull')}</button>
    </>:<>
      <label className="block">{l('本次近战武器','Melee weapon for this attack')}<select data-testid="guardian-weapon" className={combatInput} value={weaponId} disabled={busy||!!record.attackId} onChange={e=>setWeaponId(e.target.value)}>{actions.map(a=><option key={a.id} value={a.sourceId}>{zh?a.name:a.nameEn}</option>)}</select></label>
      {action&&<WeaponActionControls key={weaponId} action={action} character={character} zh={zh} busy={busy} onAction={onAction} guardian={record}/>}
    </>}
    <button data-testid="guardian-close" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'close-guardian',pullId:record.id,declinedOrInterrupted:true})}>{l('放弃或中止后续（不返还次数）','Decline or interrupt follow-up (use not refunded)')}</button>
    {resolution.error&&<p role="alert">{l('未保存，请核对本次反应是否仍待结算，以及实际位移。','Not saved; check that this reaction is still pending and verify the actual movement.')}</p>}
  </div>;
}
