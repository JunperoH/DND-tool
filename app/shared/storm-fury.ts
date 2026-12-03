import type {CharacterRecord} from './character-document.js';
import type {CharacterRuntimeState} from './character-runtime.js';
import {CharacterRuntimeError} from './character-runtime.js';
import type {CombatState} from './combat.js';
import {spendReaction} from './incoming-damage.js';
import {classLevel} from './combat-character.js';
import {activeConditions} from './conditions.js';
import {spellCastingSaveDC} from './spell-save-rules.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {furySchema,type FurySelection} from './storm-fury-state.js';
export function resolveStormFury(character:CharacterRecord,runtime:CharacterRuntimeState,combat:CombatState,input:FurySelection,id:string,die:(n:number)=>number,tabletop=false){
 const s=furySchema.parse(input),records=combat.classState.sorcerer.stormFury??=[];
 let summary:string,summaryEn:string;
 if(s.ability==='storm-fury'){
  if(!ownsSorcererOriginFeature(character,'storm-sorcery',14,'storm-sorcery--storm-fury--lvl14'))throw new CharacterRuntimeError('Storm Fury requires Storm Sorcery level 14');
  if(activeConditions(character,combat).has('charmed')&&!s.targetNotCharmer)throw new CharacterRuntimeError('Confirm the attacker is not charming you');
  const pending=records.filter(r=>tabletop?!r.save:!r.applied);
  if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending Storm Fury saves first');
  spendReaction(character,runtime,combat);
  const base=classLevel(character,'sorcerer'),damage=s.immune?0:(s.resistant?Math.floor(base/2):base)*(s.vulnerable?2:1),dc=spellCastingSaveDC(character,'sorcerer')!.dc;
  combat.classState.sorcerer.stormFury=[{id,at:new Date().toISOString(),attacker:s.attacker,base,damage,dc,resistant:s.resistant,immune:s.immune,vulnerable:s.vulnerable,save:null,applied:false},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
  summary=`反应：对近战命中你的${s.attacker}造成${damage}闪电伤害；力量豁免DC ${dc}`;summaryEn=`Reaction: ${s.attacker}, who hit you in melee, takes ${damage} lightning damage; Strength save DC ${dc}`;
 }else{
  const r=records.find(r=>r.id===s.id);if(!r||r.applied)throw new CharacterRuntimeError('This Storm Fury record is unavailable');
  if(s.ability==='storm-fury-applied'){
   if(!r.save)throw new CharacterRuntimeError('Resolve the Strength save first');r.applied=true;summary=`已向${r.attacker}落实伤害与推离`;summaryEn=`Damage and push applied to ${r.attacker}`;
  }else{
   if(r.save)throw new CharacterRuntimeError('This Strength save was already resolved');
   const mode=s.advantage===s.disadvantage?'normal':s.advantage?'advantage':'disadvantage',count=mode==='normal'?1:2;
   if(s.rolls&&s.rolls.length!==count)throw new CharacterRuntimeError(`Enter ${count} d20`);
   const dice=s.rolls??Array.from({length:count},()=>die(20)),total=(mode==='advantage'?Math.max(...dice):Math.min(...dice))+s.bonus,passed=total>=r.dc;
   r.save={dice,mode,bonus:s.bonus,total,passed,feet:passed?0:s.feet,manual:!!s.rolls};
   summary=`${r.attacker}力量豁免${total} / DC ${r.dc}；${passed?'成功，不推离':`失败，直线远离你${s.feet}尺`}；闪电伤害仍为${r.damage}`;summaryEn=`${r.attacker}: Strength ${total} / DC ${r.dc}; ${passed?'passed, no push':`failed, pushed ${s.feet} ft straight away from you`}; lightning damage remains ${r.damage}`;
  }
 }
 return {name:'暴风狂怒',nameEn:'Storm Fury',summary,summaryEn};
}
