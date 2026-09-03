import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';
import {
  attachRuleRelations,
  attachRuleRelationsToAll,
} from '../rule-relations.js';

const router = Router();

// GET /api/backgrounds — list all backgrounds
router.get('/', (_req, res) => {
  const db = getDnd5eDb();
  const backgrounds = attachRuleRelationsToAll(
    db,
    queryAll(db, `
      SELECT id, index_key, source, name_en, name_zh,
             skill_prof_json, tool_prof_desc_en, tool_prof_desc_zh,
             language_count, equipment_json,
             feature_name_en, feature_name_zh,
             feature_desc_en, feature_desc_zh
      FROM backgrounds ORDER BY name_en
    `),
    'background',
  );
  res.json(backgrounds);
});

// GET /api/backgrounds/:id — single background with full details
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const bg = queryOne(db, `SELECT * FROM backgrounds WHERE id = ?`, [req.params.id]);
  if (!bg) { res.status(404).json({ error: 'Background not found' }); return; }
  attachRuleRelations(db, bg, 'background');
  res.json(bg);
});

export default router;
