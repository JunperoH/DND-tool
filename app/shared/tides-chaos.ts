import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {CharacterRuntimeError} from './character-runtime.js';
export const tidesKind=z.enum(['attack','check','save']);
export const tidesState=z.object({used:z.boolean(),armed:tidesKind.nullable(),last:z.object({id:z.string().uuid(),kind:tidesKind,at:z.string().datetime()}).optional()});
export const tidesSelection=z.object({ability:z.literal('tides-of-chaos'),kind:tidesKind.nullable()});
export const hasTides=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'wild-magic',1,'wild-magic--tides-of-chaos--lvl1');
export function tidesReady(c:CharacterRecord,combat:CombatState,kind:z.infer<typeof tidesKind>){const t=combat.classState.sorcerer.tides;return !!t&&!t.used&&t.armed===kind&&hasTides(c);}
export function consumeTides(c:CharacterRecord,combat:CombatState,kind:z.infer<typeof tidesKind>,id:string){if(tidesReady(c,combat,kind)){combat.classState.sorcerer.tides={used:true,armed:null,last:{id,kind,at:new Date().toISOString()}};}}
export function armTides(c:CharacterRecord,combat:CombatState,kind:z.infer<typeof tidesKind>|null){
 if(!hasTides(c))throw new CharacterRuntimeError('Tides of Chaos requires Wild Magic level 1');
 const t=combat.classState.sorcerer.tides??={used:false,armed:null};if(t.used)throw new CharacterRuntimeError('Tides of Chaos is spent until a long rest or a qualifying DM-triggered surge');t.armed=kind;
 return {summary:kind?`混乱之潮已选用于下一次${{attack:'攻击检定',check:'属性检定',save:'豁免'}[kind]}；实际掷骰才消耗次数`:'已取消待用的混乱之潮',summaryEn:kind?`Tides of Chaos selected for your next ${kind} roll; the use is spent when rolled`:'Cancelled pending Tides of Chaos'};
}
