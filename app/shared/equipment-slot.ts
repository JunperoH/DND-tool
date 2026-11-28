export function equipmentSlot(item: { category?: string | null; subcategory?: string | null } | null | undefined): 'shield' | 'armor' | null {
  if (item?.category !== 'armor') return null;
  return item.subcategory?.toLowerCase() === 'shield' ? 'shield' : 'armor';
}
