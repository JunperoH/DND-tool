import {z} from 'zod';
import type {CombatState} from './combat.js';
export const fleshBenefits=['sight','flight','swim','pliable'] as const;
export const fleshSelections=[
 z.object({ability:z.literal('revelation-in-flesh'),benefits:z.array(z.enum(fleshBenefits)).min(1).max(4)}),
 z.object({ability:z.literal('flesh-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)}),
 z.object({ability:z.literal('flesh-escape'),effectId:z.string().min(1).max(160),condition:z.enum(['grappled','restrained']),nonmagical:z.boolean(),movementAvailable:z.literal(true)}),
 z.object({ability:z.literal('flesh-move'),fixedSupport:z.boolean().optional(),walkingSpeed:z.boolean().optional(),feet:z.number().positive().max(10000),spaceInches:z.number().min(1),route:z.string().trim().min(1).max(160),movementAvailable:z.literal(true)}),
] as const;
export const fleshState=z.array(z.object({id:z.string().uuid(),at:z.string().datetime(),remaining:z.number().int().min(0).max(600),benefits:z.array(z.enum(fleshBenefits)).min(1).max(4)})).max(40);
export function advanceFleshTime(combat:CombatState,seconds:number){for(const form of combat.classState.sorcerer.flesh??[])form.remaining=Math.max(0,form.remaining-seconds);}
