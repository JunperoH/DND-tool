import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {activeConditions} from './conditions.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
export function windSoulFlight(character:CharacterRecord,combat:CombatState):number|null{
 if(!ownsSorcererOriginFeature(character,'storm-sorcery',18,'storm-sorcery--wind-soul--lvl18'))return null;
 const conditions=activeConditions(character,combat);
 if((['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(c=>conditions.has(c)))return 0;
 return combat.classState.sorcerer.windSoul?.share?.remaining?30:60;
}
export function advanceWindSoulTime(combat:CombatState,seconds:number){const share=combat.classState.sorcerer.windSoul?.share;if(share)share.remaining=Math.max(0,share.remaining-seconds);}
