import type {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {veilChoice,veilSelections} from './surge-veil-state.js';
export function createVeil(combat:CombatState,input:z.input<typeof veilChoice>,name:string,sourceId:string,id:string){
 const s=veilChoice.parse(input),state=combat.classState.sorcerer.surge??={records:[]},records=state.veils??[];
 const targets=[...(s.includeSelf?[{name,feet:0,self:true,applied:true,removed:true}]:[]),...s.others.map(t=>({...t,self:false,applied:false,removed:false}))];
 if(s.others.some(t=>t.name.toLowerCase()===name.toLowerCase())||new Set(targets.map(t=>t.name.toLowerCase())).size!==targets.length)throw new CharacterRuntimeError('List each creature once; you are included automatically');
 const pending=records.filter(r=>r.seconds>0||r.targets.some(t=>!t.applied||(t.ended&&!t.removed)));
 if(pending.length>=40)throw new CharacterRuntimeError('Synchronize expired invisibility effects before creating another surge');
 state.veils=[{id,sourceId,seconds:60,targets,includeSelf:s.includeSelf},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 return {summary:`浪涌：${s.includeSelf?'自己及':''}30尺内${s.others.length}个其他生物隐形一分钟；各自攻击或施法结束自身效果`,summaryEn:`Surge: ${s.includeSelf?'you and ':''}${s.others.length} other creature(s) within 30 ft become invisible for one minute; each creature ends its own effect by attacking or casting a spell`};
}
export function resolveVeil(combat:CombatState,input:z.input<typeof veilSelections[number]>,id:string){
 const r=combat.classState.sorcerer.surge?.veils?.find(r=>r.id===input.id),target=r?.targets[input.index];
 if(!r||!target||target.self)throw new CharacterRuntimeError('Select an external target; your own attacks and spells end invisibility automatically');
 if(input.ability==='wild-surge-veil-sync'){
  if(target.applied&&(!target.ended||target.removed))throw new CharacterRuntimeError('The current target state is already synchronized');
  target.applied=true;if(target.ended)target.removed=true;
  return {summary:`${target.name}隐形${target.ended?'结束':'生效'}已在目标卡同步`,summaryEn:`${target.name}: invisibility ${target.ended?'ending':'effect'} synchronized on target sheet`};
 }
 if(r.seconds===0||target.ended)throw new CharacterRuntimeError('This target invisibility has already ended');
 // The same named scene creature loses every overlapping instance on its action.
 for(const record of combat.classState.sorcerer.surge?.veils??[])if(record.seconds>0)for(const t of record.targets)if(!t.self&&t.name.toLowerCase()===target.name.toLowerCase()&&!t.ended){t.ended=input.reason;t.endId=id;t.applied=true;t.removed=true;}
 return {summary:`${target.name}${input.reason==='attack'?'攻击':'施法'}，其浪涌隐形已结束`,summaryEn:`${target.name} ${input.reason==='attack'?'attacked':'cast a spell'}; its surge invisibility ended`};
}
