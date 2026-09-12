import type {CombatState} from './combat.js';
import {z} from 'zod';
import {spellCastRecordSchema} from './spell-cast-state.js';
const target=z.object({name:z.string().trim().min(1).max(60),feet:z.number().min(0).max(60),self:z.boolean(),willing:z.boolean()});
export const flightChoice=z.object({candidates:z.array(target).min(1).max(100),allCreaturesInRange:z.literal(true),targetRoll:z.number().int().min(1).max(100).optional()});
export const flightRecord=z.object({cast:spellCastRecordSchema,candidates:z.array(target).min(1).max(100),targetRoll:z.number().int().min(1).max(100),seconds:z.number().int().min(0).max(600),affected:z.boolean(),applied:z.boolean(),ended:z.enum(['expired','dispelled']).optional(),landing:z.object({id:z.string().uuid(),outcome:z.enum(['grounded','supported','feather-fall','fall']),note:z.string().min(1).max(300),distance:z.number().min(0),dice:z.array(z.number().int().min(1).max(6)).max(20),damage:z.number().int().min(0)}).optional()}).refine(r=>r.targetRoll<=r.candidates.length);
export const flightSelections=[
 z.object({ability:z.literal('wild-surge-flight-applied'),castId:z.string().uuid(),appliedOnTarget:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-flight-dispelled'),castId:z.string().uuid(),dispelResolved:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-flight-land'),castId:z.string().uuid(),outcome:z.enum(['grounded','supported','feather-fall','fall']),note:z.string().trim().min(1).max(300),distance:z.number().min(0).max(100000).default(0),rolls:z.array(z.number().int().min(1).max(6)).max(20).optional(),slowFall:z.boolean().default(false),resolvedInScene:z.literal(true)}),
] as const;

export function advanceFlightTime(combat:CombatState,seconds:number){for(const r of combat.classState.sorcerer.surge?.flights??[]){if(r.seconds<=0)continue;r.seconds=Math.max(0,r.seconds-seconds);if(r.seconds===0)r.ended='expired';}}
