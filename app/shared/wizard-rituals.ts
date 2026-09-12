import { surgeBlocksVerbal } from './wild-surge-state.js';
import { activeRitual } from './ritual-progress.js';
import { bindRitualMaterials } from './ritual-materials.js';
import type { RitualMaterialChoice } from './ritual-material-state.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { hasCombatFeature,isRaging } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { armorSpellIssue } from './armor-rules.js';
import { wildShapeSpellIssue } from './druid-spells.js';
import { wizardBookSpell } from './wizard-spells.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { setConcentration } from './concentration.js';
import { recordSpellTiming } from './spell-timing.js';
import type { SpellData } from '../src/engine/types.js';

type Rules={spell:(id:string)=>SpellData|null;spellClasses?:(id:string)=>string[]};
export const ownsWizardRituals=(character:CharacterRecord)=>hasCombatFeature(character,'wizard',1,'spellcasting-wizard');
export function ritualCastingSeconds(time:string){
 if(/^1 action$/i.test(time.trim()))return 606;
 const match=time.trim().match(/^(\d+) (minute|hour)s?$/i);
 if(!match)return null;
 const seconds=600+Number(match[1])*(match[2].toLowerCase()==='hour'?3600:60);
 return seconds<=86400?seconds:null;
}
export function wizardRitualSpell(character:CharacterRecord,id:string,rules?:Rules){
 const spell=wizardBookSpell(character,id,rules);
 return ownsWizardRituals(character)&&spell?.ritual===1&&ritualCastingSeconds(spell.casting_time??'')?spell:null;
}
export const activeWizardRitual=(combat:CombatState)=>combat.classState.wizardRituals.find(ritual=>ritual.status==='casting');
export function wizardRitualIssue(character:CharacterRecord,combat:CombatState,id:string,rules?:Rules){
 const spell=wizardRitualSpell(character,id,rules);
 if(!spell)return 'Choose a ritual in this wizard’s spellbook';
 if(surgeBlocksVerbal(combat,spell))return '无法说话，不能施放需要言语成分的仪式 / Cannot speak: this ritual requires verbal components';
 if(!combat.classState.ownTurn)return 'Use your own turn to begin or complete ritual casting';
 return cannotAct(character,combat)||isRaging(character,combat)||armorSpellIssue(character)||wildShapeSpellIssue(character,spell,'wizard')?'This character cannot cast a wizard ritual now':null;
}
export function requireWizardRitual(character:CharacterRecord,combat:CombatState,id:string,rules:Rules){
 const issue=wizardRitualIssue(character,combat,id,rules);if(issue)throw new CharacterRuntimeError(issue);
 const spell=wizardRitualSpell(character,id,rules);
 if(!spell)throw new CharacterRuntimeError('Choose a ritual in this wizard’s spellbook');
 return spell;
}
export function startWizardRitual(character:CharacterRecord,combat:CombatState,id:string,requestId:string,rules:Rules,materials?:RitualMaterialChoice){
 const spell=requireWizardRitual(character,combat,id,rules);
 if(activeRitual(combat))throw new CharacterRuntimeError('Finish or cancel the current ritual first');
 const boundMaterials=bindRitualMaterials(character,combat,id,materials);
 recordSpellTiming(combat,spell.level,spell.casting_time??'');
 const record={materials:boundMaterials,id:requestId,spellId:id,name:spell.name_zh||spell.name_en||id,nameEn:spell.name_en||id,level:spell.level,startedAt:new Date().toISOString(),
  seconds:ritualCastingSeconds(spell.casting_time??'')!,elapsed:0,status:'casting' as const,reason:'',castId:null,target:'',effect:''};
 setConcentration(combat,id,requestId);
 combat.classState.wizardRituals=[record,...combat.classState.wizardRituals].slice(0,20);
 return record;
}
/** Sheet edits cannot revive a ritual after its source was removed. */
export function reconcileWizardRitualOwnership(character:CharacterRecord,combat:CombatState,rules?:Rules){
 const active=activeWizardRitual(combat);if(!active)return;
 const known=character.spells.find(spell=>spell.spell_id===active.spellId);
 if(known&&surgeBlocksVerbal(combat,rules?.spell(active.spellId)??known)){active.status='interrupted';active.reason='verbal-components-unavailable';if(combat.concentrationCastId===active.id)setConcentration(combat,'');return;}
 if(cannotAct(character,combat)||isRaging(character,combat)||!ownsWizardRituals(character)||!known||known.casting_origin==='feature'||(known.spellcasting_source&&known.spellcasting_source.trim().toLowerCase()!=='wizard')){
  active.status='interrupted';active.reason=cannotAct(character,combat)||isRaging(character,combat)?'unable-to-concentrate':'source-removed';if(combat.concentrationCastId===active.id)setConcentration(combat,'');
 }
}
