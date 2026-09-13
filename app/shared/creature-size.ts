import type {CharacterRecord} from './character-document.js';
import {readCombatState,type CombatState} from './combat.js';
export const creatureSizes=['Tiny','Small','Medium','Large','Huge','Gargantuan'] as const;
export type CreatureSize=typeof creatureSizes[number];
export function baseCreatureSize(c:CharacterRecord,combat:CombatState=readCombatState(c.combat_state_json)):CreatureSize|null{
 let stored:unknown;try{stored=JSON.parse(c.computed_snapshot_json??'{}').size;}catch{stored=undefined;}
 const raw=(c.life_status!=='dead'?(combat.classState.polymorph?.form.size??combat.classState.druid.shape?.form.size):undefined)??c.derived?.snapshot.size??stored;
 return typeof raw==='string'?creatureSizes.find(size=>size.toLowerCase()===raw.trim().toLowerCase())??null:null;
}
export function effectiveCreatureSize(c:CharacterRecord,combat:CombatState=readCombatState(c.combat_state_json)):CreatureSize|null{
 const size=baseCreatureSize(c,combat);if(!size)return null;
 return creatureSizes[Math.min(creatureSizes.length-1,creatureSizes.indexOf(size)+((combat.classState.sorcerer.surge?.growth?.seconds??0)>0?1:0))];
}
export const sizeCapacityFactor=(size:CreatureSize)=>({Tiny:0.5,Small:1,Medium:1,Large:2,Huge:4,Gargantuan:8}[size]);
export function sizeCapacityRatio(c:CharacterRecord,combat:CombatState=readCombatState(c.combat_state_json)){
 const before=baseCreatureSize(c,combat),after=effectiveCreatureSize(c,combat);return before&&after?sizeCapacityFactor(after)/sizeCapacityFactor(before):1;
}

export function maneuverSizeAllowed(c:CharacterRecord,target:CreatureSize,combat:CombatState=readCombatState(c.combat_state_json)):boolean|null{
 const own=effectiveCreatureSize(c,combat);
 return own?creatureSizes.indexOf(target)<=creatureSizes.indexOf(own)+1:null;
}
export const creatureSizeNames={Tiny:'微型',Small:'小型',Medium:'中型',Large:'大型',Huge:'巨型',Gargantuan:'超巨型'};

export function effectiveCarryingCapacity(c:CharacterRecord,strength:number,capacityMultiplier=1,combat:CombatState=readCombatState(c.combat_state_json)):number|null{
 const size=effectiveCreatureSize(c,combat);
 return size?strength*15*sizeCapacityFactor(size)*capacityMultiplier:null;
}
