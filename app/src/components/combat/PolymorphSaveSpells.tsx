import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {currentPolymorphSave} from '../../../shared/surge-polymorph-save';
import {saveSpellNames} from '../../../shared/save-spell-adjustment';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
export function PolymorphSaveSpells({character,castId,zh,busy,onAction}:{character:CharacterRecord;castId:string;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction),current=currentPolymorphSave(readCombatState(character.combat_state_json));
 const [spell,setSpell]=useState<'bless'|'bane'|'resistance'>('bless'),[caster,setCaster]=useState(''),[source,setSource]=useState(''),[roll,setRoll]=useState(''),[active,setActive]=useState(false),[unused,setUnused]=useState(false);
 const used=current?.saveSpellAdjustments?.some(a=>a.spellId===spell),valid=!roll.trim()||(Number.isInteger(Number(roll))&&Number(roll)>=1&&Number(roll)<=4);
 return <details data-testid="polymorph-save-spells" className="space-y-2"><summary>{l('结算场景中的豁免法术','Apply a saving-throw spell from the scene')}</summary>
 <p>{l('仅记录已经作用于本次豁免的法术。其他角色的施法、专注与结束状态由场景记录确认；此处不代替施法，也不修改其他角色卡。','Record a spell already affecting this save. Its casting, concentration and ending are confirmed in the scene; this does not cast a spell or edit another character.')}</p>
 <label className="block">{l('法术','Spell')}<select data-testid="save-spell-kind" className={combatInput} value={spell} onChange={e=>{setSpell(e.target.value as typeof spell);setActive(false);setUnused(false);}}>{Object.entries(saveSpellNames).map(([id,n])=><option key={id} value={id}>{n[zh?0:1]}</option>)}</select></label>
 <label className="block">{l('施法者','Caster')}<input data-testid="save-spell-caster" className={combatInput} maxLength={100} value={caster} onChange={e=>{setCaster(e.target.value);setActive(false);setUnused(false);}}/></label>
 <label className="block">{l('这次法术的场景记录编号','Scene reference for this casting')}<input data-testid="save-spell-source" className={combatInput} maxLength={100} value={source} onChange={e=>{setSource(e.target.value);setActive(false);setUnused(false);}}/></label>
 <label className="block">{l('实体d4（留空自动掷骰）','Physical d4 (blank to roll automatically)')}<input data-testid="save-spell-die" className={combatInput} value={roll} onChange={e=>setRoll(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="save-spell-active" type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>{l('该法术在此次豁免时已生效，目标条件满足，施法者仍在维持专注','The spell was active for this save, targeting conditions were met, and the caster was concentrating')}</label>
 {spell==='resistance'&&<label className="flex gap-2"><input data-testid="save-spell-unused" type="checkbox" checked={unused} onChange={e=>setUnused(e.target.checked)}/>{l('这次抵抗术尚未使用；应用后在场景中结束该法术','This Resistance is unused; end that spell in the scene after applying it')}</label>}
 <button data-testid="save-spell-apply" className={combatButton} disabled={busy||!current||used||!caster.trim()||!source.trim()||!valid||!active||(spell==='resistance'&&!unused)} onClick={()=>current&&void resolution.run({ability:'wild-surge-polymorph-save-spell',castId,rollId:current.id,spellId:spell,caster,source,activeDuringSave:true,concentrationConfirmed:true,resistanceUnused:spell==='resistance'?true:undefined,roll:roll.trim()?Number(roll):undefined}).then(ok=>{if(ok){setActive(false);setUnused(false);}})}>{used?l('本次豁免已计入该法术','Already included in this save'):l('应用法术加减骰','Apply spell modifier')}</button>
 {resolution.error&&<p role="alert">{l('未保存，请核对最新结果和法术来源。','Not saved; check the latest roll and spell source.')}</p>}
 </details>;
}
