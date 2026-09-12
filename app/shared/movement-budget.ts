import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';

/** Read without mutation. Same-turn Levitate and own-turn Confusion receipts seed legacy saves once. */
export function currentMovement(combat:CombatState){
 const saved=combat.classState.movement;
 if(saved?.turn===combat.classState.turn)return structuredClone(saved);
 const aerialSpent=(combat.classState.sorcerer.surge?.aerial??[]).flatMap(record=>record.moves).filter(move=>move.turn===combat.classState.turn).reduce((sum,move)=>sum+(move.cost??Math.abs(move.delta)),0);
 const confusionSpent=combat.classState.spellSaves.flatMap(session=>session.targets.flatMap(target=>target.confusionTurns??[])).filter(turn=>turn.ownTurn===combat.classState.turn).reduce((sum,turn)=>sum+(turn.movement?.cost??0)+(turn.movement?.priorSegments??[]).reduce((sum,segment)=>sum+segment.cost,0),0);
 const spent=aerialSpent+confusionSpent;
 return {turn:combat.classState.turn,spent,dashes:[] as string[],entries:[] as Array<{id:string;source:string;cost:number}>};
}
export function spendMovement(combat:CombatState,input:{id:string;source:string;cost:number;speed:number|null}){
 const state=currentMovement(combat);
 if(input.speed===null||!Number.isFinite(input.speed)||input.speed<0||!Number.isFinite(input.cost)||input.cost<0)throw new CharacterRuntimeError('A known movement speed and nonnegative movement cost are required');
 if(state.entries.some(entry=>entry.id===input.id))throw new CharacterRuntimeError('This movement is already recorded');
 if(state.entries.length>=200||input.cost>0&&state.spent+input.cost>input.speed*(1+state.dashes.length))throw new CharacterRuntimeError('Not enough movement remains this turn');
 state.spent+=input.cost;state.entries.push({id:input.id,source:input.source,cost:input.cost});combat.classState.movement=state;
 return state;
}
export function grantMovementDash(combat:CombatState,id:string){
 const state=currentMovement(combat);
 if(state.dashes.includes(id)||state.dashes.length>=40)throw new CharacterRuntimeError('This Dash is already recorded or the turn limit was reached');
 state.dashes.push(id);combat.classState.movement=state;
}
