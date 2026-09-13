import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SurgeVisualEvidence} from './surge-visibility-state.js';
import {activeSurgeFog,checkSurgeVisualTarget} from './surge-visibility.js';
/** Installed 2014 creature-save targeting clauses; excludes area origins, later
 * effects and alternate unseen targeting (e.g. Psychic Lance by name). */
export const visibleSaveTargetSpells=new Set(`acid-splash animal-friendship bane banishment blight blindness-deafness cause-fear charm-monster charm-person command compelled-duel compulsion crown-of-madness divine-word dominate-beast dominate-monster dominate-person earthbind elemental-bane enemies-abound enervation enthrall feeblemind finger-of-death flesh-to-stone frostbite geas harm hideous-laughter hold-monster hold-person immolation imprisonment infestation irresistible-dance lightning-lure mass-polymorph mass-suggestion mental-prison mind-sliver mind-spike modify-memory negative-energy-flood phantasmal-force phantasmal-killer poison-spray polymorph power-word-pain power-word-stun psychic-scream sacred-flame seeming suggestion tasha-mind-whip toll-the-dead vicious-mockery word-of-radiance`.split(' '));
export const visibleNoSaveTargetSpells=new Set('healing-word heal mass-heal mass-healing-word prayer-of-healing haste magic-missile power-word-kill water-breathing water-walk life-transference'.split(' '));
type Spell={id?:string|number;spell_id?:string};
export const requiresVisibleSaveTargets=(spell:Spell)=>visibleSaveTargetSpells.has(spell.spell_id??(typeof spell.id==='string'?spell.id:''));
export const requiresVisibleSpellTargets=(spell:Spell)=>requiresVisibleSaveTargets(spell)||visibleNoSaveTargetSpells.has(spell.spell_id??(typeof spell.id==='string'?spell.id:''));
export const requiresFogSpellTargets=(spell:Spell,combat:CombatState)=>requiresVisibleSpellTargets(spell)&&activeSurgeFog(combat).length>0;
export function spellVisualTargetAvailable(character:CharacterRecord,combat:CombatState,spell:Spell,target:{name:string;visual?:SurgeVisualEvidence;surgeSight?:{sourceId:string;visual?:SurgeVisualEvidence}}){
 const visual=target.visual??target.surgeSight?.visual;
 if(!visual&&!requiresFogSpellTargets(spell,combat))return true;
 if(!visual||visual.surgeSightSourceId!==target.surgeSight?.sourceId||visual.targetInvisible!==!!target.surgeSight)return false;
 return checkSurgeVisualTarget(character,combat,visual,target.name).visible;
}
