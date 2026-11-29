import {CharacterRuntimeError} from './character-runtime.js';
import {psionicSpellTable,isPsionicReplacement} from './psionic-spell-table.js';
import {psionicLearningSchema,type PsionicLearning} from './psionic-learning-state.js';
export type PsionicSpellInfo={level:number;school:string;classes:readonly string[]};
const fail=()=>{throw new CharacterRuntimeError('额外法术替换记录或资格不符合规则 / Invalid bonus-spell replacement record or eligibility');};
export type BonusSpellRules={table:readonly {at:number;level:number;spell:string}[];eligible:(level:number,spell:PsionicSpellInfo)=>boolean};
export const psionicSpellRules:BonusSpellRules={table:psionicSpellTable,eligible:isPsionicReplacement};
export function psionicAssignments(state?:PsionicLearning,table:BonusSpellRules['table']=psionicSpellTable){
 return table.map(row=>({...row,current:state?.changes.filter(c=>c.slot===row.spell).at(-1)?.to??row.spell}));
}
export function validatePsionicLearning(input:PsionicLearning,lookup:(id:string)=>PsionicSpellInfo|null,rules:BonusSpellRules=psionicSpellRules){
 const s=psionicLearningSchema.parse(input),seen=new Set<number>(),assignments=psionicAssignments(undefined,rules.table),lastAt=new Map<string,number>();
 if(s.initialLevel>s.highestLevel||s.level>s.highestLevel||new Set(s.pending).size!==s.pending.length)fail();
 for(const change of s.changes){
  const row=assignments.find(r=>r.spell===change.slot),spell=lookup(change.to);
  if(!row||!spell||change.at<=s.initialLevel||change.at>s.highestLevel||seen.has(change.at)||row.at>change.at||row.current!==change.from||(lastAt.get(change.slot)??0)>=change.at||change.to===change.from||!rules.eligible(row.level,spell)||assignments.some(r=>r.current===change.to))fail();
  row!.current=change.to;seen.add(change.at);lastAt.set(change.slot,change.at);
 }
 if(s.pending.some(at=>at<=s.initialLevel||at>s.level||seen.has(at)))fail();
 return s;
}
export function advancePsionicLearning(previous:PsionicLearning|undefined,level:number):PsionicLearning{
 if(!previous)return {level,initialLevel:level,highestLevel:level,pending:[],changes:[]};
 const s=structuredClone(previous);
 if(level<s.level)s.pending=[];
 if(level>s.highestLevel){s.pending.push(...Array.from({length:level-s.highestLevel},(_,i)=>s.highestLevel+i+1));s.highestLevel=level;}
 s.level=level;return s;
}
export function replacePsionicSpell(previous:PsionicLearning,at:number,slot:string,spell:string,lookup:(id:string)=>PsionicSpellInfo|null,rules:BonusSpellRules=psionicSpellRules){
 const s=validatePsionicLearning(previous,lookup,rules),row=psionicAssignments(s,rules.table).find(r=>r.spell===slot);
 if(!s.pending.includes(at)||!row||row.at>at||s.changes.some(c=>c.slot===slot&&c.at>at))fail();
 s.changes.push({at,slot,from:row!.current,to:spell});s.pending=s.pending.filter(n=>n!==at);
 return validatePsionicLearning(s,lookup,rules);
}
