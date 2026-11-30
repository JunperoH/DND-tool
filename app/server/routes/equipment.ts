import { Router } from 'express';
import { getDnd5eDb, queryAll } from '../db.js';
import { equipmentCatalogQuery, equipmentRule } from '../equipment-rules.js';
import { enhanceEquipment } from '../../shared/magic-equipment.js';
import type { EquipmentData } from '../../src/engine/types.js';
import { TOOL_PROFICIENCY_GEAR_IDS } from '../../src/lib/fixed-proficiencies.js';

const router = Router();

export function readEquipmentList(category?: unknown, includeMagic = false) {
  const db = getDnd5eDb();
  const { fields, join } = equipmentCatalogQuery(db);

  let sql = `
    SELECT id, index_key, source, name_en, name_zh, category, subcategory, description_en, description_zh,
           cost_cp, weight, damage_dice, damage_type_id,
           properties_json, weapon_range_json, armor_class, dex_bonus_max,
           stealth_disadvantage, str_minimum${fields}
    FROM equipment ${join}
  `;
  const params: unknown[] = [];
  if (category) {
    sql += category === 'tools'
      ? ` WHERE (category = ? OR id IN (${TOOL_PROFICIENCY_GEAR_IDS.map(() => '?').join(', ')}))`
      : ' WHERE category = ?';
    params.push(category as string);
    if (category === 'tools') params.push(...TOOL_PROFICIENCY_GEAR_IDS);
  }
  if (!includeMagic && !category) {
    sql += " WHERE category <> 'magic-item'";
  }
  sql += ' ORDER BY category, name_en';

  const items = queryAll(db, sql, params);
  return includeMagic ? items.flatMap(item => [item,
    ...(['weapon', 'armor'].includes(String(item.category)) ? [1, 2, 3].map(bonus => enhanceEquipment(item as unknown as EquipmentData, bonus)) : []),
  ]) : items;
}

// GET /api/equipment — list equipment with optional category filter
router.get('/', (req, res) => {
  res.json(readEquipmentList(req.query.category, req.query.includeMagic === 'true'));
});

// GET /api/equipment/categories — list all categories (MUST be before /:id)
router.get('/categories', (_req, res) => {
  const db = getDnd5eDb();
  res.json(queryAll(db, `SELECT * FROM equipment_categories ORDER BY name_en`));
});

// GET /api/equipment/:id — single equipment item
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const item = equipmentRule(db, req.params.id);
  if (!item) { res.status(404).json({ error: 'Equipment not found' }); return; }
  res.json(item);
});

export default router;
