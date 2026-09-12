import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { hasCombatFeature, classLevel, combatAbilityModifier } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { castingSources, isUnpreparedSpell } from './spell-source.js';
import { WIZARD_SPELL_FEATURES, type WizardCasting, wizardSpellSelectionSchema, wizardPrepareSelectionSchema } from './wizard-spell-state.js';
import type { SpellData } from '../src/engine/types.js';
import type { z } from 'zod';
type Rules = { spell: (id: string) => SpellData | null; spellClasses?: (id: string) => string[] };
export const ownsWizardTalent = (character: CharacterRecord, mode: WizardCasting) => hasCombatFeature(character, 'wizard', mode === 'mastery' ? 18 : 20, WIZARD_SPELL_FEATURES[mode]);
export function wizardBookSpell(character: CharacterRecord, id: string, rules?: Rules) {
 const known = character.spells.find(spell => spell.spell_id === id);
 const rule = rules?.spell(id);
 const listed=rules?.spellClasses?.(id)??known?.listed_classes;
 if((rules&&!rule)||(listed&&!listed.includes('wizard')))return null;
 if (!known || known.casting_origin === 'feature' || !castingSources(character, known, rules?.spellClasses?.(id) ?? known.listed_classes).includes('wizard')) return null;
 const level = rule?.level ?? known.level;
 return level && level > 0 ? { ...known, ...(rule ?? {}), spell_id: id, level } : null;
}
export function isSignatureSpell(character: CharacterRecord, id: string, source: string | null | undefined = 'wizard', combat = readCombatState(character.combat_state_json), rules?: Rules) {
 return source === 'wizard' && ownsWizardTalent(character, 'signature') && !!combat.classState.wizardSpells.signature?.spells.includes(id) && wizardBookSpell(character, id, rules)?.level === 3;
}
export function configureWizardSpells(character: CharacterRecord, combat: CombatState, input: z.infer<typeof wizardSpellSelectionSchema>, requestId: string, rules: Rules) {
 const selection = wizardSpellSelectionSchema.parse(input), state = combat.classState.wizardSpells;
 if (!ownsWizardTalent(character, selection.mode) || cannotAct(character, combat)) throw new CharacterRuntimeError('This wizard feature requires its actual class level and a conscious character');
 const spells = selection.spells.map(id => wizardBookSpell(character, id, rules));
 const levels = selection.mode === 'mastery' ? [1, 2] : [3, 3];
 if (new Set(selection.spells).size !== 2 || spells.some((spell, i) => !spell || spell.level !== levels[i])) throw new CharacterRuntimeError('Choose two distinct wizard spellbook spells at the required levels');
 const previous = state[selection.mode];
 if (previous && selection.mode === 'signature') throw new CharacterRuntimeError('Signature spells are permanent choices; this feature does not grant reselection');
 if (previous && previous.spells.every((id, i) => id === selection.spells[i])) throw new CharacterRuntimeError('The selected spells have not changed');
 if (previous && !selection.studiedEightHours) throw new CharacterRuntimeError('Changing Spell Mastery requires eight hours of study');
 const studiedHours = previous ? 8 : 0;
 const choice = { id: requestId, spells: selection.spells, at: new Date().toISOString() };
 state[selection.mode] = choice;
 state.changes = [{ ...choice, mode: selection.mode, studiedHours }, ...state.changes].slice(0, 20);
 return { studiedHours, names: spells.map(spell => spell!.name_zh || spell!.name_en || spell!.spell_id).join('、'), namesEn: spells.map(spell => spell!.name_en || spell!.spell_id).join(', ') };
}
/** Validate a declared source; never silently substitute a paid slot. */
export function planWizardCast(character: CharacterRecord, combat: CombatState, id: string, mode: WizardCasting, source: string | null, castLevel: number | undefined, rules?: Rules) {
 const spell = wizardBookSpell(character, id, rules), state = combat.classState.wizardSpells, choice = state[mode];
 if (source !== 'wizard' || !ownsWizardTalent(character, mode) || !spell || !choice?.spells.includes(id)) throw new CharacterRuntimeError('This spell does not have the selected wizard casting feature');
 if (castLevel !== spell.level) throw new CharacterRuntimeError('Wizard feature casting uses the lowest spell level; upcasting requires a spell slot');
 if (mode === 'mastery' && (!([1, 2].includes(spell.level)) || !isWizardPrepared(character,id,'wizard',combat,rules))) throw new CharacterRuntimeError('Prepare the chosen Spell Mastery spell before casting');
 if (mode === 'signature' && (spell.level !== 3 || state.signatureUsed.includes(id))) throw new CharacterRuntimeError('This signature spell use is expended until a short or long rest');
 return { mode, choiceId: choice.id };
}
export function wizardCastOptions(character: CharacterRecord, id: string) {
 const combat = readCombatState(character.combat_state_json), spell = wizardBookSpell(character, id);
 if (!spell) return [];
 return (['mastery', 'signature'] as const).flatMap(mode => {
  try { planWizardCast(character, combat, id, mode, 'wizard', spell.level); return [{ mode, level: spell.level }]; }
  catch { return []; }
 });
}

export const wizardPreparationLimit=(character:CharacterRecord)=>Math.max(1,classLevel(character,'wizard')+combatAbilityModifier(character,'int'));
/** Review the saved list, including entries no longer visible in the picker. */
export function wizardPreparationReview(character:CharacterRecord,combat=readCombatState(character.combat_state_json),rules?:Rules){
 const prepared=combat.classState.wizardSpells.prepared;
 const limit=wizardPreparationLimit(character),maxLevel=Math.min(9,Math.ceil(classLevel(character,'wizard')/2));
 const entries=(prepared??[]).map(id=>({id,spell:wizardBookSpell(character,id,rules)}));
 const count=entries.filter(({id,spell})=>spell&&!spell.is_always_prepared&&!isSignatureSpell(character,id,'wizard',combat,rules)).length;
 return {count,limit,overLimit:count>limit,unavailable:entries.filter(({spell})=>!spell||spell.level>maxLevel).map(({id})=>id)};
}
export function isWizardPrepared(character:CharacterRecord,id:string,source:string|null|undefined='wizard',combat=readCombatState(character.combat_state_json),rules?:Rules){
 if(source!=='wizard'||classLevel(character,'wizard')<1)return false;
 if(isSignatureSpell(character,id,source,combat,rules))return true;
 const prepared=combat.classState.wizardSpells.prepared;
 // Preserve established casting-source/preparation behavior for legacy lists.
 // Talent selection separately validates actual wizard spellbook eligibility.
 if(prepared===null){const known=character.spells.find(spell=>spell.spell_id===id);return !!known&&!isUnpreparedSpell({...known,level:rules?.spell(id)?.level??known.level},'wizard');}
 const spell=wizardBookSpell(character,id,rules);
 if(!spell||spell.level>Math.min(9,Math.ceil(classLevel(character,'wizard')/2)))return false;
 return spell.is_always_prepared===1||(!wizardPreparationReview(character,combat,rules).overLimit&&prepared.includes(id));
}
export function prepareWizardSpells(character:CharacterRecord,combat:CombatState,input:z.infer<typeof wizardPrepareSelectionSchema>,rules:Rules){
 const selection=wizardPrepareSelectionSchema.parse(input),state=combat.classState.wizardSpells;
 if(classLevel(character,'wizard')<1||cannotAct(character,combat))throw new CharacterRuntimeError('A conscious wizard is required to prepare spells');
 if(selection.expectedRest!==state.rests||state.preparedRest===state.rests)throw new CharacterRuntimeError('Complete a long rest before changing prepared spells again');
 if(new Set(selection.spells).size!==selection.spells.length)throw new CharacterRuntimeError('Select each prepared spell once');
 let minutes=0,count=0;
 for(const id of selection.spells){const spell=wizardBookSpell(character,id,rules);if(!spell||spell.level>Math.min(9,Math.ceil(classLevel(character,'wizard')/2)))throw new CharacterRuntimeError('Prepare only wizard spellbook spells of a level available to this wizard');
 if(!isSignatureSpell(character,id,'wizard',combat,rules)&&!spell.is_always_prepared){count++;minutes+=spell.level;}}
 if(count>wizardPreparationLimit(character))throw new CharacterRuntimeError('The prepared spell count exceeds wizard level plus Intelligence');
 state.prepared=[...selection.spells];state.preparedRest=state.rests;return {minutes,count};
}

/** A general sheet edit cannot reprice a recorded free cast or reopen its effects. */
export function preserveWizardSpellEvidence(before:CombatState,edited:CombatState){
 const originals=[...before.classState.spellCasts,...before.classState.spellRolls.map(s=>s.cast),...before.classState.spellSaves.map(s=>s.cast),...before.classState.spellTwins.map(s=>s.cast)];
 const ids=new Set(originals.filter(cast=>cast.wizardCasting||cast.ritual).map(cast=>cast.id));
 const preserve=<T extends {cast:{id:string}}>(old:T[],next:T[])=>[...next.filter(s=>!ids.has(s.cast.id)),...structuredClone(old.filter(s=>ids.has(s.cast.id)))];
 edited.classState.spellRolls=preserve(before.classState.spellRolls,edited.classState.spellRolls);
 edited.classState.spellSaves=preserve(before.classState.spellSaves,edited.classState.spellSaves);
 edited.classState.spellTwins=preserve(before.classState.spellTwins,edited.classState.spellTwins);
 edited.classState.spellCasts=[...edited.classState.spellCasts.filter(cast=>!ids.has(cast.id)),...structuredClone(before.classState.spellCasts.filter(cast=>ids.has(cast.id)))].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,20);
 for(const cast of [...edited.classState.spellCasts,...edited.classState.spellRolls.map(s=>s.cast),...edited.classState.spellSaves.map(s=>s.cast),...edited.classState.spellTwins.map(s=>s.cast)]){
   const saved=originals.find(original=>original.id===cast.id&&(original.wizardCasting||original.ritual));
   if(saved)Object.assign(cast,structuredClone(saved));else {cast.wizardCasting=undefined;cast.ritual=undefined;}
 }
}
