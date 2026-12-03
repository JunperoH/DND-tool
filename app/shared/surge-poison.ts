import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
const candidate=z.object({name:z.string().trim().min(1).max(60),feet:z.number().min(0).max(60),self:z.boolean().default(false)});
export const surgePoisonChoice=z.object({candidates:z.array(candidate).min(1).max(100),allCreaturesInRange:z.literal(true),targetRoll:z.number().int().min(1).max(100).optional(),hoursRoll:z.number().int().min(1).max(4).optional()});
export const surgePoisonRecords=z.array(z.object({id:z.string().uuid(),sourceId:z.string().uuid(),candidates:z.array(candidate).min(1).max(100),targetRoll:z.number().int().min(1).max(100),hours:z.number().int().min(1).max(4),seconds:z.number().int().min(0).max(14400),applied:z.boolean(),immune:z.boolean().default(false)})).max(40);
export const surgePoisonSelections=[z.object({ability:z.literal('wild-surge-poison-applied'),id:z.string().uuid(),immune:z.boolean(),appliedOnTarget:z.literal(true)})] as const;
export function createSurgePoison(combat:CombatState,input:z.input<typeof surgePoisonChoice>,sourceId:string,id:string,die:(n:number)=>number,tabletop=false){
 const choice=surgePoisonChoice.parse(input),state=combat.classState.sorcerer.surge??={records:[]};
 const history=state.poison??[];
 const active=history.filter(r=>r.seconds>0||!tabletop&&!r.applied);
 if(active.length>=40)throw new CharacterRuntimeError('Resolve existing surge poison records first');
 if(choice.candidates.filter(t=>t.self).length!==1||choice.candidates.some(t=>t.self&&t.feet!==0))throw new CharacterRuntimeError('Include yourself exactly once at zero feet');
 if(new Set(choice.candidates.map(t=>t.name.toLowerCase())).size!==choice.candidates.length)throw new CharacterRuntimeError('List each creature only once');
 if(choice.targetRoll!==undefined&&choice.targetRoll>choice.candidates.length)throw new CharacterRuntimeError('Target roll must index the full candidate list');
 // Reserve room before rolling so a capacity error cannot reveal a rerollable target.
 if(combat.selfEffects.length>=40)throw new CharacterRuntimeError('Resolve existing self effects before rolling a random target');
 const targetRoll=choice.targetRoll??die(choice.candidates.length),hours=choice.hoursRoll??die(4),target=choice.candidates[targetRoll-1];
 if(!target||!Number.isInteger(hours)||hours<1||hours>4)throw new CharacterRuntimeError('Invalid random poison dice');
 const record={id,sourceId,candidates:choice.candidates,targetRoll,hours,seconds:hours*3600,applied:target.self,immune:false};
 if(target.self)combat.selfEffects.push({id,surgeSourceId:sourceId,name:'浪涌中毒',nameEn:'Surge poison',kind:'poison',fromSpell:false,conditions:['poisoned'],expiry:null});
 state.poison=[record,...active,...history.filter(r=>!active.includes(r))].slice(0,40);
 return {summary:`浪涌中毒：随机${targetRoll}/${choice.candidates.length}，${target.name}，1d4=${hours}小时`,summaryEn:`Surge poison: random ${targetRoll}/${choice.candidates.length}, ${target.name}, 1d4=${hours} hour(s)`};
}
export function applySurgePoison(combat:CombatState,input:z.input<typeof surgePoisonSelections[0]>){
 const s=surgePoisonSelections[0].parse(input),r=combat.classState.sorcerer.surge?.poison?.find(r=>r.id===s.id);
 if(!r||r.applied)throw new CharacterRuntimeError('This surge poison target is already resolved or unavailable');
 r.applied=true;r.immune=s.immune;
 return {summary:s.immune?'目标免疫中毒，已确认':'已在目标卡落实中毒与持续时间',summaryEn:s.immune?'Target poison immunity confirmed':'Poison and duration applied on target sheet'};
}
export function advanceSurgePoison(combat:CombatState,seconds:number){
 for(const r of combat.classState.sorcerer.surge?.poison??[]){
  r.seconds=Math.max(0,r.seconds-seconds);
  if(r.seconds===0&&r.candidates[r.targetRoll-1]?.self)combat.selfEffects=combat.selfEffects.filter(e=>e.id!==r.id);
 }
}
