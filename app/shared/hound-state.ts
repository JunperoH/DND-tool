import {z} from 'zod';
import type {CombatState} from './combat.js';
const d20=z.number().int().min(1).max(20),id={id:z.string().uuid()};
export const houndConditions=z.enum(['blinded','poisoned','frightened','prone','incapacitated','stunned','paralyzed','restrained','grappled','unconscious','petrified']);
export const houndSelections=[
 z.object({ability:z.literal('hound-of-ill-omen'),target:z.string().trim().min(1).max(100),visibleWithin120:z.literal(true),unoccupiedWithin30:z.literal(true),targetNotCharmer:z.boolean().default(false),initiative:d20.optional()}),
 z.object({ability:z.literal('hound-turn'),...id,phase:z.enum(['start','end']),itsTurn:z.literal(true),insideObject:z.boolean().default(false)}),
 z.object({ability:z.literal('hound-position'),...id,distance:z.number().min(0).max(100000),confirmed:z.literal(true)}),
 z.object({ability:z.literal('hound-move'),...id,feet:z.number().positive().max(50),difficult:z.boolean().default(false),towardTargetDirectly:z.literal(true),distance:z.number().min(0).max(100000)}),
 z.object({ability:z.literal('hound-hp'),...id,amount:z.number().int().positive().max(100000),heal:z.boolean().default(false),resistant:z.boolean().default(false),vulnerable:z.boolean().default(false),immune:z.boolean().default(false)}),
 z.object({ability:z.literal('hound-condition'),...id,conditions:z.array(houndConditions).max(11)}),
 z.object({ability:z.literal('hound-target-zero'),...id,targetAtZero:z.literal(true)}),
 z.object({ability:z.literal('hound-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)}),
 z.object({ability:z.literal('hound-attack'),...id,within5:z.literal(true),ac:z.number().int().min(0).max(100),reaction:z.boolean().default(false),provokes:z.boolean().default(false),packTactics:z.boolean().default(false),advantage:z.boolean().default(false),disadvantage:z.boolean().default(false),rolls:z.array(d20).min(1).max(2).optional(),damageRolls:z.array(z.number().int().min(1).max(6)).min(2).max(4).optional(),immune:z.boolean().default(false),resistant:z.boolean().default(false),vulnerable:z.boolean().default(false)}),
 z.object({ability:z.literal('hound-bite-save'),...id,attackId:z.string().uuid(),bonus:z.number().int().min(-100).max(100),mode:z.enum(['normal','advantage','disadvantage']).default('normal'),rolls:z.array(d20).min(1).max(2).optional()}),
 z.object({ability:z.literal('hound-applied'),...id,attackId:z.string().uuid(),appliedOnTarget:z.literal(true)}),
] as const;
export const houndState=z.array(z.object({id:z.string().uuid(),target:z.string(),at:z.string().datetime(),remaining:z.number().int().min(0).max(300),hp:z.number().int().min(0).max(37),temp:z.number().int().min(0).max(10),initiative:z.number().int().min(3).max(22),ended:z.enum(['hp-zero','target-zero','expired']).nullable(),turn:z.number().int().nonnegative(),active:z.boolean(),actionUsed:z.boolean(),reactionUsed:z.boolean(),movement:z.number().min(0).max(50),distance:z.number().min(0),conditions:z.array(houndConditions),attacks:z.array(z.object({id:z.string().uuid(),at:z.string().datetime(),turn:z.number().int(),reaction:z.boolean(),dice:z.array(d20),mode:z.enum(['normal','advantage','disadvantage']),total:z.number().int(),ac:z.number().int(),outcome:z.enum(['miss','hit','critical']),damageDice:z.array(z.number().int()),damage:z.number().int(),save:z.object({dice:z.array(d20),total:z.number().int(),passed:z.boolean(),mode:z.enum(['normal','advantage','disadvantage'])}).nullable(),applied:z.boolean()})).max(40)})).max(40);
export function advanceHoundTime(combat:CombatState,seconds:number){for(const h of combat.classState.sorcerer.hounds??[])if(!h.ended){h.remaining=Math.max(0,h.remaining-seconds);if(!h.remaining){h.ended='expired';h.active=false;}}}
export function houndsAffectingTarget(combat:CombatState,target:string){return (combat.classState.sorcerer.hounds??[]).filter(h=>!h.ended&&h.hp>0&&h.remaining>0&&h.distance<=5&&h.target.toLocaleLowerCase()===target.trim().toLocaleLowerCase()).map(h=>h.id);}
export function houndSaveDisadvantage(combat:CombatState,target:string){return houndsAffectingTarget(combat,target).length>0;}
