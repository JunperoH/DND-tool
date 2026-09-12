import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {activeConditions} from './conditions.js';
export function surgeSightAvailable(character:CharacterRecord,combat:CombatState,sourceId:string){
 const sight=combat.classState.sorcerer.surge?.seeInvisible,conditions=activeConditions(character,combat);
 return !!sight&&sight.sourceId===sourceId&&sight.seconds>0&&!conditions.has('blinded')&&!conditions.has('unconscious');
}
