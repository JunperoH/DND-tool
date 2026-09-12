import {projectDruidCharacter} from './druid-view.js';
import type {ClassCombatSelection} from './class-combat.js';
import type {CharacterRecord} from './character-document.js';
import {readCombatState,type CombatState,type RollRecord} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {combatAbilityModifier,hasCombatFeature} from './combat-character.js';
import {currentPolymorphSave,pendingPolymorphSave} from './surge-polymorph-save.js';
import type {z} from 'zod';
import {inspirationSaveEvidence} from './inspiration-save-state.js';
type Use=Extract<ClassCombatSelection,{ability:'use-inspiration'}>;
export function prepareLinkedInspiration(source:CharacterRecord,target:CharacterRecord,s:Use){
 const sourceCombat=readCombatState(source.combat_state_json),combat=readCombatState(target.combat_state_json),pending=pendingPolymorphSave(combat),roll=currentPolymorphSave(combat),grant=sourceCombat.classState.bard.grants.find(g=>g.id===s.grantId),link=s.targetSave;
 if(!link||source.id===target.id||link.characterId!==target.id||s.purpose!=='save'||!grant||grant.pending||grant.target.trim().toLocaleLowerCase()!==target.name.trim().toLocaleLowerCase())throw new CharacterRuntimeError('Choose this inspiration grant and its recipient saving throw');
 if(target.revision!==link.revision||!pending||pending.cast.id!==link.castId||!roll||roll.id!==link.rollId||roll.total!==s.base)throw new CharacterRuntimeError('The recipient saving throw changed or was resolved');
 if(roll.inspirationSave)throw new CharacterRuntimeError('This saving throw already used Bardic Inspiration');
 if(grant.mote&&!s.moteHp)throw new CharacterRuntimeError('The recipient must choose whether to keep or replace temporary HP');
 if(!grant.mote&&s.moteHp)throw new CharacterRuntimeError('Only a Mote of Potential saving throw grants temporary HP');
 if(roll.rows.length>=40)throw new CharacterRuntimeError('This saving throw has reached its adjustment limit');
 return {combat,roll,grant};
}
export function applyLinkedInspiration(source:CharacterRecord,sourceCombat:CombatState,target:ReturnType<typeof prepareLinkedInspiration>,s:Use,id:string){
 const receipt=sourceCombat.history.find(r=>r.id===id),{combat,roll,grant}=target;
 if(!receipt||!s.targetSave||combat.history.some(r=>r.id===id))throw new CharacterRuntimeError('The inspiration roll receipt is unavailable');
 const die=receipt.rows[0].dice[0],hp=grant.mote?Math.max(1,die+combatAbilityModifier(projectDruidCharacter(source),'cha')):0;
 const evidence=inspirationSaveEvidence.parse({sourceCharacterId:source.id,sourceName:source.name,grantId:grant.id,useId:id,sourceRollId:roll.id,sides:grant.sides,die,unfailing:grant.unfailing,moteHp:hp,moteChoice:s.moteHp,outcome:'pending'});
 const next:RollRecord={...structuredClone(roll),id,adjustmentOf:roll.id,polymorphSaveId:s.targetSave.castId,name:'诗人激励',nameEn:'Bardic Inspiration',at:receipt.at,total:roll.total+die,manual:roll.manual||receipt.manual,
  geniusSaveWindow:{save:'wis',dc:pendingPolymorphSave(combat)!.dc,open:true},inspirationSave:evidence,formula:`${roll.formula} + ${die}`,
  rows:[...roll.rows,{name:`${source.name} · 激励`,nameEn:`${source.name} · Inspiration`,dice:[die],bonus:0,total:die,damageType:''}]};
 if(next.genius){next.genius.baseTotal=next.total-next.genius.bonus;next.genius.outcome=next.total>=next.geniusSaveWindow!.dc!?'passed':'failed';}
 if(next.favoredByGods)next.favoredByGods.outcome=next.total>=next.geniusSaveWindow!.dc!?'passed':'failed';
 for(const previous of combat.history)if(previous.geniusSaveWindow)previous.geniusSaveWindow.open=false;
 combat.history=[next,...combat.history].slice(0,20);
 const retained=sourceCombat.classState.bard.grants.find(g=>g.id===grant.id);if(retained?.pending)retained.pending.targetSave=s.targetSave;
 return evidence;
}
/** Final success is determined by the recipient after all legal adjustments. */
export function settleLinkedInspiration(source:CharacterRecord,combat:CombatState,evidence:z.infer<typeof inspirationSaveEvidence>,targetId:number,castId:string,succeeded:boolean,id:string){
 const state=combat.classState.bard,grant=state.grants.find(g=>g.id===evidence.grantId),pending=grant?.pending;
 if(!grant||!pending||pending.id!==evidence.useId||pending.targetSave?.characterId!==targetId||pending.targetSave.castId!==castId)return false;
 if(succeeded||!grant.unfailing)state.grants=state.grants.filter(g=>g.id!==grant.id);else grant.pending=null;
 if(succeeded&&hasCombatFeature(projectDruidCharacter(source),'bard',14,'eloquence--infectious-inspiration--lvl14'))state.infectious={id,target:grant.target};
 return true;
}
