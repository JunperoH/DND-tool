import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import type {SpellCastRecord} from './spell-cast-state.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {spellCastingSaveDC} from './spell-save-rules.js';
import {combatAbilityModifier} from './combat-character.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {cannotAct} from './conditions.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import { glyphCreature } from './spell-glyph-state.js';
export const EMPOWERED_HEALING='divine-soul--empowered-healing--lvl6';
export const ownsEmpoweredHealing=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'divine-soul',6,EMPOWERED_HEALING);
const common={castId:z.string().uuid(),index:z.number().int().min(0).max(5)},positive=z.number().int().min(1).max(8);
export const healingSelections=[
 z.object({ability:z.literal('choose-healing-targets'),castId:z.string().uuid(),targets:z.array(z.string().trim().min(1).max(100)).min(1).max(6),sharedDice:z.boolean(),eligibleTargets:z.literal(true)}),
 z.object({ability:z.literal('roll-spell-healing'),...common,target:z.string().trim().min(1).max(100),eligibleTarget:z.literal(true),rolls:z.array(positive).max(9).optional()}),
 z.object({ability:z.literal('empower-spell-healing'),...common,rollId:z.string().uuid(),stillResolving:z.literal(true),dice:z.array(z.number().int().min(0).max(8)).min(1).max(9),rolls:z.array(positive).max(9).optional()}),
 z.object({ability:z.literal('apply-spell-healing'),...common,rollId:z.string().uuid(),appliedOnTarget:z.literal(true)}),
 z.object({ability:z.literal('close-spell-healing'),castId:z.string().uuid(),resolvedOrCancelled:z.literal(true)}),
] as const;
const schema=z.discriminatedUnion('ability',healingSelections);
export const isHealingSelection=(s:{ability:string}):s is z.input<typeof schema>=>healingSelections.some(v=>v.shape.ability.value===s.ability);
export function openSpellHealing(c:CharacterRecord,combat:CombatState,cast:SpellCastRecord){
 const definitions:Record<string,{count:number;sides:4|8;level:number;maxTargets:number}>={'cure-wounds':{count:1,sides:8,level:1,maxTargets:1},'healing-word':{count:1,sides:4,level:1,maxTargets:1},'mass-cure-wounds':{count:3,sides:8,level:5,maxTargets:6},'mass-healing-word':{count:1,sides:4,level:3,maxTargets:6}};
 const definition=definitions[cast.spellId];if(!definition)return;
 const ability=cast.glyphRelease?.caster.castingAbility ?? spellCastingSaveDC(c,cast.castingClass)?.castingAbility;
 if(!ability)throw new CharacterRuntimeError('Choose a healing spellcasting source');
 const sessions=combat.classState.sorcerer.healing;
 if(sessions.length>=40)throw new CharacterRuntimeError('Close older healing spell records first');
 const boundTarget = glyphCreature(cast);
 sessions.unshift({sharedDice:false,maxTargets:boundTarget ? 1 : definition.maxTargets,cast:structuredClone(cast),count:definition.count+cast.castLevel-definition.level,sides:definition.sides,bonus:cast.glyphRelease?.caster.modifier ?? combatAbilityModifier(c,ability),targets:(boundTarget ? [boundTarget] : cast.twinTargets??(definition.maxTargets>1?[]:[''])).map(name=>({name,roll:null}))});
}
export function resolveSpellHealing(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof schema>,id:string,die:(sides:number)=>number){
 const s=schema.parse(input),sessions=combat.classState.sorcerer.healing,session=sessions.find(r=>r.cast.id===s.castId);
 if(!session)throw new CharacterRuntimeError('Choose a saved healing spell');
 let runtime=current;
 if(s.ability==='close-spell-healing'){combat.classState.sorcerer.healing=sessions.filter(r=>r!==session);return {runtime,name:'治疗记录',nameEn:'Spell healing',summary:'已关闭治疗记录；不返还资源',summaryEn:'Closed healing record; no resources refunded'};}
 if(s.ability==='choose-healing-targets'){
  if(session.maxTargets<2||session.targets.length||s.targets.length>session.maxTargets||new Set(s.targets.map(t=>t.toLocaleLowerCase())).size!==s.targets.length)throw new CharacterRuntimeError('Choose distinct targets once for this group healing spell');
  session.targets=s.targets.map(name=>({name,roll:null}));session.sharedDice=s.sharedDice;
  return {runtime,name:'治疗目标',nameEn:'Healing targets',summary:`已记录 ${s.targets.length} 个治疗目标`,summaryEn:`Recorded ${s.targets.length} healing targets`};
 }
 const target=session.targets[s.index];if(!target)throw new CharacterRuntimeError('Choose this healing spell target');
 const before=target.roll;
 if(s.ability==='roll-spell-healing'){
  if(session.sharedDice&&s.index!==0)throw new CharacterRuntimeError('Roll the shared healing dice once from the first target');
  if(before||target.name&&target.name!==s.target)throw new CharacterRuntimeError('Keep the saved healing target and roll');
  const values=s.rolls??Array.from({length:session.count},()=>die(session.sides));
  if(values.length!==session.count||values.some(v=>!Number.isInteger(v)||v<1||v>session.sides))throw new CharacterRuntimeError('Enter the original healing dice');
  target.name=s.target;target.roll={id,turn:combat.classState.turn,windowOpen:true,rerolled:[],original:[...values],values:[...values],total:Math.max(0,values.reduce((a,b)=>a+b,session.bonus)),manual:!!s.rolls,empowered:false,applied:false};
 }else{
  if(!before||before.id!==s.rollId||before.applied)throw new CharacterRuntimeError('Choose the unresolved healing result');
  if(s.ability==='apply-spell-healing')before.applied=true;
  else{
   if(session.sharedDice&&(s.index!==0||session.targets.some(t=>t.roll?.applied)))throw new CharacterRuntimeError('The shared healing roll is locked or belongs to the first target');
   if(!ownsEmpoweredHealing(c)||cannotAct(c,combat)||current.currentHp<=0||before.empowered||!before.windowOpen||before.turn!==combat.classState.turn||combat.classState.sorcerer.healingUsedTurn===combat.classState.turn)throw new CharacterRuntimeError('Empowered Healing requires an unused turn, an immediate healing roll and a conscious Divine Soul');
   if(new Set(s.dice).size!==s.dice.length||s.dice.some(i=>i>=before.values.length))throw new CharacterRuntimeError('Choose each original healing die once');
   const values=s.rolls??s.dice.map(()=>die(session.sides));if(values.length!==s.dice.length||values.some(v=>!Number.isInteger(v)||v<1||v>session.sides))throw new CharacterRuntimeError('Enter each replacement healing die');
   runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:1});
   s.dice.forEach((index,i)=>{before.values[index]=values[i];});before.total=Math.max(0,before.values.reduce((a,b)=>a+b,session.bonus));before.empowered=true;before.rerolled=[...s.dice];before.id=id;before.manual ||= !!s.rolls;combat.classState.sorcerer.healingUsedTurn=combat.classState.turn;
  }
 }
 const roll=target.roll!;
 if(session.sharedDice&&s.ability!=='apply-spell-healing')for(const entry of session.targets)if(entry!==target)entry.roll=structuredClone(roll);
 const record:RollRecord={id,at:new Date().toISOString(),sourceActionId:`spell:${session.cast.spellId}`,spellLevel:session.cast.castLevel,name:session.cast.name,nameEn:session.cast.nameEn,target:session.sharedDice&&s.ability!=='apply-spell-healing'?session.targets.map(t=>t.name).join(', ').slice(0,100):target.name,kind:'damage',purpose:'healing',mode:'normal',critical:false,manual:roll.manual,formula:`${session.count}d${session.sides}+${session.bonus}`,total:roll.total,rows:[{name:session.cast.name,nameEn:session.cast.nameEn,damageType:'healing',dice:[...roll.values],bonus:session.bonus,total:roll.total}]};
 if(s.ability!=='roll-spell-healing')record.adjustmentOf=s.rollId;
 combat.history=[record,...combat.history].slice(0,20);
 return {runtime,name:'治疗记录',nameEn:'Spell healing',summary:`${target.name}：治疗 ${roll.total}${roll.applied?'，已在目标卡处理':''}`,summaryEn:`${target.name}: healing ${roll.total}${roll.applied?'; applied on target sheet':''}`};
}
