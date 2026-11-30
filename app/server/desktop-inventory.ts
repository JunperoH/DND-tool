import type { CharacterRecord } from '../shared/character-document.js';
import { parseCombatJson } from '../shared/combat-character.js';
import { readCombatState } from '../shared/combat.js';
import { effectiveCarryingCapacity } from '../shared/creature-size.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import { druidEquipmentMode } from '../shared/druid-equipment.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { itemSpellSaveDcEffect } from '../shared/equipment-spell-dc.js';
import { equipmentEnhancement, MAX_SPELL_SAVE_DC_BONUS, readItemDetails } from '../shared/magic-equipment.js';
import { calculateTotalWeight } from '../src/engine/equipment.js';
import { equipmentStatFields, inventoryCalculation } from '../src/lib/equipment-display.js';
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
  const formModes = Object.fromEntries(original.inventory.map((item, index) =>
    [item.id, druidEquipmentMode(original, inventoryItemKey(item, index), combat)]));
  const equipmentDisplay = Object.fromEntries(original.inventory.map(item => {
    const mode = formModes[item.id ?? ''] ?? 'retained';
    const view = mode === 'retained' ? character : original;
    const equipment = { ...item, id: item.equipment_id ?? undefined };
    const attacks = view.derived?.snapshot.weaponAttacks ?? [];
    const attack = attacks.find(entry => entry.equipmentId === item.equipment_id && entry.isEquipped === !!item.is_equipped)
      ?? attacks.find(entry => entry.equipmentId === item.equipment_id);
    const stats = {
      equipment, attack,
      bonus: equipmentEnhancement(item.equipment_id)?.bonus ?? 0,
      dexModifier: view.derived?.snapshot.abilityModifiers.dex,
      magical: readItemDetails(item.item_details_json).magical,
    };
    const status = {
      category: item.category, mode, hasStats: !!view.derived && !view.derived_error,
      equipped: !!item.is_equipped, bonus: stats.bonus, attack: !!attack,
      fixedAc: parseCombatJson<{ armorClass?: number }>(view.custom_overrides_json, {}).armorClass,
    };
    const display = (zh: boolean) => ({
      ...equipmentStatFields({ ...stats, zh }),
      calculation: inventoryCalculation({ ...status, zh }),
    });
    return [item.id, { zh: display(true), en: display(false) }];
  }));
  return {
    revision: original.revision,
    totalWeight: calculateTotalWeight(character.inventory.map(item => ({
      customWeight: item.custom_weight ?? item.weight ?? 0,
      quantity: item.quantity,
      isEquipped: item.is_equipped === 1,
    })), new Map()),
    capacity: effectiveCarryingCapacity(original, snapshot?.abilityScores.str ?? fallback.str ?? 10,
      !combat.classState.druid.shape && capabilities.includes('weight-capacity-doubled') ? 2 : 1, combat),
    formModes, equipmentDisplay,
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
