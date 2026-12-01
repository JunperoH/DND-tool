import type { CharacterRecord } from './character-document.js';
import { inspectCombatState } from './combat.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { inventoryItemKey } from './inventory-identity.js';
import { MAX_SPELL_SAVE_DC_BONUS, readItemDetails } from './magic-equipment.js';

type Item = CharacterRecord['inventory'][number];

export function itemSpellSaveDcEffect(character: CharacterRecord, item: Item, index = 0, state = inspectCombatState(character.combat_state_json).classState) {
  const details = readItemDetails(item.item_details_json);
  const bonus = details.spellSaveDcBonus ?? 0;
  if (!Number.isInteger(bonus) || bonus < 1 || bonus > MAX_SPELL_SAVE_DC_BONUS) return null;
  const key = inventoryItemKey(item, index);
  const stateOfEffect = item.quantity <= 0 || state.polymorph || formEquipmentMode(state.druid, key) !== 'retained' ? 'unavailable'
    : !item.is_equipped ? 'unequipped'
      : details.requiresAttunement && !details.attuned ? 'unattuned' : 'active';
  return { key, bonus, status: stateOfEffect } as const;
}

export function equipmentSpellSaveDcEffects(character: CharacterRecord) {
  const state = inspectCombatState(character.combat_state_json).classState;
  return character.inventory.flatMap((item, index) => {
    const effect = itemSpellSaveDcEffect(character, item, index, state);
    return effect?.status === 'active' ? [effect] : [];
  });
}

export function equipmentSpellSaveDcBonus(character: CharacterRecord) {
  // A stack is one equipped item record; quantity does not multiply its bonus.
  return equipmentSpellSaveDcEffects(character).reduce((total, effect) => total + effect.bonus, 0);
}
