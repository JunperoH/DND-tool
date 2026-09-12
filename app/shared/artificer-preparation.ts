import type { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { SpellData } from '../src/engine/types.js';
import { readCombatState, type CombatState } from './combat.js';
import { classLevel, combatAbilityModifier, hasCombatFeature } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { resolveArtificerFocus } from './artificer-focus.js';
import { ARTIFICER_SPELL_GRANTS } from './artificer-spell-grants.js';
import { artificerPrepareSelectionSchema } from './artificer-preparation-state.js';
export type ArtificerSpellRules = {spell: (id: string) => SpellData | null; spellClasses?: (id: string) => string[]};
export const artificerPreparationLimit = (c: CharacterRecord) => Math.max(1, combatAbilityModifier(c, 'int') + Math.floor(classLevel(c, 'artificer') / 2));
export const artificerSpellLevel = (c: CharacterRecord) => Math.min(5, Math.ceil(classLevel(c, 'artificer') / 4));
export function artificerAlwaysPrepared(c: CharacterRecord) {
  const subclass = c.classes.find(entry => entry.class_id === 'artificer')?.subclass_id ?? (!c.classes.length && c.class_id === 'artificer' ? c.subclass_id : null);
  return ARTIFICER_SPELL_GRANTS.filter(row => row.subclass === subclass && hasCombatFeature(c, 'artificer', row.level, row.feature)).map(row => row.spell as string);
}
/** No dependency on generic castingSources: the prepared list grants an additional class source. */
export function artificerPreparedList(c: CharacterRecord, combat = readCombatState(c.combat_state_json), rules?: ArtificerSpellRules) {
  return combat.classState.artificer.preparation.prepared ?? c.spells.filter(spell => {
    const listed = rules?.spellClasses?.(spell.spell_id) ?? spell.listed_classes ?? [];
    return (rules?.spell(spell.spell_id)?.level ?? spell.level ?? 0) > 0 && !!(spell.is_prepared || spell.is_always_prepared)
      && spell.casting_origin !== 'feature' && (spell.spellcasting_source === 'artificer' || (!spell.spellcasting_source && listed.includes('artificer')));
  }).map(spell => spell.spell_id);
}
export function artificerPreparationSpell(c: CharacterRecord, id: string, rules?: ArtificerSpellRules) {
  const known = c.spells.find(spell => spell.spell_id === id), spell = rules?.spell(id) ?? known;
  if (!spell || (rules && !rules.spell(id))) return null;
  const level = spell.level ?? 0, listed = rules?.spellClasses?.(id) ?? known?.listed_classes ?? [];
  return level > 0 && level <= artificerSpellLevel(c) && (listed.includes('artificer') || artificerAlwaysPrepared(c).includes(id)) ? {...spell, level} : null;
}
export function artificerPreparationReview(c: CharacterRecord, combat = readCombatState(c.combat_state_json), rules?: ArtificerSpellRules) {
  const list = artificerPreparedList(c, combat, rules), always = artificerAlwaysPrepared(c);
  const count = list.filter(id => !always.includes(id)).length, limit = artificerPreparationLimit(c);
  return {count, limit, overLimit: count > limit, unavailable: list.filter(id => !artificerPreparationSpell(c, id, rules))};
}
export function isArtificerPrepared(c: CharacterRecord, id: string, combat = readCombatState(c.combat_state_json), rules?: ArtificerSpellRules) {
  if (classLevel(c, 'artificer') < 1 || !artificerPreparationSpell(c, id, rules)) return false;
  return artificerAlwaysPrepared(c).includes(id) || (!artificerPreparationReview(c, combat, rules).overLimit && artificerPreparedList(c, combat, rules).includes(id));
}
export function initializeArtificerPreparation(c: CharacterRecord, combat: CombatState, rules: ArtificerSpellRules) {
  const state = combat.classState.artificer.preparation;
  if (classLevel(c, 'artificer') < 1 || state.prepared !== null) return;
  state.prepared = [...new Set(artificerPreparedList(c, combat, rules))];
  // Existing sheets keep their established list. Empty new characters can configure an initial list once.
  if (state.prepared.length) state.open = false;
}
export function prepareArtificerSpells(c: CharacterRecord, combat: CombatState, input: z.infer<typeof artificerPrepareSelectionSchema>, id: string, rules: ArtificerSpellRules) {
  const selection = artificerPrepareSelectionSchema.parse(input), state = combat.classState.artificer.preparation;
  if (classLevel(c, 'artificer') < 1 || cannotAct(c, combat)) throw new CharacterRuntimeError('A conscious artificer is required to prepare spells');
  if (!state.open || selection.expectedRest !== state.rests) throw new CharacterRuntimeError('Prepare spells at the end of a long rest before resuming other activities');
  if (new Set(selection.spells).size !== selection.spells.length) throw new CharacterRuntimeError('Select each spell only once');
  const always = artificerAlwaysPrepared(c), ordinary = selection.spells.filter(spell => !always.includes(spell));
  if (ordinary.length > artificerPreparationLimit(c)) throw new CharacterRuntimeError('Prepared spells exceed Intelligence plus half your actual artificer level');
  const spells = ordinary.map(spell => artificerPreparationSpell(c, spell, rules));
  if (spells.some(spell => !spell)) throw new CharacterRuntimeError('Choose spells from the artificer list at levels available to your actual artificer class');
  const focus = resolveArtificerFocus(c, combat, {material: null}, selection.focus).receipt;
  if (focus.kind === 'arcane-armor') throw new CharacterRuntimeError('Preparing artificer spells requires the held preparation implement');
  const minutes = spells.reduce((sum, spell) => sum + spell!.level, 0);
  const expiry = combat.classState.artificer.infusions.items.find(item => item.id === focus.infusionId)?.expiresIn;
  if (expiry !== undefined && expiry !== null && expiry <= minutes * 60) throw new CharacterRuntimeError('This infusion will expire before preparation finishes; choose a lasting focus');
  state.prepared = ordinary; state.open = false;
  state.last = {id, spells: ordinary, minutes, rest: state.rests, focus: {itemKey: focus.itemKey, name: focus.name, nameEn: focus.nameEn}, at: new Date().toISOString()};
  return {minutes, count: ordinary.length};
}
