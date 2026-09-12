import {bardCombatStats} from './bard-weapons.js';
import {projectDruidCharacter} from './druid-view.js';
import type {z} from 'zod';
import type {CombatState} from './combat.js';
import type {CharacterRecord} from './character-document.js';
import type {SpellData} from '../src/engine/types.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {spellCastRecordSchema} from './spell-cast-state.js';
import {levitateChoice,aerialRecord,aerialSelections} from './surge-aerial-state.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import {activeConditions} from './conditions.js';
import {selfConfusionMovementIssue} from './self-confusion.js';

export function castSurgeLevitate(combat:CombatState,sourceId:string,id:string,spell:SpellData|null|undefined,input:z.input<typeof levitateChoice>){
 const s=levitateChoice.parse(input);
 if(!spell||spell.id!=='levitate'||spell.level!==2)throw new CharacterRuntimeError('The Levitate rule is unavailable');
 const state=combat.classState.sorcerer.surge??={records:[]},records=state.aerial??[],pending=records.filter(r=>r.seconds>0||(r.affected&&!r.settled));
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve existing aerial effects and landings first');
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const cast=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId:spell.id,name:spell.name_zh||spell.name_en,nameEn:spell.name_en,surgeCasting:{sourceId,center:'self'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:2,castLevel:2,pool:null,metamagic:null,sorceryPoints:0,original:properties,effective:{...properties,castingTime:'Wild Magic Surge',range:'Self',duration:'10 minutes',concentration:false}});
 const affected=s.weight<=500;
 state.aerial=[aerialRecord.parse({cast,seconds:affected?600:0,location:s.location,weight:s.weight,affected,heightChange:affected?s.rise:0,moves:[]}),...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 combat.classState.spellCasts=[cast,...combat.classState.spellCasts].slice(0,20);endSurgeInvisibility(combat,'spell');
 return {summary:affected?`浪涌：自身浮空术，上升${s.rise}尺，持续10分钟，无需专注`:'浪涌：已施放浮空术，但目标重量超过500磅，无法浮空',summaryEn:affected?`Surge: Levitate on self, rise ${s.rise} ft for 10 minutes without concentration`:'Surge: Levitate cast, but target exceeds 500 lb and cannot levitate'};
}
export function advanceAerialTime(combat:CombatState,seconds:number){
 for(const r of combat.classState.sorcerer.surge?.aerial??[]){if(r.seconds<=0)continue;r.seconds=Math.max(0,r.seconds-seconds);if(r.seconds===0)r.ended='expired';}
}
export function resolveAerial(c:CharacterRecord,combat:CombatState,s:z.input<typeof aerialSelections[number]>,id:string){
 const r=combat.classState.sorcerer.surge?.aerial?.find(r=>r.cast.id===s.castId);
 if(!r||!r.affected)throw new CharacterRuntimeError('Choose an existing aerial spell effect');
 if(s.ability==='wild-surge-aerial-settled'){
  if(r.seconds>0||r.settled)throw new CharacterRuntimeError('Record the gentle landing after Levitate ends');
  r.settled={id,location:s.location};r.location=s.location;
  return {summary:`浮空术结束后已缓缓落地：${s.location}`,summaryEn:`Gently reached the ground after Levitate ended: ${s.location}`};
 }
 if(r.seconds<=0)throw new CharacterRuntimeError('This aerial spell has ended');
 if(s.ability==='wild-surge-aerial-dispelled'){
  r.seconds=0;r.ended='dispelled';return {summary:'浮空术已被驱散；仍在空中则缓缓落地',summaryEn:'Levitate dispelled; gently float to the ground if still aloft'};
 }
 const conditions=activeConditions(c,combat),confusion=selfConfusionMovementIssue(combat);
 if(!combat.classState.ownTurn||confusion||(['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(k=>conditions.has(k)))throw new CharacterRuntimeError(confusion??'You must be able to move on your own turn');
 const moves=(combat.classState.sorcerer.surge?.aerial??[]).flatMap(r=>r.moves).filter(m=>m.turn===combat.classState.turn);
 const spent=moves.reduce((n,m)=>n+(m.cost??Math.abs(m.delta)),0),budget=bardCombatStats(projectDruidCharacter(c),combat).speed;
 const used=moves.reduce((n,m)=>n+Math.abs(m.delta),0);
 if(s.ability==='wild-surge-levitate-support'){
  const climb=combat.classState.druid.shape?.form.speeds.climb??0,cost=s.feet*(climb>0?1:2),supportBudget=climb>0?Math.max(budget??0,climb):budget;
  if(supportBudget===null||spent+cost>supportBudget||r.moves.length>=100)throw new CharacterRuntimeError('Include climbing cost and available movement for supported Levitate movement');
  r.moves.push({id,turn:combat.classState.turn,mode:'support',feet:s.feet,cost,delta:0,location:s.location});r.location=s.location;
  return {summary:`借助固定表面移动${s.feet}尺，消耗${cost}尺移动至${s.location}`,summaryEn:`Moved ${s.feet} ft against fixed support, spending ${cost} ft movement to ${s.location}`};
 }
 if(budget===null||spent+Math.abs(s.delta)>budget||s.delta===0||used+Math.abs(s.delta)>20||r.moves.length>=100)throw new CharacterRuntimeError('Change altitude by at most 20 ft on your turn');
 r.moves.push({id,turn:combat.classState.turn,mode:'vertical',cost:Math.abs(s.delta),delta:s.delta,location:s.location});r.heightChange+=s.delta;r.location=s.location;
 return {summary:`浮空移动${s.delta}尺至${s.location}，本回合已使用${used+Math.abs(s.delta)}/20尺升降`,summaryEn:`Levitate ${s.delta} ft to ${s.location}; ${used+Math.abs(s.delta)}/20 ft altitude change used this turn`};
}
