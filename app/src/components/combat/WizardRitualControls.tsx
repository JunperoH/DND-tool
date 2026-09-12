import { activeRitual } from '../../../shared/ritual-progress';
import { RitualMaterialPicker } from './RitualMaterialPicker';
import { emptyMaterialDraft,materialDraftChoice } from '../../lib/ritual-material-draft';
import { RITUAL_MATERIALS } from '../../../shared/ritual-materials';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { activeWizardRitual, wizardRitualSpell, ritualCastingSeconds, wizardRitualIssue } from '../../../shared/wizard-rituals';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>;spellId?:string};
export function WizardRitualControls(props:Props){
 const combat=readCombatState(props.character.combat_state_json),records=combat.classState.wizardRituals.filter(record=>!props.spellId||record.spellId===props.spellId);
 const spells=props.character.spells.filter(spell=>(!props.spellId||spell.spell_id===props.spellId)&&wizardRitualSpell(props.character,spell.spell_id));
 if(!spells.length&&!records.length)return null;
 return <RitualForm key={`${props.character.id}:${props.character.current_hp}:${props.character.life_status}:${records[0]?.id}:${records[0]?.status}:${props.spellId}`} {...props}/>;
}
function RitualForm({character,zh,busy,onAction,spellId}:Props){
 const l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json);
 const spells=character.spells.filter(spell=>(!spellId||spell.spell_id===spellId)&&wizardRitualSpell(character,spell.spell_id));
 const records=combat.classState.wizardRituals.filter(record=>!spellId||record.spellId===spellId),active=activeWizardRitual(combat),otherActive=activeRitual(combat);
 const [choice,setChoice]=useState(spellId??spells[0]?.spell_id??''),[ready,setReady]=useState(false),[maintained,setMaintained]=useState(false);
 const [target,setTarget]=useState(''),[effect,setEffect]=useState(''),[applied,setApplied]=useState(false);
 const [materialDraft,setMaterialDraft]=useState(emptyMaterialDraft),[materialUsed,setMaterialUsed]=useState(false);
 const [recordId,setRecordId]=useState(records[0]?.id??'');
 const resolution=useCombatResolution(character,busy,onAction),selected=wizardRitualSpell(character,choice),record=records.find(entry=>entry.id===recordId)??records[0];
 const materialSpellId=active?.spellId??choice,materialChoice=materialDraftChoice(character,materialSpellId,materialDraft);
 const needsMaterials=!!RITUAL_MATERIALS[materialSpellId]&&(!active||!active.materials);
 const time=(seconds:number)=>l(`${Math.floor(seconds/60)} 分 ${seconds%60} 秒`,`${Math.floor(seconds/60)} min ${seconds%60} sec`);
 return <section data-testid="wizard-ritual-controls" className="my-3 min-w-0 space-y-2 rounded border border-border p-3 text-sm">
  <p className="font-semibold">{l('法师仪式施法','Wizard ritual casting')}</p>
  <p>{l('仪式无需准备、不消耗法术位，不能升环。施法期间持续专注并逐回合投入动作。','Rituals need no preparation or spell slot and cannot be upcast. Maintain concentration and use your action each turn while casting.')}</p>
  {!spellId&&<label className="block">{l('法术书中的仪式','Ritual in your spellbook')}<select data-testid="wizard-ritual-spell" className={combatInput} value={choice} disabled={busy||!!otherActive} onChange={event=>{setChoice(event.target.value);setReady(false);setMaterialDraft(emptyMaterialDraft());}}>{spells.map(spell=><option key={spell.spell_id} value={spell.spell_id}>{(zh?spell.name_zh:spell.name_en)||spell.name_en||spell.spell_id}</option>)}</select></label>}
  {needsMaterials&&(!spellId||!active||active.spellId===spellId)&&<RitualMaterialPicker character={character} spellId={materialSpellId} draft={materialDraft} onChange={setMaterialDraft} zh={zh} busy={busy}/>}
  {!otherActive&&selected&&<>
   <p>{l('总施法时间','Total casting time')} · {time(ritualCastingSeconds(selected.casting_time??'')!)}</p>
   <label className="flex min-h-11 items-center gap-2"><input data-testid="wizard-ritual-ready" type="checkbox" checked={ready} onChange={event=>setReady(event.target.checked)} disabled={busy}/>{l('法术书可用，且具备言语、姿势与所需材料条件','My spellbook is available and I can provide verbal, somatic and required material components')}</label>
   <button data-testid="wizard-ritual-start" className={combatPrimary} disabled={busy||!ready||(needsMaterials&&!materialChoice)||!!wizardRitualIssue(character,combat,choice)} onClick={event=>{if(event.detail<2)void resolution.run({ability:'start-wizard-ritual',spellId:choice,bookAndComponents:true,materials:materialChoice});}}>{l('开始仪式','Begin ritual')}</button>
  </>}
  {active&&(!spellId||active.spellId===spellId)&&<>
   <p data-testid="wizard-ritual-progress">{(zh?active.name:active.nameEn)} · {l('施法中；剩余','Casting; remaining')} {time(Math.max(0,active.seconds-active.elapsed))}</p>
   <label className="flex min-h-11 items-center gap-2"><input data-testid="wizard-ritual-maintained" type="checkbox" checked={maintained} disabled={busy} onChange={event=>setMaintained(event.target.checked)}/>{l('已完成所需时间，全程维持专注并逐回合投入动作','The required time passed; I maintained concentration and spent each turn’s action casting')}</label>
   <div className="flex flex-wrap gap-2"><button data-testid="wizard-ritual-finish" className={combatPrimary} disabled={busy||!maintained||(needsMaterials&&!materialChoice)||!!wizardRitualIssue(character,combat,active.spellId)} onClick={event=>{if(event.detail<2)void resolution.run({ability:'finish-wizard-ritual',ritualId:active.id,maintainedCasting:true,materials:active.materials?undefined:materialChoice});}}>{l('完成并补记剩余时间','Complete and record remaining time')}</button>
   <button data-testid="wizard-ritual-cancel" className={combatButton} disabled={busy} onClick={event=>{if(event.detail<2)void resolution.run({ability:'cancel-wizard-ritual',ritualId:active.id});}}>{l('中断仪式','Cancel ritual')}</button></div>
  </>}
  {otherActive&&!active&&<p>{l('另一个职业的仪式正在施放，请先完成或中断。','A ritual from another class is in progress; complete or cancel it first.')}</p>}
  {active&&spellId&&active.spellId!==spellId&&<p>{l('另一个仪式正在施放，请先完成或中断。','Another ritual is in progress; complete or cancel it first.')}</p>}
  {records.length>1&&<select aria-label={l('选择仪式记录','Choose ritual record')} className={combatInput} value={record?.id} onChange={e=>{setRecordId(e.target.value);setMaterialUsed(false);setTarget('');setEffect('');setApplied(false);}}>{records.map((entry,index)=><option key={entry.id} value={entry.id}>{records.length-index} · {zh?entry.name:entry.nameEn} · {entry.status==='completed'?l('完成','Completed'):entry.status==='casting'?l('施法中','Casting'):l('中断','Interrupted')}</option>)}</select>}
  {record?.materials&&<div data-testid="ritual-material-receipt" className="space-y-2 rounded border border-border p-2">
   <p>{record.materials.consumedBy?l('材料已从物品栏扣除；请勿再次手动扣除。','Materials deducted from inventory; do not deduct them manually again.'):l('已绑定材料，数量尚未扣除。','Materials bound; quantities have not been deducted.')}</p>
   {record.materials.items.map(item=><p key={item.itemKey}>{zh?item.name:item.nameEn} × {item.quantity}</p>)}
   {!record.materials.consumedBy&&record.status!=='completed'&&<><label className="flex min-h-11 items-center gap-2"><input data-testid="ritual-material-used" type="checkbox" checked={materialUsed} disabled={busy} onChange={event=>setMaterialUsed(event.target.checked)}/>{l('这些材料已在施法过程中实际消耗，即使仪式中断也不返还','These materials were actually consumed during casting, even if the ritual was interrupted')}</label><button data-testid="ritual-material-consume" className={combatButton} disabled={busy||!materialUsed} onClick={event=>{if(event.detail<2)void resolution.run({ability:'consume-wizard-ritual-materials',ritualId:record.id,actuallyConsumed:true});}}>{l('记录已消耗材料','Record consumed materials')}</button></>}
  </div>}
  {record?.status==='interrupted'&&<p data-testid="wizard-ritual-interrupted">{l('上次仪式已中断；重试需要重新计时，未消耗法术位。','The last ritual was interrupted. A retry starts over; no spell slot was spent.')}</p>}
  {record?.status==='completed'&&<div data-testid="wizard-ritual-result" className="space-y-2">
   <p>{zh?record.name:record.nameEn} · {l('仪式已完成，未消耗法术位','Ritual complete, no spell slot spent')} · {time(record.seconds)}</p>
   {record.effect?<p>{record.target}：{record.effect}</p>:<>
    <label className="block">{l('目标或影响范围','Target or affected area')}<input data-testid="wizard-ritual-target" className={combatInput} value={target} maxLength={100} onChange={e=>setTarget(e.target.value)} disabled={busy}/></label>
    <label className="block">{l('实际效果记录','Effect outcome')}<textarea data-testid="wizard-ritual-effect" className={combatInput} value={effect} maxLength={1000} onChange={e=>setEffect(e.target.value)} disabled={busy}/></label>
    <label className="flex min-h-11 items-center gap-2"><input data-testid="wizard-ritual-applied" type="checkbox" checked={applied} disabled={busy} onChange={e=>setApplied(e.target.checked)}/>{record.materials?l('效果已按规则落实（材料已自动扣除）','Effects were resolved by the rules (materials were deducted automatically)'):l('效果已按规则落实，材料已按法术要求处理','Effects and materials were handled according to the spell’s rules')}</label>
    <button data-testid="wizard-ritual-record" className={combatPrimary} disabled={busy||!target.trim()||!effect.trim()||!applied} onClick={e=>{if(e.detail<2)void resolution.run({ability:'record-wizard-ritual-effect',ritualId:record.id,target:target.trim(),effect:effect.trim(),appliedOnTarget:true});}}>{l('记录目标效果','Record target outcome')}</button>
   </>}
  </div>}
  {resolution.error&&<p role="alert">{l('仪式操作未保存，请检查来源、专注、材料与当前状态。','Ritual action was not saved. Check the source, concentration, materials and current state.')}</p>}
 </section>;
}
