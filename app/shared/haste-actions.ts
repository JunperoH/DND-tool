import {z} from 'zod';
import type {CombatState} from './combat.js';
import {receiveHasteSchema,receiveHaste,endRecordedHaste,consumeHasteAction} from './haste.js';
export const hasteSelections=[
 receiveHasteSchema.extend({ability:z.literal('haste-receive')}),
 z.object({ability:z.literal('haste-end'),id:z.string().uuid(),reason:z.enum(['dispelled','concentration-ended']),resolvedAtTable:z.literal(true)}),
 z.object({ability:z.literal('haste-time'),seconds:z.number().int().min(1).max(86400),elapsedInGame:z.literal(true)}),
 z.object({ability:z.literal('haste-utility'),action:z.enum(['dash','disengage','hide','object']),note:z.string().trim().min(1).max(300),legalActionResolved:z.literal(true),notMagicItemActivation:z.literal(true)}),
] as const;
export function resolveHasteUtility(combat:CombatState,s:z.infer<typeof hasteSelections[3]>){
 consumeHasteAction(combat);
 const effect=combat.classState.haste!.find(e=>e.seconds>0&&(!e.castId||e.castId===combat.concentrationCastId))!;
 effect.lastAction={turn:combat.classState.turn,action:s.action,note:s.note};
 const names={dash:['疾走','Dash'],disengage:['撤离','Disengage'],hide:['躲藏','Hide'],object:['使用物件','Use an Object']};
 return {summary:`加速术额外动作：${names[s.action][0]}；${s.note}`,summaryEn:`Haste action: ${names[s.action][1]}; ${s.note}`};
}
export {receiveHaste,endRecordedHaste};
