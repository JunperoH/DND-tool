import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';

const router = Router();

// GET /api/equipment — list equipment with optional category filter
router.get('/', (req, res) => {
  const db = getDnd5eDb();
  const { category } = req.query;

  let sql = `
    SELECT id, index_key, source, name_en, name_zh, category, subcategory,
           cost_cp, weight, damage_dice, damage_type_id,
           properties_json, weapon_range_json, armor_class, dex_bonus_max,
           stealth_disadvantage, str_minimum
    FROM equipment
  `;
  const params: unknown[] = [];
  if (category) {
    sql += ' WHERE category = ?';
    params.push(category as string);
  }
  sql += ' ORDER BY category, name_en';

  res.json(queryAll(db, sql, params));
});

// GET /api/equipment/categories — list all categories (MUST be before /:id)
router.get('/categories', (_req, res) => {
  const db = getDnd5eDb();
  res.json(queryAll(db, `SELECT * FROM equipment_categories ORDER BY name_en`));
});

// GET /api/equipment/:id — single equipment item
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const item = queryOne(db, `SELECT * FROM equipment WHERE id = ?`, [req.params.id]);
  if (!item) { res.status(404).json({ error: 'Equipment not found' }); return; }
  res.json(item);
});

export default router;
