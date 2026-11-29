import {z} from 'zod';
import type {CombatState} from './combat.js';
export const glowChoice=z.object({includeSelf:z.boolean().default(false),scopeConfirmed:z.literal(true)});
export const glowRecord=z.object({id:z.string().uuid(),sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60),includeSelf:z.boolean(),targets:z.array(z.object({name:z.string().min(1).max(160),feet:z.number().min(0).max(100000),lastTurn:z.number().int(),blind:z.boolean(),immune:z.boolean(),synced:z.boolean(),eventId:z.string().uuid()})).max(100)});
export const glowSelections=[
 z.object({ability:z.literal('wild-surge-glow-turn'),id:z.string().uuid(),name:z.string().trim().min(1).max(160),feet:z.number().min(0).max(100000),immune:z.boolean(),targetTurnEnded:z.literal(true),targetTurn:z.number().int().positive().max(2147483647).optional()}),
 z.object({ability:z.literal('wild-surge-glow-sync'),id:z.string().uuid(),name:z.string().trim().min(1).max(160),currentStateOnTarget:z.literal(true)}),
] as const;
export function advanceGlowTime(combat:CombatState,seconds:number){for(const r of combat.classState.sorcerer.surge?.glows??[])r.seconds=Math.max(0,r.seconds-seconds);}
