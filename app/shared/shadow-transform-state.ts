import {z} from 'zod';
import type {CombatState} from './combat.js';
const place=z.string().trim().min(1).max(160),light=z.enum(['dim','darkness']);
export const shadowTransformSelections=[
 z.object({ability:z.literal('shadow-walk'),destinationPlane:place.optional(),from:place,to:place,feet:z.number().min(0).max(120),originLight:light,destinationLight:light,destinationVisibleUnoccupied:z.literal(true)}),
 z.object({ability:z.literal('umbral-form'),manifest:z.boolean()}),
 z.object({ability:z.literal('umbral-move'),fixedSupport:z.boolean().optional(),walkingSpeed:z.boolean().optional(),feet:z.number().positive().max(10000),route:place,movementAvailable:z.literal(true),endsInsideObject:z.boolean()}),
 z.object({ability:z.literal('umbral-position'),insideObject:z.boolean(),positionConfirmed:z.literal(true)}),
 z.object({ability:z.literal('umbral-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)}),
] as const;
export const shadowWalkState=z.object({plane:place.optional(),id:z.string().uuid(),at:z.string().datetime(),from:place,to:place,feet:z.number().min(0).max(120),originLight:light,destinationLight:light});
export const umbralState=z.object({id:z.string().uuid(),at:z.string().datetime(),remaining:z.number().int().min(0).max(60),insideObject:z.boolean(),ended:z.enum(['expired','incapacitated','source-lost','dismissed']).nullable(),move:z.object({id:z.string().uuid(),at:z.string().datetime(),feet:z.number().positive(),cost:z.number().positive(),route:place}).optional()});
export function advanceUmbralTime(combat:CombatState,seconds:number){const form=combat.classState.sorcerer.umbral;if(form&&!form.ended){form.remaining=Math.max(0,form.remaining-seconds);if(!form.remaining)form.ended='expired';}}
