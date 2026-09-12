import {recordAerialLocation} from './surge-aerial-state.js';
import {levitateMovementActive} from './levitate-movement.js';
import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellSaveSession} from './spell-save-state.js';
import {spellTargetEffectIssue} from './spell-save-state.js';
import {confusionMoveSelection,confusionMovementSchema,confusionDirections} from './confusion-turn-state.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions} from './conditions.js';
import {activeUmbral} from './shadow-transform.js';
import {fleshActive} from './revelation-flesh.js';
import {currentMovement,spendMovement} from './movement-budget.js';
import {movementLocomotion} from './movement-speeds.js';
export function resolveConfusionMovement(character:CharacterRecord,combat:CombatState,session:SpellSaveSession,input:z.input<typeof confusionMoveSelection>,id:string){
 const s=confusionMoveSelection.parse(input),target=session.targets[s.index],behavior=target?.confusionTurns?.find(t=>t.id===s.behaviorId);
 if(session.cast.spellId!=='confusion'||!behavior||behavior.behavior!=='wander'||behavior.direction!==s.direction||behavior.applied||behavior.movement||spellTargetEffectIssue(session,s.index,combat))throw new CharacterRuntimeError('Choose the unresolved random-direction movement from this Confusion');
 const self=behavior.ownTurn!==undefined;
 if(self&&(!combat.classState.ownTurn||behavior.ownTurn!==combat.classState.turn))throw new CharacterRuntimeError('Resolve your Confusion movement during its recorded own turn');
 if(s.cost>s.budget||s.cost<s.feet||(s.cost<s.budget&&!s.obstacle.trim())||(s.feet===0&&s.cost!==0))throw new CharacterRuntimeError('Account for the whole movement budget, including any obstacle preventing further movement');
 if(self){
  if(levitateMovementActive(combat)&&(!s.fixedSupport||s.locomotion!=='climb'))throw new CharacterRuntimeError('Resolve Levitate movement as climbing against fixed support');
  const conditions=activeConditions(character,combat),immobile=(['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(c=>conditions.has(c));
  if(immobile&&(s.feet>0||s.cost>0))throw new CharacterRuntimeError('This condition prevents movement; record the obstacle instead');
  const movement=currentMovement(combat),locomotion=movementLocomotion(character,combat,s.locomotion);
  if(locomotion.speed===null)throw new CharacterRuntimeError('This movement speed has no active recorded source');
  const remaining=Math.max(0,locomotion.speed*(1+movement.dashes.length)-movement.spent);
  if(s.budget!==remaining)throw new CharacterRuntimeError('Use the current remaining movement for this speed');
  if(s.locomotion==='fly'&&conditions.has('prone')&&s.feet>0)throw new CharacterRuntimeError('While prone, crawl or resolve standing before flying');
  if(combat.classState.polymorph&&(s.mode==='umbral'||s.mode==='pliable'))throw new CharacterRuntimeError('The current Polymorph body cannot use the original body’s passage features');
  let multiplier=(conditions.has('prone')?2:1)+locomotion.extraCost;
  if(s.mode==='umbral'){
   if(!activeUmbral(character,combat)||s.endsInsideObject===undefined)throw new CharacterRuntimeError('Use an active Umbral Form and record whether the route ends inside an object');
   multiplier+=1;
  }else if(s.endsInsideObject!==undefined)throw new CharacterRuntimeError('Only Umbral movement records an object ending');
  if(s.mode==='pliable'&&!fleshActive(character,combat,'pliable'))throw new CharacterRuntimeError('The pliable-body benefit must be active');
  if(s.cost<s.feet*multiplier)throw new CharacterRuntimeError('Include crawling and feature terrain costs');
  spendMovement(combat,{id,source:'confusion',cost:s.cost,speed:locomotion.speed});recordAerialLocation(combat,s.route);
  if(s.mode==='umbral')combat.classState.sorcerer.umbral!.insideObject=s.endsInsideObject!;
 }
 behavior.movement=confusionMovementSchema.parse({...s,id});
 return {summary:`${target.name}：向${confusionDirections[s.direction-1][0]}移动${s.feet}尺，消耗${s.cost}/${s.budget}尺移动；${s.route}`,summaryEn:`${target.name}: moved ${s.feet} ft ${confusionDirections[s.direction-1][1]}, used ${s.cost}/${s.budget} ft movement; ${s.route}`};
}
