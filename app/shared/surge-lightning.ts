import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
const target=z.object({name:z.string().trim().min(1).max(100),feet:z.number().min(0).max(30)});
export const surgeLightningChoice=z.object({targets:z.array(target).max(3),creaturesInRange:z.literal(true),rolls:z.array(z.number().int().min(1).max(10)).length(4).optional()});
const modifiers={resistant:z.boolean().default(false),vulnerable:z.boolean().default(false),immune:z.boolean().default(false)};
export const surgeLightningSelections=[z.object({ability:z.literal('wild-surge-lightning-applied'),id:z.string().uuid(),index:z.number().int().min(0).max(2),mode:z.enum(['calculated','final']).default('calculated'),finalAmount:z.number().int().min(0).max(100000).optional(),adjustmentNote:z.string().trim().max(300).default(''),...modifiers,appliedOnTarget:z.literal(true)})] as const;
export const surgeLightningRecords=z.array(z.object({id:z.string().uuid(),sourceId:z.string().uuid(),at:z.string().datetime(),rolls:z.array(z.number().int().min(1).max(10)).max(4),base:z.number().int().min(0).max(40),targets:z.array(target.extend({...modifiers,mode:z.enum(['calculated','final']).default('calculated'),adjustmentNote:z.string().max(300).default(''),finalDamage:z.number().int().min(0).max(100000).nullable(),applied:z.boolean()})).max(3)})).max(40);
type State=NonNullable<CombatState['classState']['sorcerer']['surge']>;
export function surgeLightningDamage(base:number,flags:{resistant?:boolean;vulnerable?:boolean;immune?:boolean}){return flags.immune?0:Math.floor(base/(flags.resistant?2:1))*(flags.vulnerable?2:1);}
export function createSurgeLightning(state:State,input:z.input<typeof surgeLightningChoice>,sourceId:string,id:string,die:(n:number)=>number,tabletop=false){
 const choice=surgeLightningChoice.parse(input),records=state.lightning??[],pending=tabletop?[]:records.filter(r=>r.targets.some(t=>!t.applied));
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending surge lightning targets first');
 if(new Set(choice.targets.map(t=>t.name.toLowerCase())).size!==choice.targets.length)throw new CharacterRuntimeError('Choose each creature only once');
 if(!choice.targets.length&&choice.rolls)throw new CharacterRuntimeError('No damage dice are needed with no chosen targets');
 const rolls=choice.targets.length?choice.rolls??Array.from({length:4},()=>die(10)):[],base=rolls.reduce((n,v)=>n+v,0);
 state.lightning=[{id,sourceId,at:new Date().toISOString(),rolls,base,targets:choice.targets.map(t=>({...t,resistant:false,vulnerable:false,immune:false,mode:'calculated' as const,adjustmentNote:'',finalDamage:null,applied:false}))},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 return {summary:choice.targets.length?`浪涌闪电：4d10=${rolls.join('+')}=${base}，${choice.targets.length}个目标`:'浪涌闪电：未选择目标',summaryEn:choice.targets.length?`Surge lightning: 4d10=${rolls.join('+')}=${base}; ${choice.targets.length} target(s)`:'Surge lightning: no targets chosen'};
}
export function applySurgeLightning(state:State,input:z.input<typeof surgeLightningSelections[0]>){
 const s=surgeLightningSelections[0].parse(input),record=state.lightning?.find(r=>r.id===s.id),t=record?.targets[s.index];
 if(!record||!t||t.applied)throw new CharacterRuntimeError('This surge lightning target result is unavailable');
 if(s.mode==='final'){
  if(s.finalAmount===undefined||!s.adjustmentNote)throw new CharacterRuntimeError('Enter final damage and explain the target adjustment');
  if(s.resistant||s.vulnerable||s.immune)throw new CharacterRuntimeError('Final damage already includes all reductions');
 }else if(s.finalAmount!==undefined||s.adjustmentNote)throw new CharacterRuntimeError('Use final damage mode for a custom target adjustment');
 t.mode=s.mode;t.adjustmentNote=s.adjustmentNote;
 t.resistant=s.resistant;t.vulnerable=s.vulnerable;t.immune=s.immune;t.finalDamage=s.mode==='final'?s.finalAmount!:surgeLightningDamage(record.base,s);t.applied=true;
 return {summary:`${t.name}：已在目标卡落实${t.finalDamage}闪电伤害`,summaryEn:`${t.name}: applied ${t.finalDamage} lightning damage on target sheet`};
}
