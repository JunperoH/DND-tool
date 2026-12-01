import {inspectCombatState} from './combat.js';
import {psionicAssignments} from './psionic-learning.js';
import type {CharacterRecord} from './character-document.js';
import {classLevel} from './combat-character.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
export const PSIONIC_SPELLS = 'aberrant-mind--psionic-spells--lvl1';
import {psionicSpellTable} from './psionic-spell-table.js';
export {psionicSpellTable,isPsionicReplacement} from './psionic-spell-table.js';
export const hasPsionicSpells=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'aberrant-mind',1,PSIONIC_SPELLS);
export const defaultPsionicSpells=(level:number)=>psionicSpellTable.filter(s=>s.at<=level);
export const activePsionicSpells=(c:CharacterRecord)=>psionicAssignments(inspectCombatState(c.combat_state_json).classState.sorcerer.psionic).filter(s=>s.at<=classLevel(c,'sorcerer'));
/** Derive feature grants from the persistent replacement history. */
export function grantPsionicSpells(c:CharacterRecord){
 const active=hasPsionicSpells(c)?activePsionicSpells(c):[];
 c.spells=c.spells.filter(s=>s.grant_owner_id!==PSIONIC_SPELLS||active.some(a=>a.current===s.spell_id));
 for(const row of active){
  if(c.spells.some(s=>s.spell_id===row.current))continue;
  c.spells.push({spell_id:row.current,is_prepared:0,is_always_prepared:0,casting_origin:'feature',spellcasting_source:'sorcerer',grant_owner_type:'class_feature',grant_owner_id:PSIONIC_SPELLS});
 }
}

export const isPsionicSpell=(c:CharacterRecord,id:string)=>hasPsionicSpells(c)&&activePsionicSpells(c).some(s=>s.current===id);
