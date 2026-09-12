/** Older rows acquire a portable key without a write during read/export. */
export function inventoryItemKey(item: { instance_id?: string | null; id?: number }, index = 0) {
  return item.instance_id || (item.id === undefined ? `unpersisted:${index}` : `legacy:${item.id}`);
}

export function inventoryItemLabel(inventory: { instance_id?: string | null; id?: number; equipment_id?: string | null; custom_name?: string | null; name_zh?: string | null; name_en?: string }[], key: string, zh: boolean) {
  const items = inventory.map((item, index) => ({ key: inventoryItemKey(item, index), name: item.custom_name || (zh ? item.name_zh || item.name_en : item.name_en || item.name_zh) || item.equipment_id || (zh ? '物品' : 'Item') }));
  const item = items.find(item => item.key === key);
  if (!item) return zh ? '物品' : 'Item';
  const duplicates = items.filter(other => other.name === item.name);
  return duplicates.length > 1 ? `${item.name} (${duplicates.findIndex(other => other.key === key) + 1})` : item.name;
}
