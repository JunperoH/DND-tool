import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {ADEPT_CHOICE,hasMetamagicAdept,knowsAdeptMetamagic} from './metamagic-points.js';
export const adeptLearningSchema=z.object({options:z.array(z.string()).length(2),highest:z.record(z.string(),z.number().int().min(0).max(20)),pending:z.array(z.string()).max(40),used:z.array(z.string()).max(40)}).optional();
export type AdeptLearning=z.infer<typeof adeptLearningSchema>;
const asi=(id:string)=>id==='fighter'?[4,6,8,12,14,16,19]:id==='rogue'?[4,8,10,12,16,19]:[4,8,12,16,19];
const levels=(c:CharacterRecord)=>Object.fromEntries(c.classes.map(cls=>[cls.class_id,cls.level]));
const options=(c:CharacterRecord)=>c.ruleChoices.filter(row=>row.choice_id===ADEPT_CHOICE).map(row=>row.option_id);
const eligible=(c:CharacterRecord)=>options(c).length===2&&options(c).every(id=>knowsAdeptMetamagic(c,id));
export function advanceAdeptLearning(c:CharacterRecord,previous:CharacterRecord|null|undefined,old:AdeptLearning):AdeptLearning{
 let state=old?structuredClone(old):undefined;
 if(!state&&previous&&eligible(previous))state={options:options(previous),highest:levels(previous),pending:[],used:[]};
 if(!state)return eligible(c)?{options:options(c),highest:levels(c),pending:[],used:[]}:undefined;
 for(const cls of c.classes){
  const highest=state.highest[cls.class_id]??0;
  if(previous&&hasMetamagicAdept(previous)&&hasMetamagicAdept(c))for(const level of asi(cls.class_id))if(level>highest&&level<=cls.level)state.pending.push(`${cls.class_id}:${level}`);
  state.highest[cls.class_id]=Math.max(highest,cls.level);
 }
 if(!hasMetamagicAdept(c))return state;
 if(!eligible(c))throw new CharacterRuntimeError('超魔专长必须保留两项有效选择 / Metamagic Adept must retain two valid options');
 const next=options(c),added=next.filter(id=>!state!.options.includes(id));
 if(added.length>state.pending.length)throw new CharacterRuntimeError('超魔专长每个新ASI等级只能替换一项；休息或重升旧等级不会恢复机会 / Metamagic Adept permits one replacement per new ASI level; rests and regained levels do not restore opportunities');
 state.used.push(...state.pending.splice(0,added.length));state.options=next;
 return state;
}

export function adeptReplacementPreview(state:NonNullable<AdeptLearning>,classes:Array<{class_id:string;level:number}>,selected:string[],active=true){
 const newOpportunities=active?classes.reduce((sum,cls)=>sum+asi(cls.class_id).filter(level=>level>(state.highest[cls.class_id]??0)&&level<=cls.level).length,0):0;
 const available=state.pending.length+newOpportunities,changes=selected.filter(id=>!state.options.includes(id)).length;
 return {available,changes,valid:changes<=available};
}
