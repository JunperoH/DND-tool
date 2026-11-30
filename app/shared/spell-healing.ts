import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import {readCombatState,type CombatState,type RollRecord} from './combat.js';
import type {SpellCastRecord} from './spell-cast-state.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,availableHitDice,reserveSpellHitDice,type CharacterRuntimeState,type HitDicePools} from './character-runtime.js';
import {spellCastingSaveDC} from './spell-save-rules.js';
import {combatAbilityModifier,parseCombatJson} from './combat-character.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {cannotAct} from './conditions.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import { glyphCreature } from './spell-glyph-state.js';
import { healingHitDieSize, WITHER_AND_BLOOM } from './spell-healing-state.js';
export const EMPOWERED_HEALING='divine-soul--empowered-healing--lvl6';
export const ownsEmpoweredHealing=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'divine-soul',6,EMPOWERED_HEALING);
const common={castId:z.string().uuid(),index:z.number().int().min(0).max(5)},positive=z.number().int().min(1).max(8);
const hitDieTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('self'), pools: z.array(z.string().min(1).max(160)).min(1).max(8) }),
  z.object({ kind: z.literal('other'), name: z.string().trim().min(1).max(100), sides: z.array(healingHitDieSize).min(1).max(8) }),
]);
export type SpellHealingHitDieTarget = z.infer<typeof hitDieTarget>;
export const healingSelections=[
 z.object({ability:z.literal('choose-healing-targets'),castId:z.string().uuid(),targets:z.array(z.string().trim().min(1).max(100)).min(1).max(6),sharedDice:z.boolean(),eligibleTargets:z.literal(true)}),
 z.object({ability:z.literal('roll-spell-healing'),...common,target:z.string().trim().min(1).max(100),eligibleTarget:z.literal(true),rolls:z.array(positive).max(9).optional()}),
 z.object({ability:z.literal('roll-wither-and-bloom-healing'),...common,target:hitDieTarget,eligibleTarget:z.literal(true),
  rolls:z.array(z.number().int().min(1).max(12)).max(8).optional()}),
 z.object({ability:z.literal('empower-spell-healing'),...common,rollId:z.string().uuid(),stillResolving:z.literal(true),dice:z.array(z.number().int().min(0).max(8)).min(1).max(9),rolls:z.array(z.number().int().min(1).max(12)).max(9).optional(),
  allyWithinFiveFeet:z.literal(true).optional()}),
 z.object({ability:z.literal('apply-spell-healing'),...common,rollId:z.string().uuid(),appliedOnTarget:z.literal(true)}),
 z.object({ability:z.literal('close-spell-healing'),castId:z.string().uuid(),resolvedOrCancelled:z.literal(true)}),
] as const;
const schema=z.discriminatedUnion('ability',healingSelections);
export const isHealingSelection=(s:{ability:string}):s is z.input<typeof schema>=>healingSelections.some(v=>v.shape.ability.value===s.ability);

export function spellHealingHitDicePools(c: CharacterRecord, combat = readCombatState(c.combat_state_json)) {
  if (combat.classState.polymorph || c.life_status === 'dead') return [];
  const shape = combat.classState.druid.shape;
  const pools = shape
    ? [{id: `wild-shape:${shape.form.id}`, die: shape.form.hitDice.sides,
      remaining: shape.form.hitDice.count - shape.hitDiceUsed}]
    : availableHitDice(parseCombatJson<HitDicePools>(c.hit_dice_pools_json, {}), c.hit_dice_used);
  return pools.filter(pool => pool.remaining > 0 && healingHitDieSize.safeParse(pool.die).success).map(pool => {
    const cls = c.classes.find(entry => entry.class_id === pool.id);
    return {...pool,
      name: shape?.form.name ?? cls?.class_name_zh ?? cls?.class_name_en ?? pool.id,
      nameEn: shape?.form.nameEn ?? cls?.class_name_en ?? cls?.class_name_zh ?? pool.id,
    };
  });
}

export function openSpellHealing(c:CharacterRecord,combat:CombatState,cast:SpellCastRecord){
 const definitions:Record<string,{count:number;sides:4|8;level:number;maxTargets:number}>={'cure-wounds':{count:1,sides:8,level:1,maxTargets:1},'healing-word':{count:1,sides:4,level:1,maxTargets:1},'mass-cure-wounds':{count:3,sides:8,level:5,maxTargets:6},'mass-healing-word':{count:1,sides:4,level:3,maxTargets:6}};
 const hitDice = cast.spellId === WITHER_AND_BLOOM;
 const definition=hitDice ? {count:1,sides:null,level:2,maxTargets:1} : definitions[cast.spellId];if(!definition)return;
 const ability=cast.glyphRelease?.caster.castingAbility ?? spellCastingSaveDC(c,cast.castingClass)?.castingAbility;
 if(!ability)throw new CharacterRuntimeError('Choose a healing spellcasting source');
 const sessions=combat.classState.sorcerer.healing;
 if(sessions.length>=40)throw new CharacterRuntimeError('Close older healing spell records first');
 const boundTarget = hitDice ? undefined : glyphCreature(cast);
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
 const rolling = s.ability === 'roll-spell-healing' || s.ability === 'roll-wither-and-bloom-healing';
 if(s.ability==='roll-wither-and-bloom-healing'){
  if(session.cast.spellId!==WITHER_AND_BLOOM||session.sides!==null||s.index!==0||before)throw new CharacterRuntimeError('Choose the unresolved Hit Dice treatment for Wither and Bloom');
  const other = s.target.kind === 'other' ? s.target : undefined;
  const chosenPools = s.target.kind === 'self' ? s.target.pools : undefined;
  if((other?.sides.length ?? chosenPools?.length ?? 0)>session.count)throw new CharacterRuntimeError('Too many Hit Dice for the level of this cast');
  const reservation=chosenPools ? reserveSpellHitDice(current,chosenPools) : undefined;
  const sides=z.array(healingHitDieSize).parse(other?.sides ?? reservation?.sides);
  const values=s.rolls??sides.map(size=>die(size));
  if(values.length!==sides.length||values.some((value,i)=>!Number.isInteger(value)||value<1||value>sides[i]))throw new CharacterRuntimeError('Roll the selected types of Hit Dice');
  if(reservation)runtime=reservation.runtime;
  target.name=other?.name ?? c.name;
  target.roll={id,turn:combat.classState.turn,windowOpen:true,rerolled:[],original:[...values],values:[...values],
   total:Math.max(0,values.reduce((total,value)=>total+value,session.bonus)),manual:!!s.rolls,empowered:false,applied:false,
   hitDice:{sides,self:!!reservation,...(chosenPools?{pools:chosenPools,formId:current.wildShape?.formId??null}:{})}};
 }else if(s.ability==='roll-spell-healing'){
  if(session.sides===null)throw new CharacterRuntimeError('Choose the Hit Dice spent by the healing recipient first');
  const sides=session.sides;
  if(session.sharedDice&&s.index!==0)throw new CharacterRuntimeError('Roll the shared healing dice once from the first target');
  if(before||target.name&&target.name!==s.target)throw new CharacterRuntimeError('Keep the saved healing target and roll');
  const values=s.rolls??Array.from({length:session.count},()=>die(sides));
  if(values.length!==session.count||values.some(v=>!Number.isInteger(v)||v<1||v>sides))throw new CharacterRuntimeError('Enter the original healing dice');
  target.name=s.target;target.roll={id,turn:combat.classState.turn,windowOpen:true,rerolled:[],original:[...values],values:[...values],total:Math.max(0,values.reduce((a,b)=>a+b,session.bonus)),manual:!!s.rolls,empowered:false,applied:false};
 }else{
  if(!before||before.id!==s.rollId||before.applied)throw new CharacterRuntimeError('Choose the unresolved healing result');
  if(s.ability==='apply-spell-healing'){
   if(before.hitDice?.self){
    if(current.polymorph||before.hitDice.formId!==(current.wildShape?.formId??null)||current.lifeStatus==='dead')throw new CharacterRuntimeError('Use the same living body that spent these Hit Dice');
    if(before.total>0)runtime=applyCharacterRuntimeAction(current,{type:'heal',amount:before.total});
    before.hitDice.restored=runtime.currentHp-current.currentHp;
   }
   before.applied=true;
  }
  else{
   if(session.sharedDice&&(s.index!==0||session.targets.some(t=>t.roll?.applied)))throw new CharacterRuntimeError('The shared healing roll is locked or belongs to the first target');
   if(!ownsEmpoweredHealing(c)||cannotAct(c,combat)||current.currentHp<=0||before.empowered||!before.windowOpen||before.turn!==combat.classState.turn||combat.classState.sorcerer.healingUsedTurn===combat.classState.turn)throw new CharacterRuntimeError('Empowered Healing requires an unused turn, an immediate healing roll and a conscious Divine Soul');
   if(before.hitDice?.self===false&&!s.allyWithinFiveFeet)throw new CharacterRuntimeError('The ally rolling these Hit Dice must be within 5 feet');
   if(new Set(s.dice).size!==s.dice.length||s.dice.some(i=>i>=before.values.length))throw new CharacterRuntimeError('Choose each original healing die once');
   const sizes=s.dice.map(index=>before.hitDice?.sides[index]??session.sides);
   if(sizes.some(size=>size===null))throw new CharacterRuntimeError('Choose the original healing dice');
   const values=s.rolls??sizes.map(size=>die(size!));
   if(values.length!==s.dice.length||values.some((value,i)=>!Number.isInteger(value)||value<1||value>sizes[i]!))throw new CharacterRuntimeError('Enter each replacement healing die');
   runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:1});
   s.dice.forEach((index,i)=>{before.values[index]=values[i];});before.total=Math.max(0,before.values.reduce((a,b)=>a+b,session.bonus));before.empowered=true;before.rerolled=[...s.dice];before.id=id;before.manual ||= !!s.rolls;combat.classState.sorcerer.healingUsedTurn=combat.classState.turn;
  }
 }
 const roll=target.roll!;
 if(session.sharedDice&&s.ability!=='apply-spell-healing')for(const entry of session.targets)if(entry!==target)entry.roll=structuredClone(roll);
 const formula=roll.hitDice
  ? `${roll.hitDice.sides.map(size=>`d${size}`).join(' + ')} ${session.bonus<0?'−':'+'} ${Math.abs(session.bonus)}`
  : `${session.count}d${session.sides}+${session.bonus}`;
 const record:RollRecord={id,at:new Date().toISOString(),sourceActionId:`spell:${session.cast.spellId}`,spellLevel:session.cast.castLevel,name:session.cast.name,nameEn:session.cast.nameEn,target:session.sharedDice&&s.ability!=='apply-spell-healing'?session.targets.map(t=>t.name).join(', ').slice(0,100):target.name,kind:'damage',purpose:'healing',mode:'normal',critical:false,manual:roll.manual,formula,total:roll.total,rows:[{name:session.cast.name,nameEn:session.cast.nameEn,damageType:'healing',dice:[...roll.values],bonus:session.bonus,total:roll.total}]};
 if(!rolling)record.adjustmentOf=s.rollId;
 combat.history=[record,...combat.history].slice(0,20);
 if(roll.hitDice?.restored!==undefined)return {runtime,name:'治疗记录',nameEn:'Spell healing',
   summary:`${target.name}：实际恢复 ${roll.hitDice.restored} 点生命`,summaryEn:`${target.name}: restored ${roll.hitDice.restored} hit points`};
 return {runtime,name:'治疗记录',nameEn:'Spell healing',summary:`${target.name}：治疗 ${roll.total}${roll.applied?'，已在目标卡处理':''}`,summaryEn:`${target.name}: healing ${roll.total}${roll.applied?'; applied on target sheet':''}`};
}
