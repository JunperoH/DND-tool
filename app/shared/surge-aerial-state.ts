import type {CombatState} from './combat.js';
import {z} from 'zod';
import {spellCastRecordSchema} from './spell-cast-state.js';
const place=z.string().trim().min(1).max(160);
export const levitateChoice=z.object({weight:z.number().min(0).max(1000000),rise:z.number().min(0).max(20),location:place,spaceConfirmed:z.literal(true)});
export const aerialRecord=z.object({cast:spellCastRecordSchema,seconds:z.number().int().min(0).max(600),location:place,weight:z.number().min(0).max(1000000),heightChange:z.number(),affected:z.boolean(),
 ended:z.enum(['expired','dispelled']).optional(),settled:z.object({id:z.string().uuid(),location:place}).optional(),
 moves:z.array(z.object({id:z.string().uuid(),turn:z.number().int(),delta:z.number().min(-20).max(20),mode:z.enum(['vertical','support']).default('vertical'),difficult:z.boolean().optional(),feet:z.number().min(0).optional(),cost:z.number().min(0).optional(),location:place})).max(100)});
export const aerialSelections=[
 z.object({ability:z.literal('wild-surge-levitate-support'),difficult:z.boolean().default(false),castId:z.string().uuid(),feet:z.number().positive().max(10000),location:place,fixedSupport:z.literal(true),movementAvailable:z.literal(true),pathClear:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-levitate-move'),castId:z.string().uuid(),delta:z.number().min(-20).max(20),location:place,movementAvailable:z.literal(true),pathClear:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-aerial-dispelled'),castId:z.string().uuid(),dispelResolved:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-aerial-settled'),castId:z.string().uuid(),location:place,gentlyReachedGround:z.literal(true)}),
] as const;

export function advanceAerialTime(combat:CombatState,seconds:number){
 for(const r of combat.classState.sorcerer.surge?.aerial??[]){if(r.seconds<=0)continue;r.seconds=Math.max(0,r.seconds-seconds);if(r.seconds===0)r.ended='expired';}
}
