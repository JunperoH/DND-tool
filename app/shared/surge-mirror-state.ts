import type {CombatState} from './combat.js';
import type {SpellCastRecord} from './spell-cast-state.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {z} from 'zod';
const bypass=z.enum(['none','cannot-see','other-senses','true-sight']);
export const surgeMirrorSelections=[
 z.object({ability:z.literal('mirror-image-ended'),castIds:z.array(z.string().uuid()).min(1).max(40),reason:z.enum(['dispelled','other']),note:z.string().trim().min(1).max(300),resolvedAtTable:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-mirror-attack'),castId:z.string().uuid(),attackKey:z.string().trim().min(1).max(60),attackAgainstYou:z.literal(true),bypass,redirectRoll:z.number().int().min(1).max(20).optional(),attackRoll:z.number().int().min(1).max(20),attackBonus:z.number().int().min(-100).max(100)}),
 z.object({ability:z.literal('wild-surge-mirror-dismiss'),source:z.enum(['normal','surge']).default('normal'),wildActionId:z.string().uuid().optional(),castId:z.string().uuid(),actionAvailable:z.literal(true)})
] as const;
export const surgeMirrorState=z.object({castLevel:z.number().int().min(2).max(9).optional(),castId:z.string().uuid(),sourceId:z.string().uuid(),origin:z.enum(['spell','surge']).default('surge'),seconds:z.number().int().min(0).max(120),duplicates:z.number().int().min(0).max(3),ended:z.enum(['destroyed','dismissed','dispelled','external']).optional(),ending:z.object({id:z.string().uuid(),at:z.string().datetime(),reason:z.enum(['dispelled','other']),note:z.string().max(300)}).optional(),attacks:z.array(z.object({id:z.string().uuid(),attackKey:z.string().max(60),bypass,redirectRoll:z.number().int().min(1).max(20).nullable(),attackRoll:z.number().int().min(1).max(20),attackBonus:z.number().int(),before:z.number().int().min(1).max(3),ac:z.number().int(),redirected:z.boolean(),destroyed:z.boolean()})).max(100)});

export function mirrorInstances(combat:CombatState){
 const state=combat.classState.sorcerer.surge;
 return state?.mirrors??(state?.mirror?[state.mirror]:[]);
}
export function activeMirror(combat:CombatState){
 const instances=mirrorInstances(combat),active=instances.filter(m=>m.seconds>0&&m.duplicates>0&&!m.ended);
 return active.reduce<(typeof instances)[number]|undefined>((best,m)=>!best||m.duplicates>best.duplicates?m:best,undefined)??instances[0];
}
export function syncMirror(combat:CombatState){const state=combat.classState.sorcerer.surge;if(state)state.mirror=activeMirror(combat);}
export function startMirrorImage(combat:CombatState,cast:SpellCastRecord){
 const instances=mirrorInstances(combat),active=instances.filter(m=>m.seconds>0&&m.duplicates>0&&!m.ended);
 if(active.length>=40)throw new CharacterRuntimeError('Resolve active Mirror Image castings first');
 const state=combat.classState.sorcerer.surge??={records:[]};
 state.mirrors=[surgeMirrorState.parse({castLevel:cast.castLevel,castId:cast.id,sourceId:cast.surgeCasting?.sourceId??cast.id,origin:cast.surgeCasting?'surge':'spell',seconds:cast.metamagic==='extended'?120:60,duplicates:3,attacks:[]}),...active,...instances.filter(m=>!active.includes(m))].slice(0,40);
 syncMirror(combat);
}
export function advanceMirrorTime(combat:CombatState,seconds:number){
 const state=combat.classState.sorcerer.surge;if(!state)return;
 if(!state.mirrors&&state.mirror)state.mirrors=[state.mirror];
 for(const m of state.mirrors??[])m.seconds=Math.max(0,m.seconds-seconds);
 syncMirror(combat);
}
