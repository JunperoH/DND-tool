import {z} from 'zod';
import type {CombatState} from './combat.js';
export const hasteRecordSchema=z.object({
 id:z.string().uuid(),castId:z.string().uuid().optional(),caster:z.string().trim().min(1).max(100),
 seconds:z.number().int().min(0).max(120),initialSeconds:z.number().int().min(1).max(120),
 lastAction:z.object({turn:z.number().int().min(0),action:z.enum(['dash','disengage','hide','object']),note:z.string().min(1).max(300)}).optional(),
 ended:z.enum(['expired','dispelled','concentration-ended']).optional(),
 lethargy:z.object({untilTurn:z.number().int().min(0),seconds:z.number().int().min(1).max(12)}).optional(),
});
export const hasteStateSchema=z.array(hasteRecordSchema).max(40);
export type HasteRecord=z.infer<typeof hasteRecordSchema>;
export function activeHaste(combat:CombatState){return combat.classState.haste?.some(e=>e.seconds>0&&(!e.castId||e.castId===combat.concentrationCastId))??false;}
export function hasteLethargy(combat:CombatState){return combat.classState.haste?.some(e=>!!e.lethargy)??false;}
/** Lethargy is its own restriction, never the incapacitated condition. */
export function endHaste(combat:CombatState,record:HasteRecord,reason:NonNullable<HasteRecord['ended']>,elapsedAfterEnding=0){
 if(record.seconds<=0)return;
 record.seconds=0;record.ended=reason;
 // Explicit elapsed game time can pass the entire next-turn window outside turn-by-turn play.
 const remaining=Math.max(0,12-elapsedAfterEnding);
 if(remaining>0)record.lethargy={untilTurn:combat.classState.turn+1,seconds:remaining};
}
export function reconcileHasteConcentration(combat:CombatState){
 for(const e of combat.classState.haste??[])if(e.seconds>0&&e.castId&&e.castId!==combat.concentrationCastId)endHaste(combat,e,'concentration-ended');
}
export function advanceHasteTime(combat:CombatState,seconds:number){
 if(!Number.isInteger(seconds)||seconds<0)throw new Error('Invalid elapsed Haste time');
 for(const e of combat.classState.haste??[]){
  if(e.lethargy){const left=e.lethargy.seconds-seconds;if(left<=0)delete e.lethargy;else e.lethargy.seconds=left;}
  if(e.seconds<=0)continue;
  if(seconds>=e.seconds)endHaste(combat,e,'expired',seconds-e.seconds);else e.seconds-=seconds;
 }
}
export function finishHasteTurn(combat:CombatState){
 if(!combat.classState.ownTurn)return;
 for(const e of combat.classState.haste??[])if(e.lethargy&&combat.classState.turn>=e.lethargy.untilTurn)delete e.lethargy;
}
