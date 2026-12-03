import {recordLocalTeleport} from './planar-teleport.js';
import {actionSourceAvailable,spendActionSource} from './surge-actions.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {activeConditions,cannotAct} from './conditions.js';
import {spellCastingSaveDC} from './spell-save-rules.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import {implosionSchema,type ImplosionSelection} from './warping-implosion-state.js';
export const WARPING_IMPLOSION='aberrant-mind--warping-implosion--lvl18';
export function resolveImplosion(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:ImplosionSelection,id:string,die:(n:number)=>number,tabletop=false){
 const s=implosionSchema.parse(input),state=combat.classState.sorcerer.implosion??={used:false,records:[]};let runtime=current;let summary:string,summaryEn:string;
 if(s.ability==='warping-implosion'){
  if(!ownsSorcererOriginFeature(c,'aberrant-mind',18,WARPING_IMPLOSION)||(!combat.classState.ownTurn&&!s.wildActionId)||cannotAct(c,combat)||current.currentHp<=0)throw new CharacterRuntimeError('Warping Implosion requires Aberrant Mind level 18, your turn and ability to act');
  if(activeConditions(c,combat).has('charmed')&&s.targets.length&&!s.targetNotCharmer)throw new CharacterRuntimeError('Confirm none of the affected creatures is charming you');
  if(new Set(s.targets.map(t=>t.toLowerCase())).size!==s.targets.length)throw new CharacterRuntimeError('List each creature once');
  if(!actionSourceAvailable(combat,s))throw new CharacterRuntimeError('An available action is required');
  const pending=state.records.filter(r=>r.targets.some(t=>tabletop?!t.save:!t.applied));if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending implosion records first');
  if(state.used&&!s.spendPoints)throw new CharacterRuntimeError('Further uses cost 5 sorcery points until a long rest');
  if(!state.used&&s.spendPoints)throw new CharacterRuntimeError('Use the available long-rest use first');
  const points=state.used?5:0;if(points)runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:points});
  const dice=s.rolls??[die(10),die(10),die(10)],base=dice.reduce((a,b)=>a+b,0),dc=spellCastingSaveDC(c,'sorcerer')!.dc;
  const plane=recordLocalTeleport(combat,s.to,id,s.destinationPlane);
  state.used=true;state.records=[{plane,id,at:new Date().toISOString(),from:s.from,to:s.to,feet:s.feet,points,dice,base,dc,targets:s.targets.map(name=>({name,applied:false,save:null}))},...pending,...state.records.filter(r=>!pending.includes(r))].slice(0,40);
  spendActionSource(combat,s,id);
  summary=`动作：从${s.from}传送${s.feet}尺至${s.to}；原处30尺内所有生物力量豁免DC ${dc}，3d10=${base}力场伤害；${points?`${points}术法点`:'使用长休次数'}`;summaryEn=`Action: teleport ${s.feet} ft from ${s.from} to ${s.to}; all creatures within 30 ft of origin make Strength DC ${dc}, 3d10=${base} force damage; ${points?`${points} SP`:'long-rest use'}`;
 }else{
  const record=state.records.find(r=>r.id===s.id),target=record?.targets[s.index];if(!record||!target||target.applied)throw new CharacterRuntimeError('Target record unavailable');
  if(s.ability==='implosion-applied'){if(!target.save)throw new CharacterRuntimeError('Resolve the save first');target.applied=true;summary=`已向${target.name}落实伤害与拉近`;summaryEn=`Damage and pull applied to ${target.name}`;}
  else{
   if(target.save)throw new CharacterRuntimeError('This target save is already resolved');
   if(!s.pullTo||!s.closestUnoccupied)throw new CharacterRuntimeError('Confirm a failed-save landing point before rolling');
   const mode=s.advantage===s.disadvantage?'normal':s.advantage?'advantage':'disadvantage',count=mode==='normal'?1:2;
   if(s.automaticFailure?s.rolls!==undefined:s.rolls&&s.rolls.length!==count)throw new CharacterRuntimeError('Incorrect save dice');
   const dice=s.automaticFailure?[]:s.rolls??Array.from({length:count},()=>die(20)),total=s.automaticFailure?null:(mode==='advantage'?Math.max(...dice):Math.min(...dice))+s.bonus,passed=total!==null&&total>=record.dc;
   if(!passed&&(!s.pullTo||!s.closestUnoccupied))throw new CharacterRuntimeError('Confirm the nearest unoccupied space straight toward the origin');
   const base=passed?Math.floor(record.base/2):record.base,damage=s.immune?0:(s.resistant?Math.floor(base/2):base)*(s.vulnerable?2:1);
   target.save={dice,total,passed,damage,bonus:s.bonus,mode,manual:!!s.rolls,pullTo:passed?'':s.pullTo,immune:s.immune,resistant:s.resistant,vulnerable:s.vulnerable,automaticFailure:s.automaticFailure};
   summary=`${target.name}力量豁免${passed?'成功':'失败'}，${damage}力场伤害${passed?'，不拉近':`，直线拉至${s.pullTo}`}`;summaryEn=`${target.name} ${passed?'passed':'failed'} Strength save; ${damage} force damage${passed?', no pull':`; pulled straight to ${s.pullTo}`}`;
  }
 }
 return {runtime,name:'扭曲爆裂',nameEn:'Warping Implosion',summary,summaryEn};
}
