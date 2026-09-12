import type {CharacterRecord} from './character-document.js';
import {readCombatState,type CombatState,type RollRecord} from './combat.js';
import type {BendLuckSelection} from './bend-luck-state.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {currentPolymorphSave,pendingPolymorphSave} from './surge-polymorph-save.js';

export function prepareLinkedBendLuck(source:CharacterRecord,target:CharacterRecord,s:Extract<BendLuckSelection,{ability:'bend-luck'}>){
 const link=s.targetSave,combat=readCombatState(target.combat_state_json),pending=pendingPolymorphSave(combat),roll=currentPolymorphSave(combat);
 if(!link||source.id===target.id||link.characterId!==target.id||s.target!==target.name||s.kind!=='saving-throw')throw new CharacterRuntimeError('Choose another character and its actual saving throw');
 if(target.revision!==link.revision||!pending||pending.cast.id!==link.castId||!roll||roll.id!==link.rollId||roll.total!==s.original)throw new CharacterRuntimeError('The target saving throw changed or was resolved; reload it before using Bend Luck');
 if((roll.externalSaveAdjustments?.length??0)>=40||roll.rows.length>=40)throw new CharacterRuntimeError('Resolve the pending saving throw before adding more adjustments');
 return {combat,roll};
}
export function applyLinkedBendLuck(source:CharacterRecord,sourceCombat:CombatState,target:{combat:CombatState;roll:RollRecord},requestId:string){
 const record=sourceCombat.classState.sorcerer.bendLuck?.find(r=>r.id===requestId);
 if(!record?.targetSave||record.applied)throw new CharacterRuntimeError('The linked Bend Luck receipt is unavailable');
 const {combat,roll}=target,adjustment=record.total-record.original;
 if(combat.history.some(r=>r.id===requestId))throw new CharacterRuntimeError('This adjustment identifier already exists on the target');
 const next:RollRecord={...structuredClone(roll),id:requestId,adjustmentOf:roll.id,at:record.at,total:roll.total+adjustment,
  polymorphSaveId:record.targetSave.castId,name:'扭曲幸运',nameEn:'Bend Luck',manual:roll.manual||record.manual,
  formula:`${roll.formula} ${adjustment<0?'-':'+'} ${record.die}`,
  geniusSaveWindow:{save:'wis',dc:pendingPolymorphSave(combat)!.dc,open:true},
  externalSaveAdjustments:[...(roll.externalSaveAdjustments??[]),{kind:'bend-luck',sourceCharacterId:source.id!,sourceName:source.name,recordId:record.id,sourceRollId:roll.id,die:record.die,direction:record.direction,adjustment}],
  rows:[...roll.rows,{name:`${source.name} · 扭曲幸运`,nameEn:`${source.name} · Bend Luck`,dice:[record.die],operation:record.direction==='penalty'?'subtract':'add',bonus:0,total:adjustment,damageType:''}]};
 if(next.genius){next.genius.baseTotal=next.total-next.genius.bonus;next.genius.outcome=next.total>=next.geniusSaveWindow!.dc!?'passed':'failed';}
 if(next.favoredByGods)next.favoredByGods.outcome=next.total>=next.geniusSaveWindow!.dc!?'passed':'failed';
 for(const previous of combat.history)if(previous.geniusSaveWindow)previous.geniusSaveWindow.open=false;
 combat.history=[next,...combat.history].slice(0,20);record.applied=true;
}
