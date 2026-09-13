import type {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {dimensionDoorSceneSelection} from './dimension-door-state.js';
import {isAstralPlane} from './surge-astral.js';
const planeKey=(p:string)=>isAstralPlane(p)?'astral':p.trim().toLowerCase();
/** Derive the scene receipt from the original cast; never accept an editable base damage. */
export function planDimensionDoorScene(combat:CombatState,characterId:number|undefined,input:z.input<typeof dimensionDoorSceneSelection>){
 const s=dimensionDoorSceneSelection.parse(input),cast=combat.classState.spellCasts.find(c=>c.id===s.castId),outcome=cast?.dimensionDoor;
 if(!outcome?.companion||!outcome.companionPending||outcome.companionResolution||outcome.companionSceneResolution||outcome.casterCharacterId!==characterId||!characterId)throw new CharacterRuntimeError('Choose an unresolved companion from this original caster');
 const known=outcome.plane??outcome.destinationPlane;
 if(known&&planeKey(known)!==planeKey(s.plane))throw new CharacterRuntimeError('Use the plane recorded for this cast');
 if(!outcome.failed){if(s.damage)throw new CharacterRuntimeError('A successful teleport has no failure damage');return {outcome,plane:known??s.plane,damage:0,concentration:'none' as const};}
 const d=s.damage;if(!d)throw new CharacterRuntimeError('Record the companion HP and failure damage defenses');
 if((d.reduction||d.resistant||d.vulnerable||d.immune)&&!d.defenseSource)throw new CharacterRuntimeError('Record the source of the companion damage defenses');
 if(d.concentration&&d.hpBefore===0)throw new CharacterRuntimeError('A companion at zero HP cannot maintain concentration');
 let damage=Math.max(0,outcome.forceDamage-d.reduction);if(d.resistant)damage=Math.floor(damage/2);if(d.vulnerable)damage*=2;if(d.immune)damage=0;
 const tempHpAfter=Math.max(0,d.tempHpBefore-damage),hpAfter=Math.max(0,d.hpBefore-Math.max(0,damage-d.tempHpBefore));
 let concentration:'none'|'maintained'|'ended'=d.concentration?'maintained':'none';let concentrationDc:number|undefined;
 if(d.concentration){
  if(hpAfter===0)concentration='ended';
  else if(damage>0){concentrationDc=Math.max(10,Math.floor(damage/2));if(d.concentration.saveTotal===undefined)throw new CharacterRuntimeError('Record the actual concentration save total');concentration=d.concentration.saveTotal>=concentrationDc?'maintained':'ended';}
  if(concentrationDc===undefined&&d.concentration.saveTotal!==undefined)throw new CharacterRuntimeError('No concentration save is made for zero damage or zero HP');
 }
 return {outcome,plane:known??s.plane,damage,hpAfter,tempHpAfter,evidence:d,concentration,concentrationDc};
}
export function resolveDimensionDoorScene(combat:CombatState,characterId:number|undefined,s:z.input<typeof dimensionDoorSceneSelection>,id:string){
 const {outcome,...receipt}=planDimensionDoorScene(combat,characterId,s);
 outcome.companionSceneResolution={...receipt,id,at:new Date().toISOString()};outcome.companionPending=false;
 return {summary:outcome.failed?`${outcome.companion!.name}：任意门失败，${receipt.damage}力场伤害，剩余${receipt.hpAfter}生命／${receipt.tempHpAfter}临时生命；专注${receipt.concentration==='none'?'原本未维持':receipt.concentration==='maintained'?'保持':'结束'}`:`${outcome.companion!.name}已抵达${receipt.plane}的${outcome.to}`,summaryEn:outcome.failed?`${outcome.companion!.name}: Dimension Door failed, ${receipt.damage} force damage, ${receipt.hpAfter} HP / ${receipt.tempHpAfter} temporary HP remaining; concentration ${receipt.concentration}`:`${outcome.companion!.name} arrived at ${outcome.to} on ${receipt.plane}`};
}
