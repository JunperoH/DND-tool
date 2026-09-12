import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellData} from '../src/engine/types.js';
import {CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import {flightChoice,flightRecord,flightSelections} from './surge-flight-state.js';
import {spellCastRecordSchema} from './spell-cast-state.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import {activeConditions} from './conditions.js';
import {resolveIncomingDamage} from './incoming-damage.js';
export function castSurgeFly(c:CharacterRecord,combat:CombatState,input:z.input<typeof flightChoice>,sourceId:string,id:string,spell:SpellData|null|undefined,die:(n:number)=>number){
 const s=flightChoice.parse(input);
 if(!spell||spell.id!=='fly'||spell.level!==3)throw new CharacterRuntimeError('The Fly rule is unavailable');
 if(s.candidates.filter(t=>t.self).length!==1||s.candidates.some(t=>t.self&&t.feet!==0)||new Set(s.candidates.map(t=>t.name.toLowerCase())).size!==s.candidates.length)throw new CharacterRuntimeError('Include every candidate once, including yourself at zero feet');
 if(s.targetRoll!==undefined&&s.targetRoll>s.candidates.length)throw new CharacterRuntimeError('The target roll must index the full candidate list');
 const state=combat.classState.sorcerer.surge??={records:[]},records=state.flights??[],pending=records.filter(r=>r.seconds>0||!r.applied||(r.affected&&!r.landing));
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve existing Fly records before selecting another random target');
 const candidates=s.candidates.map(t=>({...t,name:t.self?c.name:t.name}));
 if(new Set(candidates.map(t=>t.name.toLowerCase())).size!==candidates.length)throw new CharacterRuntimeError('Candidate names must remain unique after identifying yourself');
 const targetRoll=s.targetRoll??die(candidates.length),target=candidates[targetRoll-1];
 if(!target)throw new CharacterRuntimeError('Invalid random target roll');
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const cast=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId:'fly',name:spell.name_zh||spell.name_en,nameEn:spell.name_en,surgeCasting:{sourceId,center:'chosen-targets'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:3,castLevel:3,pool:null,metamagic:null,sorceryPoints:0,original:properties,effective:{...properties,castingTime:'Wild Magic Surge',range:'60 feet (random creature)',duration:'10 minutes',concentration:false}});
 state.flights=[flightRecord.parse({cast,candidates,targetRoll,seconds:target.willing?600:0,affected:target.willing,applied:target.self||!target.willing}),...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 combat.classState.spellCasts=[cast,...combat.classState.spellCasts].slice(0,20);endSurgeInvisibility(combat,'spell');
 return {summary:`浪涌飞行术：随机${targetRoll}/${candidates.length}，${target.name}；${target.willing?'飞行60尺，10分钟，无需专注':'目标不愿意，法术未生效，不重选目标'}`,summaryEn:`Surge Fly: random ${targetRoll}/${candidates.length}, ${target.name}; ${target.willing?'fly 60 ft for 10 minutes without concentration':'unwilling target; no effect and no reroll'}`};
}
export function surgeFlightSpeed(c:CharacterRecord,combat:CombatState){
 if(!combat.classState.sorcerer.surge?.flights?.some(r=>r.seconds>0&&r.affected&&r.candidates[r.targetRoll-1]?.self))return null;
 const conditions=activeConditions(c,combat);
 return (['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(k=>conditions.has(k))?0:60;
}
export function resolveSurgeFlight(c:CharacterRecord,combat:CombatState,s:z.input<typeof flightSelections[number]>,runtime:CharacterRuntimeState,id:string,die:(n:number)=>number){
 const r=combat.classState.sorcerer.surge?.flights?.find(r=>r.cast.id===s.castId),target=r?.candidates[r.targetRoll-1];
 if(!r||!target||!r.affected)throw new CharacterRuntimeError('Choose an affected Fly target');
 if(s.ability==='wild-surge-flight-applied'){
  if(r.applied)throw new CharacterRuntimeError('The target effect is already recorded');r.applied=true;
  return {runtime,summary:`${target.name}的飞行效果已记录`,summaryEn:`Fly effect recorded for ${target.name}`};
 }
 if(s.ability==='wild-surge-flight-dispelled'){
  if(r.seconds===0)throw new CharacterRuntimeError('This Fly effect has ended');r.seconds=0;r.ended='dispelled';
  return {runtime,summary:'飞行术已驱散；仍在空中须结算落地',summaryEn:'Fly dispelled; resolve landing if still aloft'};
 }
 if(r.seconds>0||r.landing)throw new CharacterRuntimeError('Resolve landing once after Fly ends');
 if(target.self&&s.outcome==='fall'&&combat.classState.sorcerer.surge?.flights?.some(other=>other!==r&&other.seconds>0&&other.affected&&other.candidates[other.targetRoll-1]?.self))throw new CharacterRuntimeError('Another active Fly effect still holds you aloft; record support instead');
 if(target.self&&s.outcome==='fall'&&combat.classState.sorcerer.surge?.aerial?.some(other=>other.affected&&(other.seconds>0||!other.settled)))throw new CharacterRuntimeError('Levitate still supports you or lowers you gently; record support instead');
 if(s.outcome!=='fall'&&(s.distance||s.rolls?.length||s.slowFall))throw new CharacterRuntimeError('Only an actual fall uses falling dice or Slow Fall');
 let damage=0;const distance=s.distance??0,count=s.outcome==='fall'?Math.min(20,Math.floor(distance/10)):0;
 if(s.rolls&&s.rolls.length!==count)throw new CharacterRuntimeError('Use one d6 per 10 feet fallen, maximum 20d6');
 const dice=target.self&&s.outcome==='fall'?(s.rolls??Array.from({length:count},()=>die(6))):[];
 if(!target.self&&(s.rolls||s.slowFall))throw new CharacterRuntimeError('Resolve other creatures on their own sheets and record the outcome');
 if(target.self&&count>0){
  if(combat.selfEffects.length>=40&&!activeConditions(c,combat).has('prone'))throw new CharacterRuntimeError('Make room to record a possible prone condition');
  const hit=resolveIncomingDamage(c,runtime,combat,{ability:'receive-damage',amount:dice.reduce((a,b)=>a+b,0),damageType:'bludgeoning',mitigation:s.slowFall?{kind:'slow-fall',falling:true}:undefined},id,die);runtime=hit.runtime;damage=hit.amount;
  if(damage>0&&!activeConditions(c,combat).has('prone')&&!(runtime.wildShape&&combat.classState.druid.shape?.form.conditionImmunities.includes('prone')))combat.selfEffects.push({id:`fly-fall:${id}`,name:'飞行术结束后坠落倒地',nameEn:'Prone after falling when Fly ended',kind:'other',fromSpell:false,conditions:['prone'],expiry:null});
 }
 r.landing={id,outcome:s.outcome,note:s.note,distance,dice:target.self?dice:[],damage};r.applied=true;
 return {runtime,summary:`${target.name}落地结算：${s.note}${target.self?`；实际伤害${damage}`:''}`,summaryEn:`${target.name} landing resolved: ${s.note}${target.self?`; ${damage} damage applied`:''}`};
}
