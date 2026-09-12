import type {CharacterRecord} from './character-document.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
export const EYES_OF_THE_DARK = 'shadow-magic--eyes-of-the-dark--lvl1';
export const SHADOW_DARKVISION = 'shadow-darkvision-120';
/** This sense alone does not see through magical darkness. */
export function shadowVisions(character:CharacterRecord, visions:readonly string[]):string[]{
 const other=visions.filter(id=>id!==SHADOW_DARKVISION);
 return ownsSorcererOriginFeature(character,'shadow-magic',1,EYES_OF_THE_DARK)
  ? [...new Set([...other,SHADOW_DARKVISION])] : [...other];
}

export const hasShadowDarkness = (character:CharacterRecord) => ownsSorcererOriginFeature(character,'shadow-magic',3,EYES_OF_THE_DARK);
/** A fixed bonus spell is derived, so old characters and level changes get the same grant. */
export function grantShadowDarkness(character:CharacterRecord){
 if(hasShadowDarkness(character)&&!character.spells.some(s=>s.spell_id==='darkness'))character.spells.push({spell_id:'darkness',is_prepared:0,is_always_prepared:0,casting_origin:'feature',spellcasting_source:'sorcerer',grant_owner_type:'class_feature',grant_owner_id:EYES_OF_THE_DARK});
}
