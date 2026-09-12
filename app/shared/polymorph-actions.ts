import type {CombatState} from './combat.js';
import type {ClassCombatSelection} from './class-combat.js';
const casting=new Set(['cast-spell','start-wizard-ritual','finish-wizard-ritual','start-artificer-ritual','finish-artificer-ritual']);
const physical=new Set(['start-attack-action','sequence-maneuver','custom-preset-attack','swords-attack-action','wild-shape-multiattack','wild-shape-area','wild-shape-rampage','wild-shape-ink','wild-shape-ink-dash','wild-shape-fire-contact','wild-shape-water']);
const equipment=new Set(['drop-form-equipment','recover-form-equipment','wear-arcane-armor','arcane-armor-helmet','consume-wizard-ritual-materials','consume-artificer-ritual-materials']);
/** Validate new actions without blocking damage receipts, external effects or bookkeeping. */
export function polymorphActionIssue(combat:CombatState,selection:ClassCombatSelection):string|null{
 if(!combat.classState.polymorph)return null;
 if(casting.has(selection.ability))return 'Polymorph prevents spellcasting, including rituals';
 if(physical.has(selection.ability)||(['weapon-roll','sequence-strike','monk-strike','wild-shape-roll'].includes(selection.ability)&&'kind' in selection&&selection.kind==='attack'))return 'The sheep form has no effective attacks and cannot use the original body’s natural actions';
 if(equipment.has(selection.ability))return 'Equipment is merged into the Polymorph form and cannot be used';
 if(selection.ability==='roll-ability-check'&&(selection.tool||selection.skill==='sleight-of-hand'))return 'The sheep form cannot perform actions that require hands or use tools';
 return null;
}
