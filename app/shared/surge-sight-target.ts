import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SurgeVisualEvidence} from './surge-visibility-state.js';
import {surgeSightAvailable} from './surge-sight.js';
import {activeSurgeFog,checkSurgeVisualTarget} from './surge-visibility.js';
/** Explicit use of 03 sight for an invisible spell target, before casting costs. */
export function surgeSightTargetAvailable(character:CharacterRecord,combat:CombatState,choice:{sourceId:string;visual?:SurgeVisualEvidence},target:string){
 if(!surgeSightAvailable(character,combat,choice.sourceId))return false;
 if(!choice.visual&&!activeSurgeFog(combat).length)return true;
 return !!choice.visual&&choice.visual.targetInvisible&&choice.visual.surgeSightSourceId===choice.sourceId&&checkSurgeVisualTarget(character,combat,choice.visual,target).visible;
}
