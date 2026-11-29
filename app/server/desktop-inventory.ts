import type { CharacterRecord } from '../shared/character-document.js';
import { parseCombatJson } from '../shared/combat-character.js';
import { readCombatState } from '../shared/combat.js';
import { effectiveCarryingCapacity } from '../shared/creature-size.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import { druidEquipmentMode } from '../shared/druid-equipment.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { itemSpellSaveDcEffect } from '../shared/equipment-spell-dc.js';
import { MAX_SPELL_SAVE_DC_BONUS } from '../shared/magic-equipment.js';
import { calculateTotalWeight } from '../src/engine/equipment.js';
import { EXPANSION_RULE_SOURCES } from '../src/lib/source-labels.js';
import { armorEffects } from '../shared/armor-rules.js';
import { equipmentSlot } from '../shared/equipment-slot.js';
import { desktopDruidEquipment } from './desktop-druid.js';

export function desktopInventory(original: CharacterRecord) {
  const combat = readCombatState(original.combat_state_json);
  const character = projectDruidCharacter(original);
  const snapshot = character.derived?.snapshot;
  const fallback = parseCombatJson<Record<string, number>>(character.ability_scores_json, {});
  const traits = parseCombatJson<{capabilities?: string[]}>(original.custom_traits_json, {});
  const capabilities = original.derived?.snapshot.capabilities ?? traits.capabilities ?? [];
  return {
    revision: original.revision,
    totalWeight: calculateTotalWeight(character.inventory.map(item => ({
      customWeight: item.custom_weight ?? item.weight ?? 0,
      quantity: item.quantity,
      isEquipped: item.is_equipped === 1,
    })), new Map()),
    capacity: effectiveCarryingCapacity(original, snapshot?.abilityScores.str ?? fallback.str ?? 10,
      !combat.classState.druid.shape && capabilities.includes('weight-capacity-doubled') ? 2 : 1, combat),
    formModes: Object.fromEntries(original.inventory.map((item, index) =>
      [item.id, druidEquipmentMode(original, inventoryItemKey(item, index), combat)])),
    spellDc: Object.fromEntries(original.inventory.flatMap((item, index) => {
      const effect = itemSpellSaveDcEffect(original, item, index, combat.classState);
      return effect ? [[item.id, effect]] : [];
    })),
    weaponAttacks: snapshot?.weaponAttacks ?? [],
    armor: armorEffects(character),
    conflictingArmor: (['armor', 'shield'] as const).some(slot =>
      original.inventory.filter(item => item.is_equipped && equipmentSlot(item) === slot).length > 1),
    shapeId: combat.classState.druid.shape?.id ?? null,
    polymorph: !!combat.classState.polymorph,
    shapeEquipment: desktopDruidEquipment(original, character, combat),
    expansions: EXPANSION_RULE_SOURCES,
    maxSpellSaveDcBonus: MAX_SPELL_SAVE_DC_BONUS,
  };
}
