import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {isAstralPlane} from './surge-astral.js';
import {recordAerialLocation} from './surge-aerial-state.js';
/** Local teleportation changes the current location, never an Astral return anchor. */
export function recordLocalTeleport(combat:CombatState,to:string,eventId:string,destinationPlane?:string){
 const surge=combat.classState.sorcerer.surge,position=surge?.planarPosition;
 if(position){
  if(!destinationPlane?.trim())throw new CharacterRuntimeError('Confirm the destination plane for this local teleport');
  const key=(p:string)=>isAstralPlane(p)?'astral':p.trim().toLowerCase();
  if(key(position.plane)!==key(destinationPlane))throw new CharacterRuntimeError('This teleport cannot cross planes');
  surge!.planarPosition={plane:position.plane,location:to,eventId,reason:'local-teleport'};
 }
 recordAerialLocation(combat,to);
 return position?.plane;
}
