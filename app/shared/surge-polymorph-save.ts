import type {CombatState,RollRecord} from './combat.js';
import type {ClassCombatSelection} from './class-combat.js';
import {CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import type {WildShapeForm} from './wild-shape-forms.js';
import {assumePolymorphLife} from './polymorph-life.js';
import {polymorphRuntime} from './polymorph-runtime-life.js';
import {polymorphStateSchema} from './polymorph-state.js';
import {surgeSheepForm} from './polymorph-form.js';

export const pendingPolymorphSave=(combat:CombatState)=>combat.classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');
/** Follow only the saved roll's actual adjustment chain, never an unrelated save. */
export function currentPolymorphSave(combat:CombatState):RollRecord|undefined {
 const pending=pendingPolymorphSave(combat);if(!pending?.save)return;
 const linked=combat.history.find(r=>r.polymorphSaveId===pending.cast.id);if(linked)return linked;
 let current=combat.history.find(r=>r.id===pending.save!.id);
 const seen=new Set<string>();
 while(current&&!seen.has(current.id)){
  seen.add(current.id);const next=combat.history.find(r=>r.adjustmentOf===current!.id&&!seen.has(r.id));
  if(!next)return current;current=next;
 }
}
export function polymorphSaveActionIssue(combat:CombatState,s:ClassCombatSelection){
 if(!pendingPolymorphSave(combat))return '';
 const current=currentPolymorphSave(combat);
 if(s.ability==='wild-surge-polymorph-resolve'||s.ability==='wild-surge-polymorph-save-spell')return '';
 if(current){
  if(s.ability==='flash-of-genius-after'&&s.source.kind==='save'&&s.source.rollId===current.id)return '';
  if(s.ability==='favored-by-gods-save'&&s.rollId===current.id)return '';
  if((s.ability==='indomitable'||s.ability==='diamond-soul')&&s.sourceRollId===current.id)return '';
 }
 return 'Resolve the pending Polymorph saving throw before continuing';
}
export function resolvePolymorphSave(combat:CombatState,s:{castId:string;rollId:string},runtime:CharacterRuntimeState,formRule?: (id:string)=>WildShapeForm|null){
 const pending=pendingPolymorphSave(combat),roll=currentPolymorphSave(combat);
 if(!pending||pending.cast.id!==s.castId||!roll||roll.id!==s.rollId||roll.purpose!=='save'||roll.target)throw new CharacterRuntimeError('Choose the current pending Polymorph saving throw');
 const failed=!savePassed(roll,pending.dc);
 if(failed){
  const goat=formRule?.('goat');if(!goat)throw new CharacterRuntimeError('The sheep base rules are unavailable');
  const form=surgeSheepForm(goat);runtime=polymorphRuntime(assumePolymorphLife(runtime,form,pending.cast.id));
  combat.classState.polymorph=polymorphStateSchema.parse({id:pending.cast.id,sourceId:pending.cast.surgeCasting!.sourceId,form,currentHp:form.maxHp,hitDiceUsed:0,remainingSeconds:3600});
 }
 pending.outcome=failed?'transformed':'saved';
 pending.externalAdjustments=structuredClone(roll.externalSaveAdjustments);
 pending.spellAdjustments=structuredClone(roll.saveSpellAdjustments);
 pending.inspiration=roll.inspirationSave?{...structuredClone(roll.inspirationSave),outcome:failed&&roll.inspirationSave.unfailing?'retained':'consumed'}:undefined;
 pending.save={id:roll.id,mode:roll.mode,dice:roll.rows[0].dice,bonus:roll.rows[0].bonus,total:roll.total};
 for(const record of combat.history)if(record.geniusSaveWindow)record.geniusSaveWindow.open=false;
 return {runtime,name:'浪涌变形术豁免',nameEn:'Surge Polymorph save',summary:`豁免 ${roll.total} / DC ${pending.dc}：${failed?'变为绵羊，持续一小时':'成功，未变形'}`,summaryEn:`Save ${roll.total} / DC ${pending.dc}: ${failed?'sheep form for one hour':'succeeded; no transformation'}`};
}
import {savePassed} from './d20-outcome.js';
