import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { hasCombatFeature } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { ARCANE_ARMOR, ARMORER_TOOLS, arcaneArmorRecordSchema } from './arcane-armor-state.js';
export const ownsArmorerFeature = (c: CharacterRecord, feature: string) => c.classes.some(cls => cls.class_id === 'artificer' && cls.subclass_id === 'armorer' && cls.level >= 3) && hasCombatFeature(c, 'artificer', 3, feature);
export const armorSuit = (item: CharacterRecord['inventory'][number]) => item.category === 'armor' && /^(?:light|medium|heavy)(?: armor|-armor)?$/i.test(item.subcategory ?? '');
export const arcaneArmorOptions = (c: CharacterRecord, combat = readCombatState(c.combat_state_json)) => c.inventory.filter(item => armorSuit(item) && item.quantity === 1 && item.is_equipped && formEquipmentMode(combat.classState.druid, inventoryItemKey(item)) === 'retained');
export const arcaneArmorTools = (c: CharacterRecord, combat = readCombatState(c.combat_state_json)) => c.inventory.filter(item => item.equipment_id === 'smiths-tools' && item.quantity > 0 && formEquipmentMode(combat.classState.druid, inventoryItemKey(item)) === 'retained');
export function arcaneArmor(c: CharacterRecord, combat = readCombatState(c.combat_state_json), worn = true) {
  const armor = combat.classState.artificer.arcaneArmor.current;
  if (!armor || armor.endedAt || !ownsArmorerFeature(c, ARCANE_ARMOR) || c.life_status === 'dead') return null;
  const item = c.inventory.find(i => inventoryItemKey(i) === armor.itemKey && i.equipment_id === armor.equipmentId && armorSuit(i) && i.quantity === 1);
  if (!item || formEquipmentMode(combat.classState.druid, armor.itemKey) !== 'retained' || (worn && !item.is_equipped)) return null;
  return {armor, item};
}
function endArmor(combat: CombatState, reason: string) {
  const state = combat.classState.artificer.arcaneArmor, current = state.current;
  if (!current) return;
  current.endedAt = new Date().toISOString(); current.reason = reason;
  state.history = [current, ...state.history].slice(0, 20); state.current = null;
}
export function reconcileArcaneArmor(c: CharacterRecord, combat: CombatState) {
  const armor = combat.classState.artificer.arcaneArmor.current;
  if (!armor) return;
  if (c.life_status === 'dead') {endArmor(combat, 'death'); return;}
  const item = c.inventory.find(i => inventoryItemKey(i) === armor.itemKey && i.equipment_id === armor.equipmentId && i.quantity === 1 && armorSuit(i));
  if (!item) endArmor(combat, 'item-unavailable');
  else if (c.inventory.some(i => armorSuit(i) && i.quantity > 0 && i.is_equipped && inventoryItemKey(i) !== armor.itemKey && formEquipmentMode(combat.classState.druid, inventoryItemKey(i)) === 'retained')) endArmor(combat, 'another-suit-donned');
}
export function requireArmorAction(c: CharacterRecord, combat: CombatState) {
  if (!ownsArmorerFeature(c, ARCANE_ARMOR) || !combat.classState.ownTurn || cannotAct(c, combat)) throw new CharacterRuntimeError('Arcane Armor requires the actual Armorer feature, your own turn and the ability to act');
}
export function createArcaneArmor(c: CharacterRecord, combat: CombatState, itemKey: string, toolKey: string, requestId: string) {
  requireArmorAction(c, combat);
  const item = arcaneArmorOptions(c, combat).find(i => inventoryItemKey(i) === itemKey);
  if (!item || !arcaneArmorTools(c, combat).some(i => inventoryItemKey(i) === toolKey)) throw new CharacterRuntimeError('Wear one suit of armor and hold available smith’s tools');
  if (combat.classState.artificer.arcaneArmor.current?.itemKey === itemKey) throw new CharacterRuntimeError('This suit is already your Arcane Armor');
  endArmor(combat, 'replaced');
  const armor = arcaneArmorRecordSchema.parse({id: requestId, itemKey, equipmentId: item.equipment_id, toolKey, createdAt: new Date().toISOString(), name: inventoryItemLabel(c.inventory, itemKey, true), nameEn: inventoryItemLabel(c.inventory, itemKey, false)});
  combat.classState.artificer.arcaneArmor.current = armor;
  return armor;
}
export const armorerHeavyProficiency = (c: CharacterRecord) => ownsArmorerFeature(c, ARMORER_TOOLS);
