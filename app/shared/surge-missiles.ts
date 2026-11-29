import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {requireBombardmentAvailable} from './spell-bombardment.js';
import {z} from 'zod';
import { glyphCreature } from './spell-glyph-state.js';
import type {SpellRollSession} from './spell-roll-state.js';
import {CharacterRuntimeError} from './character-runtime.js';
const target=z.object({name:z.string().trim().min(1).max(100),darts:z.number().int().min(1).max(11)});
export const surgeMissileSelections=[
 z.object({ability:z.literal('surge-missile-bombardment'),castId:z.string().uuid(),damageId:z.string().uuid(),expectedDamageRevision:z.number().int().min(1),roll:z.number().int().min(1).max(4).optional()}),
 z.object({ability:z.literal('surge-missile-roll'),castId:z.string().uuid(),targets:z.array(target).min(1).max(11),targetsVisibleInRange:z.literal(true),roll:z.number().int().min(1).max(4).optional()}),
 z.object({ability:z.literal('surge-missile-applied'),expectedDamageRevision:z.number().int().min(1).default(1),castId:z.string().uuid(),damageId:z.string().uuid(),index:z.number().int().min(0).max(10),finalDamage:z.number().int().min(0).max(100000),targetRulesConfirmed:z.literal(true)}),
] as const;
export const surgeMissileState=z.object({revision:z.number().int().min(1).default(1),rolledTurn:z.number().int().optional(),bombardment:z.object({id:z.string().uuid(),roll:z.number().int().min(1).max(4)}).optional(),id:z.string().uuid(),at:z.string().datetime(),roll:z.number().int().min(1).max(4),maximized:z.boolean(),manual:z.boolean(),perDart:z.number().int().min(2),targets:z.array(target.extend({base:z.number().int().min(0),finalDamage:z.number().int().min(0).nullable(),applied:z.boolean()})).min(1).max(11)});
export type SurgeMissileSelection=z.input<typeof surgeMissileSelections[number]>;
export const isSurgeMissile=(session:SpellRollSession)=>session.cast.spellId==='magic-missile'&&!!session.cast.surgeCasting;
export const magicMissileDarts=(session:SpellRollSession)=>session.cast.castLevel+2;
export const hasMissileAllocation=(session:SpellRollSession)=>session.cast.spellId==='magic-missile' &&
 (isSurgeMissile(session) || !!session.surgeMissiles || (!session.cast.preset && !session.instances.some(instance=>instance.damage)));
export function resolveSurgeMissiles(c:CharacterRecord,combat:CombatState,session:SpellRollSession,input:SurgeMissileSelection,id:string,die:(n:number)=>number){
 if(!hasMissileAllocation(session)||session.cast.castLevel<1||(isSurgeMissile(session)&&session.cast.castLevel!==5))throw new CharacterRuntimeError('Missile allocation is unavailable for this casting');
 if(input.ability==='surge-missile-roll'){
  if(session.surgeMissiles||session.instances.some(i=>i.damage))throw new CharacterRuntimeError('The missiles for this casting were already resolved');
  const darts = magicMissileDarts(session);
  const target = glyphCreature(session.cast);
  if (target && (input.targets.length !== 1 || input.targets[0].name !== target)) throw new CharacterRuntimeError('Aim every stored missile at the creature that triggered the glyph');
  if(input.targets.reduce((n,t)=>n+t.darts,0)!==darts)throw new CharacterRuntimeError(`Allocate exactly ${darts===7?'seven':darts} missiles before rolling`);
  if(new Set(input.targets.map(t=>t.name.toLowerCase())).size!==input.targets.length)throw new CharacterRuntimeError('Combine missiles aimed at the same target');
  const maximized=!!session.cast.surgeDamageId;
  if(maximized&&input.roll!==undefined)throw new CharacterRuntimeError('Maximized missiles do not roll a damage die');
  const roll=maximized?4:input.roll??die(4),perDart=roll+1;
  session.surgeMissiles={revision:1,rolledTurn:combat.classState.turn,id,at:new Date().toISOString(),roll,perDart,maximized,manual:input.roll!==undefined,targets:input.targets.map(t=>({...t,base:t.darts*perDart,finalDamage:null,applied:false}))};
  return {summary:`${darts} 枚魔法飞弹：每枚 ${perDart} 力场伤害`,summaryEn:`${darts} Magic Missiles: ${perDart} force damage per dart`};
 }
 const result=session.surgeMissiles;
 if(!result||result.id!==input.damageId||result.revision!==input.expectedDamageRevision)throw new CharacterRuntimeError('Refresh the current missile damage result');
 if(input.ability==='surge-missile-bombardment'){
  requireBombardmentAvailable(c,combat,{applied:result.targets.some(t=>t.applied),locked:false,bombardment:result.bombardment,rolledTurn:result.rolledTurn});
  if(result.maximized||result.roll!==4)throw new CharacterRuntimeError('Spell Bombardment requires a naturally rolled maximum d4');
  const value=input.roll??die(4);if(!Number.isInteger(value)||value<1||value>4)throw new CharacterRuntimeError('Enter a valid additional d4 result');
  result.bombardment={id,roll:value};result.perDart+=value;result.revision++;result.manual||=input.roll!==undefined;
  for(const target of result.targets)target.base=target.darts*result.perDart;
  combat.classState.sorcerer.bombardmentTurn=combat.classState.turn;
  return {summary:`法术轰击追加1d4=${value}；共享伤害每枚${result.perDart}，本回合已使用`,summaryEn:`Spell Bombardment adds 1d4=${value}; shared damage ${result.perDart} per dart, used this turn`};
 }
 const t=result.targets[input.index];
 if(!result||result.id!==input.damageId||!t||t.applied)throw new CharacterRuntimeError('This missile target result is unavailable');
 t.finalDamage=input.finalDamage;t.applied=true;
 return {summary:`${t.name}：${t.darts}枚飞弹，目标卡已落实${t.finalDamage}伤害`,summaryEn:`${t.name}: ${t.darts} darts, applied ${t.finalDamage} damage on target sheet`};
}
