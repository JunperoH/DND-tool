import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {isAstralPlane} from './surge-astral.js';
import {recordAerialLocation} from './surge-aerial-state.js';
export function localTeleportPlane(combat:CombatState,destinationPlane?:string){
 const position=combat.classState.sorcerer.surge?.planarPosition;
 if(!position)return undefined;
 if(!destinationPlane?.trim())throw new CharacterRuntimeError('Confirm the destination plane for this local teleport');
 const key=(p:string)=>isAstralPlane(p)?'astral':p.trim().toLowerCase();
 if(key(position.plane)!==key(destinationPlane))throw new CharacterRuntimeError('This teleport cannot cross planes');
 return position.plane;
}
/** Local teleportation changes the current location, never an Astral return anchor. */
export function recordLocalTeleport(combat:CombatState,to:string,eventId:string,destinationPlane?:string){
 const plane=localTeleportPlane(combat,destinationPlane),surge=combat.classState.sorcerer.surge;
 if(plane&&surge)surge.planarPosition={plane,location:to,eventId,reason:'local-teleport'};
 recordAerialLocation(combat,to);
 return plane;
}
