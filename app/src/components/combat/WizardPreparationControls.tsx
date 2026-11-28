import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel } from '../../../shared/combat-character';
import { isSignatureSpell,isWizardPrepared,wizardBookSpell,wizardPreparationLimit,wizardPreparationReview } from '../../../shared/wizard-spells';
import { useCombatResolution } from './useCombatResolution';
import { combatPrimary } from './styles';
import { usePreparationShortcut, type PreparationShortcut } from './usePreparationShortcut';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>;shortcut?:PreparationShortcut};
export function WizardPreparationControls(props:Props){
 const {character}=props,state=readCombatState(character.combat_state_json).classState.wizardSpells;
 // A changed book, level, Intelligence limit or talent selection invalidates study confirmation.
 const key=JSON.stringify([character.id,classLevel(character,'wizard'),wizardPreparationLimit(character),state.rests,state.preparedRest,state.prepared,state.signature?.id,character.spells.map(spell=>[spell.spell_id,spell.level,spell.spellcasting_source,spell.casting_origin,spell.listed_classes,spell.is_prepared,spell.is_always_prepared])]);
 return <WizardPreparationForm key={key} {...props}/>;
}
function WizardPreparationForm({character,zh,busy,onAction,shortcut}:Props){
 const l=(cn:string,en:string)=>zh?cn:en,level=classLevel(character,'wizard'),state=readCombatState(character.combat_state_json).classState.wizardSpells;
 const candidates=character.spells.filter(spell=>{const book=wizardBookSpell(character,spell.spell_id);return book&&book.level<=Math.min(9,Math.ceil(level/2));});
 const [picks,setPicks]=useState<string[]>(state.prepared?.filter(id=>candidates.some(spell=>spell.spell_id===id))??candidates.filter(spell=>isWizardPrepared(character,spell.spell_id)).map(spell=>spell.spell_id));
 const [study,setStudy]=useState(false),resolution=useCombatResolution(character,busy,onAction);
 const review=wizardPreparationReview(character);
 const chosen=candidates.filter(spell=>picks.includes(spell.spell_id)&&!isSignatureSpell(character,spell.spell_id)&&!spell.is_always_prepared),minutes=chosen.reduce((sum,spell)=>sum+(spell.level??0),0),limit=wizardPreparationLimit(character),locked=state.preparedRest===state.rests;
 const details=usePreparationShortcut(shortcut,!busy&&!locked&&candidates.some(spell=>spell.spell_id===shortcut?.spellId&&!spell.is_always_prepared&&!isSignatureSpell(character,spell.spell_id)),setPicks,setStudy);
 if(!level)return null;
 return <details ref={details} data-testid="wizard-preparation" className="v3-preparation my-4 rounded border border-border p-3 text-sm"><summary className="min-h-11 cursor-pointer py-3 font-semibold">{l('法师准备法术','Prepare wizard spells')}</summary>
 <p>{l(`本次选择 ${chosen.length}/${limit}；招牌与其他始终准备法术不占名额。`,`Selected ${chosen.length}/${limit}; signature and other always-prepared spells do not count.`)}</p>
 {state.prepared!==null&&(review.overLimit||review.unavailable.length>0)&&<div role="status" data-testid="wizard-preparation-warning" className="my-2 rounded border border-warning-edge p-2">
 {review.overLimit&&<p>{l(`已保存清单计入 ${review.count}/${review.limit} 个名额，超过当前等级与智力允许的数量；普通准备法术暂不可施放。`,`The saved list counts ${review.count}/${review.limit} spells and exceeds your current level and Intelligence limit; ordinary prepared spells cannot be cast.`)}</p>}
 {review.unavailable.length>0&&<p>{l('旧清单中以下法术已不符合当前法师等级或法术书来源：','These saved spells no longer meet your wizard level or spellbook source requirements: ')}{review.unavailable.map(id=>{const spell=character.spells.find(entry=>entry.spell_id===id);return (zh?spell?.name_zh:spell?.name_en)||spell?.name_en||id;}).join(zh?'、':', ')}</p>}
 <p>{locked?l('完成长休后，按当前资格重新选择并研读保存。','Complete a long rest, then choose and study a valid list.'):l('下方显示当前可选法术；请调整数量并研读保存新清单。','The picker below shows eligible spells. Adjust your choices and study to save the new list.')}</p>
 </div>}
 <p>{locked?l('本次准备已保存；完成长休后可更换清单。','Preparation saved; complete a long rest to change this list.'):l('首次准备或长休后选择清单，再确认已完成所需研读。','Choose your initial list, or a new list after a long rest, then confirm the required study.')}</p>
 <fieldset disabled={busy||locked} className="grid min-w-0 gap-1 sm:grid-cols-2">{candidates.map(spell=>{const always=!!spell.is_always_prepared||isSignatureSpell(character,spell.spell_id);return <label className="flex min-h-11 items-center gap-2" key={spell.spell_id}><input data-testid={`wizard-prepare-${spell.spell_id}`} type="checkbox" checked={always||picks.includes(spell.spell_id)} disabled={always} onChange={e=>setPicks(e.target.checked?[...picks,spell.spell_id]:picks.filter(id=>id!==spell.spell_id))}/>{(zh?spell.name_zh:spell.name_en)||spell.name_en||spell.spell_id}{always?l('（始终准备）',' (always prepared)'):''}</label>;})}</fieldset>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="wizard-preparation-study" type="checkbox" checked={study} disabled={busy||locked} onChange={e=>setStudy(e.target.checked)}/>{l(`已研读至少 ${minutes} 分钟（不额外结算休息）`,`I studied for at least ${minutes} minutes (no additional rest)`)}</label>
 <button data-testid="wizard-prepare-save" className={combatPrimary} disabled={busy||locked||!study||chosen.length>limit} onClick={async e=>{if(e.detail>1)return;if(await resolution.run({ability:'prepare-wizard-spells',spells:picks,expectedRest:state.rests,studied:true}))setStudy(false);}}>{l('保存准备清单','Save prepared spells')}</button>
 {resolution.error&&<p role="alert">{l('准备未保存，请检查法术书、等级和长休状态。','Preparation was not saved. Check your spellbook, level and long-rest state.')}</p>}
 </details>;
}
