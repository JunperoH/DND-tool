import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { wizardBookSpell } from '../../../shared/wizard-spells';
import type { WizardCasting } from '../../../shared/wizard-spell-state';
import { combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';
export function WizardSpellControls({mode,character,zh,busy,onAction}:{mode:WizardCasting;character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}) {
 const l=(cn:string,en:string)=>zh?cn:en, state=readCombatState(character.combat_state_json).classState.wizardSpells, saved=state[mode];
 const [selected,setSelected]=useState<[string,string]>(saved?.spells??['','']);
 const [book,setBook]=useState(false),[study,setStudy]=useState(false),resolution=useCombatResolution(character,busy,onAction);
 const levels=mode==='mastery'?[1,2]:[3,3], locked=mode==='signature'&&!!saved;
 const name=(id:string)=>{const spell=character.spells.find(s=>s.spell_id===id);return (zh?spell?.name_zh:spell?.name_en)||spell?.name_en||id;};
 const valid=book&&new Set(selected).size===2&&selected.every((id,i)=>wizardBookSpell(character,id)?.level===levels[i])&&(!saved||mode!=='mastery'||study)&&(!saved||saved.spells.some((id,i)=>id!==selected[i]));
 return <div className="min-w-0 space-y-2 text-sm" data-testid={`wizard-${mode}-controls`}>
 <p>{mode==='mastery'?l('选定一环和二环法术。已准备时可按最低环级不限次免位施放；升环照常付费。','Choose level 1 and level 2 spells. Cast them at their lowest level without slots while prepared; upcasting still costs a slot.'):l('选定两个三环法术，始终准备且不占准备数量。各自每次短休或长休恢复一次三环免位施放；升环照常付费。选定后不能用此能力换选。','Choose two level 3 spells. They are always prepared without counting against your limit. Each gets one level 3 slot-free cast per short or long rest; upcasting costs a slot. This feature does not grant reselection.')}</p>
 {saved&&<ul data-testid="wizard-selected-spells">{saved.spells.map(id=><li key={id}>{name(id)}{mode==='signature'?` · ${state.signatureUsed.includes(id)?0:1}/1`:''}</li>)}</ul>}
 {!locked&&<><div className="grid min-w-0 gap-2 sm:grid-cols-2">{levels.map((level,index)=><label key={index}>{l(`选择 ${level} 环法术 ${index+1}`,`Choose level ${level} spell ${index+1}`)}<select className={combatInput} data-testid={`wizard-spell-${index}`} disabled={busy} value={selected[index]} onChange={e=>setSelected(index===0?[e.target.value,selected[1]]:[selected[0],e.target.value])}><option value="">{l('选择法术','Choose spell')}</option>{character.spells.filter(spell=>wizardBookSpell(character,spell.spell_id)?.level===level).map(spell=><option key={spell.spell_id} value={spell.spell_id}>{name(spell.spell_id)}</option>)}</select></label>)}</div>
 <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={book} onChange={e=>setBook(e.target.checked)}/>{l('这些法术已在我的法术书中','These spells are in my spellbook')}</label>
 {saved&&mode==='mastery'&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={study} onChange={e=>setStudy(e.target.checked)}/>{l('已完成 8 小时研读以换选（不算长休）','I completed 8 hours of study to change spells (not a long rest)')}</label>}
 <button className={combatPrimary} data-testid="wizard-save-spells" disabled={busy||!valid} onClick={async e=>{if(e.detail>1)return;if(await resolution.run({ability:'configure-wizard-spells',mode,spells:selected,inSpellbook:true,...(study?{studiedEightHours:true as const}:{})})){setBook(false);setStudy(false);}}}>{l('保存选定法术','Save selected spells')}</button></>}
 {resolution.error&&<p role="alert">{l('选择未保存，请检查等级、法术来源和研读条件。','Selection was not saved. Check your level, spell source and study requirements.')}</p>}
 {saved&&<p>{l('在对应法术行的施法方式中选择本能力，即可接着结算伤害和目标。','Select this feature as the casting method in its spell row, then resolve damage and targets there.')}</p>}
 </div>;
}
