import {actionSourceAvailable,spendActionSource} from './surge-actions.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {combatAbilityModifier,combatProficiency} from './combat-character.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {cannotAct} from './conditions.js';
import {setConcentration} from './concentration.js';
import {advanceCombatTime} from './combat-time.js';
import {presenceSchema,type PresenceSelection} from './draconic-presence-state.js';
export function resolvePresence(character:CharacterRecord,runtime:CharacterRuntimeState,combat:CombatState,input:PresenceSelection,id:string,die:(sides:number)=>number){
 const s=presenceSchema.parse(input);
 const state=combat.classState.sorcerer.presence??={aura:null,targets:[]};
 let summary:string,summaryEn:string;
 if(s.ability==='draconic-presence'){
  if(!ownsSorcererOriginFeature(character,'draconic',18,'draconic-presence'))throw new CharacterRuntimeError('Draconic Presence requires Draconic Bloodline sorcerer level 18');
  if((!combat.classState.ownTurn&&!s.wildActionId)||cannotAct(character,combat)||runtime.currentHp<=0)throw new CharacterRuntimeError('Requires your own turn and an available action');
  if(combat.classState.effects.rage)throw new CharacterRuntimeError('Cannot concentrate while raging');
  
  if(!actionSourceAvailable(combat,s))throw new CharacterRuntimeError('The selected action is unavailable');
  if(combat.concentration&&!s.replaceConcentration)throw new CharacterRuntimeError('Confirm replacing current concentration');
  runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:5});
  setConcentration(combat,'draconic-presence',id);
  state.aura={id,mode:s.mode,dc:8+combatProficiency(character)+combatAbilityModifier(character,'cha'),remaining:60,ended:false};
  for(const t of state.targets)t.affectedBy=null;
  spendActionSource(combat,s,id);
  summary=`${s.mode==='awe'?'敬畏':'恐惧'}灵光：60尺，感知DC ${state.aura.dc}，60秒；消耗5术法点`;
  summaryEn=`${s.mode}: 60 ft, DC ${state.aura.dc}, 60 s; 5 sorcery points`;
 }else if(s.ability==='presence-target'){
  if(!state.aura)throw new CharacterRuntimeError('Start an aura before recording targets');
  if(state.targets.length>=100||state.targets.some(t=>t.name.toLocaleLowerCase()===s.name.toLocaleLowerCase()))throw new CharacterRuntimeError('Use the existing target or a distinct name; maximum 100 targets');
  state.targets.push({id,name:s.name,immuneSeconds:0,affectedBy:null,saves:[]});summary=`登记目标：${s.name}`;summaryEn=`Target: ${s.name}`;
 }else if(s.ability==='presence-save'||s.ability==='presence-roll-save'){
  const aura=state.aura,t=state.targets.find(t=>t.id===s.targetId);
  if(!aura||aura.ended||aura.id!==s.auraId||combat.concentrationCastId!==aura.id||!t)throw new CharacterRuntimeError('This aura or target is unavailable');
  if(t.immuneSeconds)throw new CharacterRuntimeError('Target is immune to your aura for the remaining duration');
  if(t.saves.length>=200)throw new CharacterRuntimeError('Target save record limit reached');
  if(s.number!==t.saves.length+1)throw new CharacterRuntimeError('This target save was already recorded; refresh before the next turn');
  let roll:typeof t.saves[number]['roll'];
  let total:number;
  if(s.ability==='presence-roll-save'){
   const mode=s.advantage===s.disadvantage?'normal':s.advantage?'advantage':'disadvantage';
   const count=mode==='normal'?1:2;
   if(s.rolls&&s.rolls.length!==count)throw new CharacterRuntimeError(`This save requires ${count} d20`);
   const dice=s.rolls??Array.from({length:count},()=>die(20));
   if(dice.some(d=>!Number.isInteger(d)||d<1||d>20))throw new CharacterRuntimeError('Invalid d20 result');
   total=(mode==='advantage'?Math.max(...dice):Math.min(...dice))+s.bonus;
   roll={mode,dice,bonus:s.bonus,manualDice:!!s.rolls,note:s.note};
  }else total=s.total;
  const success=total>=aura.dc;
  t.saves.push({id,at:new Date().toISOString(),auraMode:aura.mode,roll,auraId:aura.id,total,dc:aura.dc,success,conditionImmune:s.conditionImmune});
  t.affectedBy=success||s.conditionImmune?null:aura.id;
  if(success)t.immuneSeconds=86400;
  summary=`${t.name}：${total} / DC ${aura.dc}；${success?'成功，免疫24小时':s.conditionImmune?'免疫所选状态':aura.mode==='awe'?'被你魅惑':'因你恐慌'}`;
  if(roll)summary+=`；d20 [${roll.dice.join(', ')}] ${roll.mode==='advantage'?'取高':roll.mode==='disadvantage'?'取低':'普通'}，修正${roll.bonus>=0?'+':''}${roll.bonus}`;
  summaryEn=`${t.name}: ${total} / DC ${aura.dc}; ${success?'success, immune 24 h':s.conditionImmune?'condition immunity':aura.mode==='awe'?'charmed':'frightened'}`;
  if(roll)summaryEn+=`; d20 [${roll.dice.join(', ')}], ${roll.mode}, modifier ${roll.bonus>=0?'+':''}${roll.bonus}`;
 }else if(s.ability==='presence-end'){
  if(!state.aura||state.aura.ended)throw new CharacterRuntimeError('No active aura');
  setConcentration(combat,'');summary='灵光结束';summaryEn='Aura ended';
 }else{
  if(!state.aura&&!state.targets.length)throw new CharacterRuntimeError('No presence records');
  advanceCombatTime(combat,s.seconds);summary=`经过${s.seconds}游戏秒`;summaryEn=`Elapsed ${s.seconds} s`;
 }
 return {runtime,name:'龙族存在',nameEn:'Draconic Presence',summary,summaryEn};
}
