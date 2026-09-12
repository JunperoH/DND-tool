import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
export const TRANCE_ORDER='clockwork-soul--trance-of-order--lvl14';
export const tranceState=z.object({used:z.boolean(),remaining:z.number().int().min(0).max(60),applyMinimum:z.boolean(),id:z.string().uuid()});
export const hasTrance=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'clockwork-soul',14,TRANCE_ORDER);
export const activeTrance=(c:CharacterRecord,combat:CombatState)=>hasTrance(c)&&(combat.classState.sorcerer.trance?.remaining??0)>0?combat.classState.sorcerer.trance:undefined;
export const tranceMinimum=(c:CharacterRecord,combat:CombatState)=>activeTrance(c,combat)?.applyMinimum?10:1;
export function advanceTranceTime(combat:CombatState,seconds:number){const t=combat.classState.sorcerer.trance;if(t)t.remaining=Math.max(0,t.remaining-seconds);}
