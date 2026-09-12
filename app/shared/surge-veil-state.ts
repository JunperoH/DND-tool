import {z} from 'zod';
import type {CombatState} from './combat.js';
const target=z.object({name:z.string().trim().min(1).max(160),feet:z.number().min(0).max(30)});
export const veilChoice=z.object({includeSelf:z.boolean().default(false),others:z.array(target).max(100),allCreaturesInRange:z.literal(true)});
export const veilRecord=z.object({includeSelf:z.boolean().default(false),id:z.string().uuid(),sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60),targets:z.array(target.extend({self:z.boolean(),applied:z.boolean(),removed:z.boolean(),ended:z.enum(['attack','spell','expired']).optional(),endId:z.string().uuid().optional()})).max(101)});
export const veilSelections=[
 z.object({ability:z.literal('wild-surge-veil-sync'),id:z.string().uuid(),index:z.number().int().min(0).max(100),currentStateOnTarget:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-veil-ended'),id:z.string().uuid(),index:z.number().int().min(0).max(100),reason:z.enum(['attack','spell']),actionResolvedInScene:z.literal(true)}),
] as const;
export const veilSelfActive=(combat:CombatState)=>combat.classState.sorcerer.surge?.veils?.some(r=>r.seconds>0&&r.targets.some(t=>t.self&&!t.ended))??false;
export function advanceVeilTime(combat:CombatState,seconds:number){for(const r of combat.classState.sorcerer.surge?.veils??[]){if(r.seconds===0)continue;r.seconds=Math.max(0,r.seconds-seconds);if(r.seconds===0)for(const t of r.targets)if(!t.ended){t.ended='expired';t.removed=t.self;}}}
export function endSelfVeils(combat:CombatState,reason:'attack'|'spell'){for(const r of combat.classState.sorcerer.surge?.veils??[])if(r.seconds>0)for(const t of r.targets)if(t.self&&!t.ended){t.ended=reason;t.removed=true;}}
