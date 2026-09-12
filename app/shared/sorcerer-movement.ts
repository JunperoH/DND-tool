import {activeHaste,hasteLethargy} from './haste-state.js';
import {longstriderBonus} from './longstrider-state.js';
import {bardCombatStats} from './bard-weapons.js';
import {projectDruidCharacter} from './druid-view.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { activeConditions } from './conditions.js';
import { OTHERWORLDLY_WINGS, ownsSorcererOriginFeature } from './sorcerer-origin.js';

/** null means no flight granted by this feature; zero means active wings cannot move. */
export function divineFlightSpeed(character: CharacterRecord, combat: CombatState): number | null {
  if (!combat.classState.sorcerer.wings || !ownsSorcererOriginFeature(character, 'divine-soul', 14, OTHERWORLDLY_WINGS)) return null;
  const conditions = activeConditions(character, combat);
  if (conditions.has('incapacitated')) return null;
  if (hasteLethargy(combat) || conditions.has('grappled') || conditions.has('restrained')) return 0;
  return (30 + longstriderBonus(combat)) * (activeHaste(combat) ? 2 : 1);
}

/** Dragon Wings persist until dismissed; immobilizing conditions affect movement, not their existence. */
export function dragonFlightSpeed(character:CharacterRecord,combat:CombatState):number|null{
 if(!combat.classState.sorcerer.dragonWings||!ownsSorcererOriginFeature(character,'draconic',14,'dragon-wings'))return null;
 return bardCombatStats(projectDruidCharacter(character),combat).speed;
}
