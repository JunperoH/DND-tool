import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import type { EquipmentData } from '../src/engine/types.js';
import { equipmentKeySchema, formEquipmentInputSchema, formEquipmentMode } from './druid-equipment-state.js';
import { cannotAct } from './conditions.js';

export function druidEquipmentMode(character: CharacterRecord, itemKey: string, combat = readCombatState(character.combat_state_json)) {
  return formEquipmentMode(combat.classState.druid, itemKey);
}
export function druidEquipmentInventory(character: CharacterRecord) {
  const combat = readCombatState(character.combat_state_json);
  return character.inventory.map((item, index) => druidEquipmentMode(character, inventoryItemKey(item, index), combat) === 'retained' ? { ...item } : { ...item, quantity: 0, is_equipped: 0 });
}
export function reconcileDruidEquipment(character: CharacterRecord, combat: CombatState) {
  const keys = new Set(character.inventory.map((item, index) => inventoryItemKey(item, index)));
  const druid = combat.classState.druid;
  druid.droppedEquipment = [...new Set(druid.droppedEquipment)].filter(key => keys.has(key));
  if (druid.shape?.equipmentChoices) druid.shape.equipmentChoices = druid.shape.equipmentChoices.filter(choice => keys.has(choice.itemKey));
}
export function prepareFormEquipment(character: CharacterRecord, combat: CombatState, input: z.infer<typeof formEquipmentInputSchema>[] = []) {
  const inventory = new Map(character.inventory.map((item, index) => [inventoryItemKey(item, index), item]));
  const choices = new Map(input.map(choice => [choice.itemKey, choice]));
  if (choices.size !== input.length) throw new CharacterRuntimeError('Choose each inventory stack only once');
  for (const choice of input) {
    if (!inventory.get(choice.itemKey)?.quantity || combat.classState.druid.droppedEquipment.includes(choice.itemKey)) throw new CharacterRuntimeError('Choose equipment currently carried by this character');
    if (choice.mode === 'retained' && !choice.fitConfirmed) throw new CharacterRuntimeError('Confirm the DM allows this form to wear or use this equipment');
  }
  const result: { itemKey: string; mode: 'merged' | 'retained' }[] = [];
  for (const [itemKey, item] of inventory) {
    if (item.quantity <= 0 || combat.classState.druid.droppedEquipment.includes(itemKey)) continue;
    const mode = choices.get(itemKey)?.mode ?? 'merged';
    if (mode === 'dropped') combat.classState.druid.droppedEquipment.push(itemKey);
    else result.push({ itemKey, mode });
  }
  return result;
}
const common = { itemKey: equipmentKeySchema, shapeId: z.string().uuid().nullable(), interactionConfirmed: z.literal(true) };
export const druidEquipmentSelections = [
  z.object({ ability: z.literal('drop-form-equipment'), ...common }),
  z.object({ ability: z.literal('recover-form-equipment'), ...common, fitConfirmed: z.boolean().default(false) }),
] as const;
type Selection = z.infer<typeof druidEquipmentSelections[number]>;
export const isDruidEquipmentSelection = (input: { ability: string }): input is Selection => druidEquipmentSelections.some(schema => schema.shape.ability.value === input.ability);
export function resolveDruidEquipment(character: CharacterRecord, combat: CombatState, input: Selection, lookup?: (id: string) => EquipmentData | null) {
  const druid = combat.classState.druid, shape = druid.shape;
  if ((shape?.id ?? null) !== input.shapeId) throw new CharacterRuntimeError('The form changed; review the equipment again');
  if (!combat.classState.ownTurn || cannotAct(character, combat)) throw new CharacterRuntimeError('Equipment handling requires your own turn and the ability to act');
  const item = character.inventory.find((item, index) => inventoryItemKey(item, index) === input.itemKey && item.quantity > 0);
  if (!item) throw new CharacterRuntimeError('This inventory item is no longer available');
  if (druid.weaponHits.some(hit => !hit.completed)) throw new CharacterRuntimeError('Finish or skip the recorded weapon attack before handling equipment');
  const mode = druidEquipmentMode(character, input.itemKey, combat);
  if (input.ability === 'drop-form-equipment') {
    if (!shape || mode !== 'retained') throw new CharacterRuntimeError('Only equipment usable in this form can be dropped');
    druid.droppedEquipment.push(input.itemKey);
  } else {
    if (mode !== 'dropped' && mode !== 'unconfirmed') throw new CharacterRuntimeError('This item cannot be retrieved while merged or already carried');
    if (shape && !input.fitConfirmed) throw new CharacterRuntimeError('Confirm the DM allows this form to carry or use the item');
    druid.droppedEquipment = druid.droppedEquipment.filter(key => key !== input.itemKey);
    if (shape) {
      const prior = shape.equipmentChoices ?? character.inventory.map((item, index) => ({ itemKey: inventoryItemKey(item, index), mode: 'merged' as const }));
      shape.equipmentChoices = [...prior.filter(choice => choice.itemKey !== input.itemKey), { itemKey: input.itemKey, mode: 'retained' }];
      shape.equipment = 'selected';
    }
  }
  const inventory = character.inventory.map(item => ({ ...item, ...(item.equipment_id ? lookup?.(item.equipment_id) ?? {} : {}), id: item.id }));
  const name = inventoryItemLabel(inventory, input.itemKey, true), nameEn = inventoryItemLabel(inventory, input.itemKey, false);
  return { name: '形态装备', nameEn: 'Form equipment',
    summary: input.ability === 'drop-form-equipment' ? `${name}：已放在地上，恢复原形不会自动拾回` : `${name}：已取回；需要穿戴的装备请在装备页完成穿戴`,
    summaryEn: input.ability === 'drop-form-equipment' ? `${nameEn}: dropped; reverting does not retrieve it` : `${nameEn}: retrieved; equip worn items on the Equipment page after donning them` };
}
