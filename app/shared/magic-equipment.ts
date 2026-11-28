import type { EquipmentData } from '../src/engine/types.js';

/** Stable, portable rule IDs for enhanced equipment; mundane rule data stays intact. */
export function enhancedEquipmentId(baseId: string, bonus: number): string {
  return bonus ? `enhanced:${baseId}:${bonus}` : baseId;
}

export function equipmentEnhancement(id: string | null | undefined): { baseId: string; bonus: number } | null {
  const match = /^enhanced:([^:]+):([1-9]|10)$/.exec(id ?? '');
  return match ? { baseId: match[1], bonus: Number(match[2]) } : null;
}

export function baseEquipmentId(id: string): string {
  return equipmentEnhancement(id)?.baseId ?? id;
}

export function matchesEquipmentSearch(item: Pick<EquipmentData, 'id' | 'name_en' | 'name_zh'>, query: string): boolean {
  const compact = query.toLowerCase().replace(/\s+/g, '');
  const bonus = /\+(\d+)/.exec(compact);
  if (bonus && (equipmentEnhancement(item.id)?.bonus ?? 0) !== Number(bonus[1])) return false;
  const name = compact.replace(/\+\d+/, '');
  return (item.name_en + ' ' + (item.name_zh ?? '') + ' ' + item.id).toLowerCase().replace(/\s+/g, '').includes(name);
}

export function enhanceEquipment<T extends EquipmentData>(base: T, bonus: number): T {
  if (!Number.isInteger(bonus) || bonus < 1 || bonus > 10 || !['weapon', 'armor'].includes(base.category)) {
    throw new Error('Only weapons, armor and shields support an enhancement bonus');
  }
  return { ...base, id: enhancedEquipmentId(base.id, bonus),
    name_en: `${base.name_en} +${bonus}`, name_zh: `${base.name_zh || base.name_en} +${bonus}`,
    enhancement_bonus: bonus, base_equipment_id: base.id,
    armor_class: base.category === 'armor' && base.armor_class != null ? base.armor_class + bonus : base.armor_class,
    // A magic item's price is determined by the DM, rather than its mundane base price.
    cost_cp: 0,
  };
}

export const MAX_SPELL_SAVE_DC_BONUS = 10;

export interface InventoryItemDetails {
  magical?: boolean;
  rarity?: 'common' | 'uncommon' | 'rare' | 'very-rare' | 'legendary' | 'artifact' | 'custom';
  requiresAttunement?: boolean;
  attuned?: boolean;
  spellSaveDcBonus?: number;
  charges?: { current: number; max: number; recharge?: string };
}

export function readItemDetails(value: string | null | undefined): InventoryItemDetails {
  try { return value ? JSON.parse(value) as InventoryItemDetails ?? {} : {}; } catch { return {}; }
}
