import { z } from 'zod';
export const equipmentKeySchema = z.string().trim().min(1).max(100);
export const formEquipmentChoiceSchema = z.object({ itemKey: equipmentKeySchema, mode: z.enum(['merged', 'retained']) });
export const formEquipmentInputSchema = z.object({ itemKey: equipmentKeySchema, mode: z.enum(['merged', 'retained', 'dropped']), fitConfirmed: z.boolean().default(false) });

export function formEquipmentMode(druid: { droppedEquipment: string[]; shape: { equipmentChoices?: { itemKey: string; mode: 'merged' | 'retained' }[] } | null }, itemKey: string) {
  if (druid.droppedEquipment.includes(itemKey)) return 'dropped' as const;
  if (!druid.shape) return 'retained' as const;
  return druid.shape.equipmentChoices?.find(choice => choice.itemKey === itemKey)?.mode ?? (druid.shape.equipmentChoices ? 'unconfirmed' as const : 'merged' as const);
}
