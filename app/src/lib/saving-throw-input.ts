import type { CharacterRecord } from '../../shared/character-document';
import { readCombatState } from '../../shared/combat';
import { savingThrowMode } from '../../shared/saving-throws';
type Mode = 'normal' | 'advantage' | 'disadvantage';
export type SaveDraft = { sourceRollId?:string; dieIndex?:number; mentalEffect?:'charmed'|'frightened'; saveMode: Mode; visibleEffect: boolean; retained: string };
export const newSaveDraft = (): SaveDraft => ({ saveMode: 'normal', visibleEffect: false, retained: '' });
export function validSaveReroll(c: CharacterRecord, save: string, draft: SaveDraft) {
  if (draft.sourceRollId) {
    const original = readCombatState(c.combat_state_json).history.find(r => r.id === draft.sourceRollId), window = original?.geniusSaveWindow;
    return !!original && !!window?.open && window.save === save && (window.dc === null || original.total < window.dc) && (draft.dieIndex ?? 0) < original.rows[0].dice.length;
  }
  const mode = savingThrowMode(c, readCombatState(c.combat_state_json), save, draft.saveMode, draft.visibleEffect,false,draft.mentalEffect);
  return mode === 'normal' || (draft.retained.trim() !== '' && Number.isInteger(Number(draft.retained)) && Number(draft.retained) >= 1 && Number(draft.retained) <= 20);
}
export function saveRerollInput(c: CharacterRecord, save: string, draft: SaveDraft) {
  if (draft.sourceRollId) return {sourceRollId:draft.sourceRollId, dieIndex:draft.dieIndex ?? 0};
  return { mentalEffect:draft.mentalEffect, saveMode: draft.saveMode, visibleEffect: draft.visibleEffect,
    retainedRoll: savingThrowMode(c, readCombatState(c.combat_state_json), save, draft.saveMode, draft.visibleEffect,false,draft.mentalEffect) === 'normal' ? undefined : Number(draft.retained) };
}
