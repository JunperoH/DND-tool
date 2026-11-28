import type { Database } from 'sql.js';
import type { EquipmentData } from '../src/engine/types.js';
import { equipmentEnhancement, enhanceEquipment } from '../shared/magic-equipment.js';
import { queryOne } from './db.js';

export function equipmentCatalogQuery(db: Database): { fields: string; join: string } {
  const installed = queryOne(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='magic_item_rules'");
  if (!installed) return { fields: '', join: '' };
  return {
    fields: ', magic.item_type AS magic_type, magic.rarity AS magic_rarity, magic.attunement AS magic_attunement,'
      + ' magic.max_charges AS magic_max_charges, magic.recharge AS magic_recharge',
    join: 'LEFT JOIN magic_item_rules AS magic ON magic.equipment_id=equipment.id',
  };
}

export function equipmentRule(db: Database, id: string): (EquipmentData & { source?: string }) | null {
  const enhancement = equipmentEnhancement(id);
  const { fields, join } = equipmentCatalogQuery(db);
  const base = queryOne(db, "SELECT equipment.*" + fields + " FROM equipment " + join + " WHERE equipment.id = ?",
    [enhancement?.baseId ?? id]) as unknown as (EquipmentData & { source?: string }) | null;
  if (!base || enhancement && !['weapon', 'armor'].includes(base.category)) return null;
  return enhancement ? enhanceEquipment(base, enhancement.bonus) : base;
}
