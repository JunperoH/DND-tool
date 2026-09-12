import {isSurprised} from './initiative.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions} from './conditions.js';
import {movementLocomotion} from './movement-speeds.js';
export const levitateMovementActive=(combat:CombatState)=>(combat.classState.sorcerer.surge?.aerial??[]).some(r=>r.affected&&r.seconds>0);
export function levitatePassageCost(c:CharacterRecord,combat:CombatState,feet:number,difficult:boolean,fixedSupport?:boolean,walkingSpeed=false){
 const lifted=levitateMovementActive(combat);
 if(isSurprised(combat))throw new CharacterRuntimeError('You cannot move through a passage while surprised');
 if(lifted&&!fixedSupport)throw new CharacterRuntimeError('Levitate requires pushing or pulling against a fixed object or surface within reach');
 const movement=movementLocomotion(c,combat,lifted?'climb':'walk',walkingSpeed);
 return {speed:movement.speed,cost:feet*(1+movement.extraCost+(difficult?1:0)+(activeConditions(c,combat).has('prone')?1:0))};
}
