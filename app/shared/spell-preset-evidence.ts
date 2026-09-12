import type { CombatState } from './combat.js';
/** Editing the saved preset changes future casts only. Pending paid records must
 * retain their formula, resolved results and application state across sheet edits. */
export function preserveSpellPresetEvidence(before: CombatState, edited: CombatState) {
  for (const record of edited.history) record.spellPreset = structuredClone(before.history.find(original => original.id === record.id)?.spellPreset);
  const saved = before.classState.spellRolls.filter(session => session.cast.preset);
  edited.classState.spellRolls = [...edited.classState.spellRolls.filter(session => !saved.some(original => original.cast.id === session.cast.id)), ...structuredClone(saved)];
  const originalCasts = [...before.classState.spellCasts, ...before.classState.spellRolls.map(session => session.cast)];
  const casts = [...edited.classState.spellCasts, ...edited.classState.spellRolls.map(session => session.cast), ...edited.classState.spellSaves.map(session => session.cast), ...edited.classState.spellTwins.map(session => session.cast)];
  for (const cast of casts) cast.preset = structuredClone(originalCasts.find(original => original.id === cast.id)?.preset);
}
