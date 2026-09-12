import type { CharacterRecord } from '../../shared/character-document';
import { activeConditions } from '../../shared/conditions';
import { isMarkSpell, type MarkTargetChoice } from '../../shared/target-mark-state';

export type MarkDraft = { target: string; eligible: boolean; respectsCharmed: boolean; hexAbility: NonNullable<MarkTargetChoice['hexAbility']> };
export const emptyMarkDraft = (): MarkDraft => ({ target: '', eligible: false, respectsCharmed: false, hexAbility: 'str' });
export function markDraftChoice(draft: MarkDraft, spellId: string, character: CharacterRecord): MarkTargetChoice | undefined {
  if (!isMarkSpell(spellId) || !draft.target.trim() || !draft.eligible || (activeConditions(character).has('charmed') && !draft.respectsCharmed)) return undefined;
  return { target: draft.target.trim(), eligibleCreature: true, respectsCharmed: draft.respectsCharmed,
    ...(spellId === 'hex' ? { hexAbility: draft.hexAbility } : {}) };
}
