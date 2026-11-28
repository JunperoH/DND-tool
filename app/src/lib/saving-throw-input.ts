import type { CharacterRecord } from '../../shared/character-document';
import { readCombatState } from '../../shared/combat';
import { saveModifierLimit, savingThrowMode } from '../../shared/saving-throws';
type Mode = 'normal' | 'advantage' | 'disadvantage';
export type SaveDraft = { sourceRollId?:string; dieIndex?:number; mentalEffect?:'charmed'|'frightened'; saveMode: Mode; visibleEffect: boolean };
export const newSaveDraft = (): SaveDraft => ({ saveMode: 'normal', visibleEffect: false });
export function parseSaveModifier(text: string) {
  const input = text.trim();
  const value = Number(input);
  return (!input || /^[+-]?\d+$/.test(input)) && Math.abs(value) <= saveModifierLimit ? value : undefined;
}
export function validSaveReroll(c: CharacterRecord, save: string, draft: SaveDraft) {
  if (draft.sourceRollId) {
    const original = readCombatState(c.combat_state_json).history.find(r => r.id === draft.sourceRollId), window = original?.geniusSaveWindow;
    return !!original && !!window?.open && window.save === save && (window.dc === null || original.total < window.dc) && (draft.dieIndex ?? 0) < original.rows[0].dice.length;
  }
  const mode = savingThrowMode(c, readCombatState(c.combat_state_json), save, draft.saveMode, draft.visibleEffect,false,draft.mentalEffect);
  return mode === 'normal';
}
export function saveRerollInput(draft: SaveDraft) {
  if (draft.sourceRollId) return {sourceRollId:draft.sourceRollId, dieIndex:draft.dieIndex ?? 0};
  return { mentalEffect:draft.mentalEffect, saveMode: draft.saveMode, visibleEffect: draft.visibleEffect };
}
