import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
export const alterationChoice=z.object({current:z.number().positive().max(100000),confirmedCurrent:z.literal(true),roll:z.number().int().min(1).max(10).optional()});
export const alterationRecords=z.array(z.object({id:z.string().uuid(),sourceId:z.string().uuid(),kind:z.enum(['height','age']),at:z.string().datetime(),roll:z.number().int().min(1).max(10),before:z.number(),after:z.number(),change:z.number().int()})).max(40);
export function alterationForRoll(roll:number){return roll===11||roll===12?'height':roll===35||roll===36?'age':undefined;}
export function resolveAlteration(combat:CombatState,kind:'height'|'age',input:z.input<typeof alterationChoice>,sourceId:string,id:string,die:(sides:number)=>number){
 const choice=alterationChoice.parse(input);
 if(kind==='age'&&(!Number.isInteger(choice.current)||choice.current<1))throw new CharacterRuntimeError('Enter a current age in whole years, at least one');
 const roll=choice.roll??die(10),change=roll%2===0?roll:-roll,after=kind==='age'?Math.max(1,choice.current+change):choice.current+change;
 const state=combat.classState.sorcerer.surge??={records:[]};
 state.alterations=[{id,sourceId,kind,at:new Date().toISOString(),roll,before:choice.current,after,change},...(state.alterations??[])].slice(0,40);
 return {summary:`浪涌${kind==='age'?'年龄':'身高'}：d10=${roll}，${choice.current}→${after}${kind==='age'?'岁':'英寸'}`,summaryEn:`Surge ${kind}: d10=${roll}, ${choice.current} → ${after} ${kind==='age'?'years':'inches'}`};
}
