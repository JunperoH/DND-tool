import {inspectCombatState} from './combat.js';
import {psionicAssignments,type BonusSpellRules} from './psionic-learning.js';
import type {CharacterRecord} from './character-document.js';
import {classLevel} from './combat-character.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
export const CLOCKWORK_MAGIC='clockwork-soul--clockwork-magic--lvl1';
export const clockworkSpellTable=[{at:1,level:1,spell:'alarm'},{at:1,level:1,spell:'protection-from-evil-and-good'},{at:3,level:2,spell:'aid'},{at:3,level:2,spell:'lesser-restoration'},{at:5,level:3,spell:'dispel-magic'},{at:5,level:3,spell:'protection-from-energy'},{at:7,level:4,spell:'freedom-of-movement'},{at:7,level:4,spell:'summon-construct'},{at:9,level:5,spell:'greater-restoration'},{at:9,level:5,spell:'wall-of-force'}] as const;
export const clockworkSpellRules:BonusSpellRules={table:clockworkSpellTable,eligible:(level,spell)=>spell.level===level&&['abjuration','transmutation'].includes(spell.school)&&spell.classes.some(c=>['sorcerer','warlock','wizard'].includes(c))};
export const hasClockworkMagic=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'clockwork-soul',1,CLOCKWORK_MAGIC);
export const defaultClockworkSpells=(level:number)=>clockworkSpellTable.filter(s=>s.at<=level);
export const activeClockworkSpells=(c:CharacterRecord)=>psionicAssignments(inspectCombatState(c.combat_state_json).classState.sorcerer.clockwork,clockworkSpellTable).filter(s=>s.at<=classLevel(c,'sorcerer'));
export const isClockworkSpell=(c:CharacterRecord,id:string)=>hasClockworkMagic(c)&&activeClockworkSpells(c).some(s=>s.current===id);
export function grantClockworkSpells(c:CharacterRecord){
 const active=hasClockworkMagic(c)?activeClockworkSpells(c):[];
 c.spells=c.spells.filter(s=>s.grant_owner_id!==CLOCKWORK_MAGIC||active.some(a=>a.current===s.spell_id));
 for(const row of active){if(c.spells.some(s=>s.spell_id===row.current))continue;c.spells.push({spell_id:row.current,is_prepared:0,is_always_prepared:0,casting_origin:'feature',spellcasting_source:'sorcerer',grant_owner_type:'class_feature',grant_owner_id:CLOCKWORK_MAGIC});}
}
