import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions} from './conditions.js';
import {isSurprised} from './initiative.js';
import {selfConfusionMovementIssue} from './self-confusion.js';
import {movementLocomotion,type MovementLocomotion} from './movement-speeds.js';
import {spendMovement} from './movement-budget.js';
import {closeSurgeActions} from './surge-actions.js';
export const ordinaryMovementSelection=z.object({ability:z.literal('ordinary-move'),locomotion:z.enum(['walk','climb','swim','fly']),walkingSpeed:z.boolean().optional(),feet:z.number().positive().max(10000),difficult:z.boolean(),route:z.string().trim().min(1).max(300),pathConfirmed:z.literal(true)});
export function ordinaryMovementIssue(c:CharacterRecord,combat:CombatState){
 if(!combat.classState.ownTurn||isSurprised(combat))return 'Movement requires your turn and cannot occur while surprised';
 const confusion=selfConfusionMovementIssue(combat);if(confusion)return confusion;
 if(combat.classState.sorcerer.surge?.aerial?.some(r=>r.affected&&r.seconds>0))return 'Use the Levitate altitude or supported-movement controls while levitated';
 if(combat.classState.druid.drains.some(d=>d.attached&&d.shapeId===combat.classState.druid.shape?.id))return 'Detach the attached form before moving';
 if(c.current_hp!==null&&c.current_hp<=0)return 'You cannot move while at zero hit points';
 return null;
}
export function ordinaryMovementCost(c:CharacterRecord,combat:CombatState,mode:MovementLocomotion,feet:number,difficult:boolean,walkingSpeed=false){
 const movement=movementLocomotion(c,combat,mode,walkingSpeed),prone=activeConditions(c,combat).has('prone');
 return {...movement,cost:feet*(1+movement.extraCost+(prone?1:0)+(difficult?1:0)),prone};
}
export function resolveOrdinaryMovement(c:CharacterRecord,combat:CombatState,input:z.input<typeof ordinaryMovementSelection>,id:string){
 const s=ordinaryMovementSelection.parse(input),issue=ordinaryMovementIssue(c,combat);if(issue)throw new CharacterRuntimeError(issue);
 const {speed,cost,prone}=ordinaryMovementCost(c,combat,s.locomotion,s.feet,s.difficult,s.walkingSpeed);
 if(prone&&s.locomotion==='fly')throw new CharacterRuntimeError('Stand up before flying; while prone you must crawl');
 spendMovement(combat,{id,source:`ordinary-${s.locomotion}`,cost,speed});
 closeSurgeActions(combat);
 return {summary:`移动${s.feet}尺，消耗${cost}尺移动：${s.route}`,summaryEn:`Moved ${s.feet} ft, spending ${cost} ft movement: ${s.route}`};
}
