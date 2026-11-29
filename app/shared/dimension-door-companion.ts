import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import {readCombatState,type CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {dimensionDoorCompanionSelection} from './dimension-door-state.js';
import {effectiveCreatureSize,sizeCapacityRatio} from './creature-size.js';
import {localTeleportPlane} from './planar-teleport.js';
import {isAstralPlane} from './surge-astral.js';
export type DimensionDoorCompanionSelection=z.infer<typeof dimensionDoorCompanionSelection>;
const planeKey=(s:string)=>isAstralPlane(s)?'astral':s.trim().toLowerCase();
/** The store supplies the caster; request data never supplies the cast outcome. */
export function prepareDimensionDoorCompanion(target:CharacterRecord,combat:CombatState,source:Pick<CharacterRecord,'id'|'revision'|'combat_state_json'>|undefined,s:DimensionDoorCompanionSelection){
 if(!source||source.id!==s.casterId||source.id===target.id||source.revision!==s.casterRevision)throw new CharacterRuntimeError('Reload the original caster and choose another companion character');
 const sourceCombat=readCombatState(source.combat_state_json),cast=sourceCombat.classState.spellCasts.find(c=>c.id===s.castId),outcome=cast?.dimensionDoor;
 if(!outcome?.companion||!outcome.companionPending||outcome.companionResolution||outcome.casterCharacterId!==source.id)throw new CharacterRuntimeError('This original Dimension Door companion receipt is unavailable or already resolved');
 if(outcome.companion.name.trim().toLowerCase()!==target.name.trim().toLowerCase())throw new CharacterRuntimeError('Choose the companion named in the original cast');
 if(combat.classState.dimensionDoorArrivals?.some(r=>r.casterId===source.id&&r.castId===s.castId))throw new CharacterRuntimeError('This companion has already resolved that Dimension Door cast');
 const known=outcome.plane??outcome.destinationPlane;
 if(known&&planeKey(known)!==planeKey(s.plane))throw new CharacterRuntimeError('The companion must be on the original cast plane');
 localTeleportPlane(combat,s.plane);
 const size=effectiveCreatureSize(target,combat),capacity=target.derived?.snapshot.carryingCapacity;
 if(!size||size!==outcome.companion.size||capacity===undefined||outcome.companion.gearWeight>capacity*sizeCapacityRatio(target,combat))throw new CharacterRuntimeError('Confirm the companion body and carrying capacity at the time of the cast');
 if(!outcome.failed&&s.defense)throw new CharacterRuntimeError('A successful teleport has no failure damage to defend against');
 return {sourceCombat,outcome,plane:known??s.plane};
}

/** Character editing cannot reopen, forge or erase linked teleport receipts. */
export function preserveDimensionDoorEvidence(before:CombatState,edited:CombatState){
 const originals=before.classState.spellCasts.filter(c=>c.dimensionDoor);
 edited.classState.spellCasts=edited.classState.spellCasts.map(c=>{
  const original=originals.find(o=>o.id===c.id);
  if(original)return structuredClone(original);
  delete c.dimensionDoor;return c;
 });
 for(const original of originals)if(!edited.classState.spellCasts.some(c=>c.id===original.id))edited.classState.spellCasts.push(structuredClone(original));
 edited.classState.dimensionDoorArrivals=structuredClone(before.classState.dimensionDoorArrivals);
}
