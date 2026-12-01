import {z} from 'zod';
import type {CombatState} from './combat.js';
export const speechSelections=[
 z.object({ability:z.literal('telepathic-speech'),atTable:z.literal(true).optional(),target:z.string().trim().min(1).max(100).optional(),feet:z.number().min(0).max(30).optional(),visibleCreature:z.literal(true).optional()}),
 z.object({ability:z.literal('telepathic-speech-check'),distanceMiles:z.number().min(0).max(1000000),distanceConfirmed:z.literal(true),mutualLanguage:z.boolean(),language:z.string().trim().max(100).default('')}),
 z.object({ability:z.literal('telepathic-speech-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)})
] as const;
export const speechSchema=z.discriminatedUnion('ability',speechSelections);
export type SpeechSelection=z.input<typeof speechSchema>;
export const isSpeechSelection=(s:{ability:string}):s is SpeechSelection=>speechSelections.some(v=>v.shape.ability.value===s.ability);
export const speechState=z.object({id:z.string().uuid(),at:z.string().datetime(),target:z.string().min(1).max(100).nullable(),remaining:z.number().int().min(0).max(1200),ended:z.enum(['expired','incapacitated','source-lost']).nullable(),distanceMiles:z.number().min(0).nullable(),checked:z.boolean(),mutualLanguage:z.boolean(),language:z.string().max(100)});
export function advanceSpeechTime(combat:CombatState,seconds:number){const s=combat.classState.sorcerer.speech;if(s&&!s.ended){s.remaining=Math.max(0,s.remaining-seconds);if(!s.remaining)s.ended='expired';}}
