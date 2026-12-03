import {activeSurgeFog,checkSurgeVisualTarget} from './surge-visibility.js';
import {surgeSightAvailable} from './surge-sight.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {spendReaction} from './incoming-damage.js';
import {activeConditions} from './conditions.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import {bendLuckSchema,type BendLuckSelection} from './bend-luck-state.js';
export function resolveBendLuck(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:BendLuckSelection,id:string,die:(n:number)=>number,tabletop=false){
 const s=bendLuckSchema.parse(input),records=combat.classState.sorcerer.bendLuck??=[];let runtime=current,summary:string,summaryEn:string;
 if(s.ability==='bend-luck-applied'){
  const r=records.find(r=>r.id===s.id);if(r?.targetSave)throw new CharacterRuntimeError('Linked Bend Luck is applied atomically to the target saving throw');if(!r||r.applied)throw new CharacterRuntimeError('This Bend Luck adjustment is unavailable');r.applied=true;summary=`已将扭曲幸运调整落实到${r.target}的骰点`;summaryEn=`Applied Bend Luck to ${r.target}'s roll`;
 }else{
  if(!ownsSorcererOriginFeature(c,'wild-magic',6,'wild-magic--bend-luck--lvl6'))throw new CharacterRuntimeError('Bend Luck requires Wild Magic level 6');
  if(activeConditions(c,combat).has('blinded'))throw new CharacterRuntimeError('Bend Luck requires seeing the other creature');
  if(s.surgeSight&&!surgeSightAvailable(c,combat,s.surgeSight.sourceId))throw new CharacterRuntimeError('The referenced surge sight must still be active and you must be able to see');
  if(s.visual||activeSurgeFog(combat).length){
   const result=checkSurgeVisualTarget(c,combat,s.visual,s.target);
   if(!result.visible)throw new CharacterRuntimeError(`Bend Luck requires verified visibility: ${result.issue}`);
   if(s.visual?.surgeSightSourceId!==s.surgeSight?.sourceId)throw new CharacterRuntimeError('Bend Luck sight sources must match');
  }
  if(s.direction==='penalty'&&activeConditions(c,combat).has('charmed')&&!s.targetNotCharmer)throw new CharacterRuntimeError('Confirm the target is not charming you');
  const pending=records.filter(r=>!r.applied&&(!tabletop||r.targetSave));if(pending.length>=40)throw new CharacterRuntimeError('Apply pending Bend Luck records first');
  spendReaction(c,current,combat);runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:2});
  const rolled=s.roll??die(4),adjustment=s.direction==='bonus'?rolled:-rolled,total=s.original+adjustment;
  combat.classState.sorcerer.bendLuck=[{id,at:new Date().toISOString(),target:s.target,targetSave:s.targetSave,visual:s.visual,surgeSightSourceId:s.surgeSight?.sourceId,kind:s.kind,original:s.original,direction:s.direction,die:rolled,total,manual:s.roll!==undefined,applied:false},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
  const sign=adjustment>0?'+':'−';summary=`反应，2术法点：${s.target}的${{attack:'攻击检定','ability-check':'属性检定','saving-throw':'豁免'}[s.kind]} ${s.original} ${sign} ${rolled} = ${total}；在效果发生前落实`;summaryEn=`Reaction, 2 SP: ${s.target}'s ${s.kind} ${s.original} ${sign} ${rolled} = ${total}; apply before effects occur`;
 }
 return {runtime,name:'扭曲幸运',nameEn:'Bend Luck',summary,summaryEn};
}
