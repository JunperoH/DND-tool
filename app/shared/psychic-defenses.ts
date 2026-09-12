import type {CharacterRecord} from './character-document.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
export type MentalEffect='charmed'|'frightened';
export const hasPsychicDefenses=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'aberrant-mind',6,'aberrant-mind--psychic-defenses--lvl6');
export const psychicSaveAdvantage=(c:CharacterRecord,effect?:MentalEffect)=>!!effect&&hasPsychicDefenses(c);
