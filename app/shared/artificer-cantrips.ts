import type { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { inspectCombatState, readCombatState, type CombatState } from './combat.js';
import { classLevel } from './combat-character.js';
import { CharacterRuntimeError } from './character-runtime.js';
type CantripRules = {spell: (id: string) => {level: number} | null; spellClasses?: (id: string) => string[]};
import { ARTIFICER_CANTRIP_UNLOCKS, artificerCantripSelectionSchema, type ArtificerCantrips } from './artificer-cantrip-state.js';
export const artificerCantripCount = (level: number) => ARTIFICER_CANTRIP_UNLOCKS.filter(unlock => unlock <= level).length;
export function isArtificerCantrip(c: CharacterRecord, id: string, rules?: CantripRules) {
  const known = c.spells.find(spell => spell.spell_id === id), spell = rules ? rules.spell(id) : known;
  return spell?.level === 0 && (rules?.spellClasses?.(id) ?? known?.listed_classes ?? []).includes('artificer');
}
function legacyCantrips(c: CharacterRecord, rules?: CantripRules) {
  return c.spells.filter(spell => (rules?.spell(spell.spell_id)?.level ?? spell.level) === 0 && spell.casting_origin !== 'feature'
    && (spell.spellcasting_source?.trim().toLowerCase() === 'artificer' || (!spell.spellcasting_source && (rules?.spellClasses?.(spell.spell_id) ?? spell.listed_classes ?? []).includes('artificer')))).map(spell => spell.spell_id);
}
export function activeArtificerCantrips(c: CharacterRecord, combat?: CombatState) {
  const level = classLevel(c, 'artificer');
  if (!level) return [];
  const state = (combat ?? inspectCombatState(c.combat_state_json)).classState.artificer.cantrips;
  if (!state) {const legacy = legacyCantrips(c); return legacy.length <= artificerCantripCount(level) ? legacy : [];}
  if (state.review) return [];
  return state.slots.flatMap((spell, index) => spell && ARTIFICER_CANTRIP_UNLOCKS[index] <= level ? [spell] : []);
}
export function knowsArtificerCantrip(c: CharacterRecord, id: string, combat = readCombatState(c.combat_state_json), rules?: CantripRules) {
  if (!isArtificerCantrip(c, id, rules) || classLevel(c, 'artificer') < 1) return false;
  if (!combat.classState.artificer.cantrips) {const legacy = legacyCantrips(c, rules); return legacy.length <= artificerCantripCount(classLevel(c, 'artificer')) && legacy.includes(id);}
  return activeArtificerCantrips(c, combat).includes(id);
}
/** Actual class advancements mint opportunities once; sheet deletion and regained levels do not. */
export function reconcileArtificerCantrips(c: CharacterRecord, combat: CombatState, rules: CantripRules) {
  const level = Math.min(20, classLevel(c, 'artificer'));
  let state = combat.classState.artificer.cantrips;
  if (!state) {
    if (!level) return;
    const legacy = [...new Set(legacyCantrips(c, rules))], count = artificerCantripCount(level);
    const review = legacy.length > count || legacy.some(id => !isArtificerCantrip(c, id, rules));
    state = {level, highestLevel: level, slots: Array.from({length: count}, (_, i) => review ? null : legacy[i] ?? null),
      pendingLevels: [], usedLevels: [], review: review ? legacy : null, changes: []};
    combat.classState.artificer.cantrips = state;
    return;
  }
  if (state.level > state.highestLevel || state.slots.length !== artificerCantripCount(state.highestLevel)
    || new Set(state.slots.filter(Boolean)).size !== state.slots.filter(Boolean).length
    || new Set(state.usedLevels).size !== state.usedLevels.length || state.usedLevels.some(at => at > state.highestLevel)
    || new Set(state.pendingLevels).size !== state.pendingLevels.length || state.pendingLevels.some(at => at > state.highestLevel || state.usedLevels.includes(at)))
    throw new CharacterRuntimeError('Inconsistent artificer cantrip advancement record; review the original character');
  if (level > state.highestLevel) {
    state.pendingLevels = Array.from({length: level - state.highestLevel}, (_, i) => state!.highestLevel + i + 1);
    while (state.slots.length < artificerCantripCount(level)) state.slots.push(null);
    state.highestLevel = level;
  } else if (level !== state.level) state.pendingLevels = [];
  state.level = level;
}
export function planArtificerCantrips(c: CharacterRecord, combat: CombatState, input: z.infer<typeof artificerCantripSelectionSchema>, rules: CantripRules) {
  const selection = artificerCantripSelectionSchema.parse(input), level = classLevel(c, 'artificer'), state = structuredClone(combat.classState.artificer.cantrips);
  if (!state || level < 1 || selection.expectedLevel !== level || state.level !== level) throw new CharacterRuntimeError('Reload the actual artificer level before selecting cantrips');
  const count = artificerCantripCount(level), wanted = new Set(selection.spells);
  if (wanted.size !== count || wanted.size !== selection.spells.length || selection.spells.some(id => !isArtificerCantrip(c, id, rules)))
    throw new CharacterRuntimeError('Choose the required number of distinct cantrips from the artificer list');
  const previous = state.slots.slice(0, count).filter((id): id is string => !!id), usedLevels: number[] = [];
  if (state.review) {
    const eligible = state.review.filter(id => isArtificerCantrip(c, id, rules));
    if (selection.spells.filter(id => eligible.includes(id)).length < Math.min(eligible.length, count)) throw new CharacterRuntimeError('Keep eligible legacy cantrips before filling empty learning slots');
    state.slots = [...selection.spells, ...state.slots.slice(count)];
  } else {
    let changed = false;
    for (let index = 0; index < count; index++) {
      const id = selection.spells[index], previousId = state.slots[index];
      if (previousId === id) continue;
      if (state.slots.includes(id)) throw new CharacterRuntimeError('Keep known cantrips in their learning slots; choose a new cantrip for the slot being replaced');
      changed = true;
      if (previousId !== null) {
        const at = state.pendingLevels.find(at => !usedLevels.includes(at) && ARTIFICER_CANTRIP_UNLOCKS[index] < at);
        if (at === undefined) throw new CharacterRuntimeError('Each new artificer level allows one replacement before play resumes; rest, deletion and regained levels do not grant another');
        usedLevels.push(at);
      }
      state.slots[index] = id;
    }
    if (!changed) throw new CharacterRuntimeError('The cantrip list has not changed');
  }
  const learned = selection.spells.filter(id => !previous.includes(id)), forgotten = previous.filter(id => !wanted.has(id)), repaired = state.review !== null;
  const reviewedFrom = state.review ?? undefined;
  state.review = null; state.usedLevels = [...state.usedLevels, ...usedLevels].sort((a, b) => a - b);
  state.pendingLevels = state.pendingLevels.filter(at => !usedLevels.includes(at));
  return {state, learned, forgotten, usedLevels, repaired, reviewedFrom};
}
export function learnArtificerCantrips(c: CharacterRecord, combat: CombatState, input: z.infer<typeof artificerCantripSelectionSchema>, id: string, rules: CantripRules) {
  const result = planArtificerCantrips(c, combat, input, rules);
  const change = {id, at: new Date().toISOString(), level: classLevel(c, 'artificer'), learned: result.learned, forgotten: result.forgotten, usedLevels: result.usedLevels, repaired: result.repaired, reviewedFrom: result.reviewedFrom};
  result.state.changes = [change, ...result.state.changes].slice(0, 20);
  combat.classState.artificer.cantrips = result.state;
  return change;
}
export function cantripLearningSummary(state: ArtificerCantrips | null, level: number) {
  return {empty: state?.slots.slice(0, artificerCantripCount(level)).filter(id => id === null).length ?? artificerCantripCount(level),
    replacements: state?.pendingLevels.length ?? 0};
}
