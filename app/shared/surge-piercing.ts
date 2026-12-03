import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
const target=z.object({name:z.string().trim().min(1).max(60),feet:z.number().min(0).max(30)});
export const surgePiercingChoice=z.object({others:z.array(target).max(100),allCreaturesInRange:z.literal(true)});
export const surgePiercingRecords=z.array(z.object({id:z.string().uuid(),sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60),others:z.array(target.extend({applied:z.boolean()})).max(100)})).max(40);
export const surgePiercingSelections=[z.object({ability:z.literal('wild-surge-piercing-applied'),id:z.string().uuid(),index:z.number().int().min(0).max(99),appliedOnTarget:z.literal(true)})] as const;
export function createSurgePiercing(combat:CombatState,input:z.input<typeof surgePiercingChoice>,sourceId:string,id:string,tabletop=false){
 const choice=surgePiercingChoice.parse(input),state=combat.classState.sorcerer.surge??={records:[]},records=state.piercing??[];
 if(new Set(choice.others.map(t=>t.name.toLowerCase())).size!==choice.others.length)throw new CharacterRuntimeError('List each other creature only once');
 const pending=records.filter(r=>r.seconds>0||!tabletop&&r.others.some(t=>!t.applied));
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve existing piercing surge records first');
 state.piercing=[{id,sourceId,seconds:60,others:choice.others.map(t=>({...t,applied:false}))},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 return {summary:`浪涌：自己与30尺内${choice.others.length}个其他生物获得穿刺易伤，持续1分钟`,summaryEn:`Surge: you and ${choice.others.length} other creature(s) within 30 ft gain piercing vulnerability for one minute`};
}
export function applySurgePiercing(combat:CombatState,input:z.input<typeof surgePiercingSelections[0]>){
 const s=surgePiercingSelections[0].parse(input),record=combat.classState.sorcerer.surge?.piercing?.find(r=>r.id===s.id),target=record?.others[s.index];
 if(!target||target.applied)throw new CharacterRuntimeError('This piercing vulnerability target is already resolved or unavailable');
 target.applied=true;
 return {summary:`${target.name}：已记录浪涌穿刺易伤及到期时间`,summaryEn:`${target.name}: surge piercing vulnerability and expiry recorded on target sheet`};
}
export const surgePiercingActive=(combat:CombatState)=>combat.classState.sorcerer.surge?.piercing?.some(r=>r.seconds>0)??false;
