import {recordAerialLocation} from './surge-aerial-state.js';
import {levitatePassageCost} from './levitate-movement.js';
import {selfConfusionMovementIssue,selfConfusionTurnIssue} from './self-confusion.js';
import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {activeConditions,cannotAct} from './conditions.js';
import {bardCombatStats} from './bard-weapons.js';
import {projectDruidCharacter} from './druid-view.js';
import {sorceryBonusUsed,SORCERY_POINTS} from './sorcerer-combat.js';
import {fleshSelections,type fleshBenefits} from './revelation-flesh-state.js';
import {spendMovement} from './movement-budget.js';
export const REVELATION_FLESH='aberrant-mind--revelation-in-flesh--lvl14';
export const hasFlesh=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'aberrant-mind',14,REVELATION_FLESH);
export function fleshActive(c:CharacterRecord,combat:CombatState,benefit:typeof fleshBenefits[number]){return hasFlesh(c)&&(combat.classState.sorcerer.flesh??[]).some(s=>s.remaining>0&&s.benefits.includes(benefit));}
export function fleshSpeed(c:CharacterRecord,combat:CombatState,mode:'flight'|'swim'){if(!fleshActive(c,combat,mode))return null;const speed=bardCombatStats(projectDruidCharacter(c),combat).speed;return speed===null?null:speed*(mode==='swim'?2:1);}
const schema=z.discriminatedUnion('ability',fleshSelections);
export type FleshSelection=z.infer<typeof schema>;
export const isFleshSelection=(s:{ability:string}):s is FleshSelection=>fleshSelections.some(v=>v.shape.ability.value===s.ability);
export function resolveFlesh(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:FleshSelection,id:string){
 const s=schema.parse(input);let runtime=current;let summary:string,summaryEn:string;
 if(s.ability==='flesh-time')throw new CharacterRuntimeError('Use shared game time');
 if(!hasFlesh(c)||!combat.classState.ownTurn||cannotAct(c,combat)||current.currentHp<=0)throw new CharacterRuntimeError('Revelation in Flesh requires Aberrant Mind level 14, your turn and ability to act');
 const confusion=s.ability==='revelation-in-flesh'?selfConfusionTurnIssue(combat,'bonus'):selfConfusionMovementIssue(combat);if(confusion)throw new CharacterRuntimeError(confusion);
 if(s.ability==='revelation-in-flesh'){
  if(sorceryBonusUsed(combat)||new Set(s.benefits).size!==s.benefits.length)throw new CharacterRuntimeError('Choose distinct benefits and an available bonus action');
  const forms=(combat.classState.sorcerer.flesh??[]).filter(f=>f.remaining>0);if(forms.length>=40)throw new CharacterRuntimeError('Too many active transformations');
  runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:s.benefits.length});forms.push({id,at:new Date().toISOString(),remaining:600,benefits:s.benefits});combat.classState.sorcerer.flesh=forms;combat.classState.attacks.bonusUsed=true;
  summary=`附赠动作：血肉启示，${s.benefits.length}术法点，持续10分钟`;summaryEn=`Bonus action: Revelation in Flesh, ${s.benefits.length} SP, 10 minutes`;
 }else{
  if(!fleshActive(c,combat,'pliable'))throw new CharacterRuntimeError('The pliable-body benefit must be active');
  if(s.ability==='flesh-escape'){
   const effect=combat.selfEffects.find(e=>e.id===s.effectId);if(!effect?.conditions.includes(s.condition)||s.condition==='restrained'&&(!s.nonmagical||effect.fromSpell||effect.kind==='spell'))throw new CharacterRuntimeError('Choose a grapple or confirmed nonmagical restraint');
   // This feature explicitly spends movement to escape a condition that normally sets speed to zero.
   const freeCombat={...combat,selfEffects:combat.selfEffects.map(row=>row===effect?{...row,conditions:row.conditions.filter(value=>value!==s.condition)}:row)};
   spendMovement(combat,{id,source:'flesh-escape',cost:5,speed:bardCombatStats(projectDruidCharacter(c),freeCombat).speed});
   effect.conditions=effect.conditions.filter(v=>v!==s.condition);summary='消耗5尺移动，脱离所选擒抱或非魔法束缚';summaryEn='Spent 5 ft movement to escape the selected grapple or nonmagical restraint';
  }else{
   const conditions=activeConditions(c,combat);if(conditions.has('grappled')||conditions.has('restrained'))throw new CharacterRuntimeError('Escape movement restrictions before moving');
   const {cost,speed}=levitatePassageCost(c,combat,s.feet,false,s.fixedSupport,s.walkingSpeed);spendMovement(combat,{id,source:'flesh',cost,speed});recordAerialLocation(combat,s.route);summary=`携带装备穿过${s.spaceInches}英寸空间：${s.route}，消耗${cost}尺移动，无须挤入`;summaryEn=`With equipment, moved through ${s.spaceInches}-inch space: ${s.route}; ${cost} ft movement, without squeezing`;
  }
 }
 return {runtime,name:'血肉启示',nameEn:'Revelation in Flesh',summary,summaryEn};
}
