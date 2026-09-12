import {z} from 'zod';
import type {CombatState} from './combat.js';
export const longstriderStateSchema=z.array(z.object({id:z.string().uuid(),castId:z.string().uuid().optional(),caster:z.string().trim().min(1).max(100),seconds:z.number().int().min(0).max(7200),initialSeconds:z.number().int().min(1).max(7200),ended:z.enum(['expired','dispelled']).optional()})).max(40);
export const longstriderSelections=[
 z.object({ability:z.literal('longstrider-receive'),castId:z.string().uuid().optional(),caster:z.string().trim().min(1).max(100),remainingSeconds:z.number().int().min(1).max(7200),extended:z.boolean().default(false),selfTargetAndSpellResolved:z.literal(true)}),
 z.object({ability:z.literal('longstrider-end'),id:z.string().uuid(),dispelResolved:z.literal(true)}),
 z.object({ability:z.literal('longstrider-time'),seconds:z.number().int().min(1).max(86400),elapsedInGame:z.literal(true)}),
] as const;
export const longstriderBonus=(combat:CombatState)=>combat.classState.longstrider?.some(e=>e.seconds>0)?10:0;
export function advanceLongstriderTime(combat:CombatState,seconds:number){for(const e of combat.classState.longstrider??[]){if(e.seconds<=0)continue;e.seconds=Math.max(0,e.seconds-seconds);if(e.seconds===0)e.ended='expired';}}
