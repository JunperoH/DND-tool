import type { CharacterRecord } from '../../shared/character-document';
import { readCombatState } from '../../shared/combat';
import { bindRitualMaterials, RITUAL_MATERIALS } from '../../shared/ritual-materials';
import type { RitualMaterialChoice } from '../../shared/ritual-material-state';

export type MaterialDraft = { items: { itemKey: string; quantity: string }[]; confirmed: boolean };
export const emptyMaterialDraft = (): MaterialDraft => ({ items: [{ itemKey: '', quantity: '1' }], confirmed: false });

export function materialDraftChoice(character: CharacterRecord, spellId: string, draft: MaterialDraft): RitualMaterialChoice | undefined {
  if (!RITUAL_MATERIALS[spellId] || !draft.confirmed) return undefined;
  const choice = { items: draft.items.map(item => ({ itemKey: item.itemKey, quantity: Number(item.quantity) })), requirementConfirmed: true as const };
  try {
    bindRitualMaterials(character, readCombatState(character.combat_state_json), spellId, choice);
    return choice;
  } catch {
    return undefined;
  }
}
