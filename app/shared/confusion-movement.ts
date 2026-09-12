import {isSurprised} from './initiative.js';
import {recordAerialLocation} from './surge-aerial-state.js';
import {levitateMovementActive} from './levitate-movement.js';
import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellSaveSession} from './spell-save-state.js';
import {spellTargetEffectIssue} from './spell-save-state.js';
import {confusionMoveSelection,confusionRouteMovementSchema,confusionDirections} from './confusion-turn-state.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions} from './conditions.js';
import {activeUmbral} from './shadow-transform.js';
import {fleshActive} from './revelation-flesh.js';
import {currentMovement,spendMovement} from './movement-budget.js';
import {movementLocomotion} from './movement-speeds.js';
export function resolveConfusionMovement(character:CharacterRecord,combat:CombatState,session:SpellSaveSession,input:z.input<typeof confusionMoveSelection>,id:string){
 const s=confusionMoveSelection.parse(input),target=session.targets[s.index],behavior=target?.confusionTurns?.find(t=>t.id===s.behaviorId);
 if(session.cast.spellId!=='confusion'||!behavior||behavior.behavior!=='wander'||behavior.direction!==s.direction||behavior.applied||behavior.movement||spellTargetEffectIssue(session,s.index,combat))throw new CharacterRuntimeError('Choose the unresolved random-direction movement from this Confusion');
 const self=behavior.ownTurn!==undefined,segments=[...(s.priorSegments??[]),s];
 if(!self&&s.priorSegments?.length)throw new CharacterRuntimeError('Mixed movement requires the target’s own character card');
 const trial=structuredClone(combat);
 if(self&&isSurprised(combat)&&!s.obstacle.trim())throw new CharacterRuntimeError('Record surprise as the reason movement cannot occur');
 let totalCost=0,totalFeet=0;
 if(self&&(!combat.classState.ownTurn||behavior.ownTurn!==combat.classState.turn))throw new CharacterRuntimeError('Resolve your Confusion movement during its recorded own turn');
 if(s.cost>s.budget||s.cost<s.feet||(s.cost<s.budget&&!s.obstacle.trim())||(s.feet===0&&s.cost!==0))throw new CharacterRuntimeError('Account for the whole movement budget, including any obstacle preventing further movement');
 for(const segment of segments){
  if(segment.cost>segment.budget||segment.cost<segment.feet||(segment.feet===0&&segment.cost!==0))throw new CharacterRuntimeError('Invalid movement segment cost');
  totalCost+=segment.cost;totalFeet+=segment.feet;
  if(self){
   if(segment.feet>0&&levitateMovementActive(trial)&&(!segment.fixedSupport||segment.locomotion!=='climb'))throw new CharacterRuntimeError('Resolve Levitate movement as climbing against fixed support');
   const conditions=activeConditions(character,trial),immobile=isSurprised(trial)||(['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(c=>conditions.has(c));
   if(immobile&&(segment.feet>0||segment.cost>0))throw new CharacterRuntimeError('This condition prevents movement; record the obstacle instead');
   const movement=currentMovement(trial),locomotion=movementLocomotion(character,trial,segment.locomotion,segment.walkingSpeed);
   if(locomotion.speed===null)throw new CharacterRuntimeError('This movement speed has no active recorded source');
   const remaining=isSurprised(trial)?0:Math.max(0,locomotion.speed*(1+movement.dashes.length)-movement.spent);
   if(segment.budget!==remaining)throw new CharacterRuntimeError('Use the current remaining movement for this speed');
   if(segment.locomotion==='fly'&&conditions.has('prone')&&segment.feet>0)throw new CharacterRuntimeError('While prone, crawl or resolve standing before flying');
   if(trial.classState.polymorph&&(segment.mode==='umbral'||segment.mode==='pliable'))throw new CharacterRuntimeError('The current Polymorph body cannot use the original body’s passage features');
   let multiplier=(conditions.has('prone')?2:1)+locomotion.extraCost;
   if(segment.mode==='umbral'){
    if(!activeUmbral(character,trial)||segment.endsInsideObject===undefined)throw new CharacterRuntimeError('Use an active Umbral Form and record whether the route ends inside an object');
    multiplier+=1;
   }else if(segment.endsInsideObject!==undefined)throw new CharacterRuntimeError('Only Umbral movement records an object ending');
   if(segment.mode==='pliable'&&!fleshActive(character,trial,'pliable'))throw new CharacterRuntimeError('The pliable-body benefit must be active');
   if(segment.cost<segment.feet*multiplier)throw new CharacterRuntimeError('Include crawling and feature terrain costs');
   spendMovement(trial,{id,source:'confusion',cost:segment.cost,speed:locomotion.speed});trial.classState.movement!.entries.pop();if(segment.feet>0)recordAerialLocation(trial,segment.route);
   if(segment.feet>0&&segment.mode==='umbral')trial.classState.sorcerer.umbral!.insideObject=segment.endsInsideObject!;
  }
 }
 const receipt=confusionRouteMovementSchema.parse({...s,id});
 if(self){
  trial.classState.movement!.entries.push({id,source:'confusion',cost:totalCost});
  combat.classState.movement=trial.classState.movement;
  combat.classState.sorcerer=trial.classState.sorcerer;
 }
 behavior.movement=receipt;
 return {summary:`${target.name}：向${confusionDirections[s.direction-1][0]}移动${totalFeet}尺，消耗${totalCost}尺移动；${s.route}`,summaryEn:`${target.name}: moved ${totalFeet} ft ${confusionDirections[s.direction-1][1]}, used ${totalCost} ft movement; ${s.route}`};
}
