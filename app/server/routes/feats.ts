import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';
import { attachRuleRelations } from '../rule-relations.js';

const router = Router();

// GET /api/feats — list all feats
router.get('/', (_req, res) => {
  const db = getDnd5eDb();
  const feats = queryAll(db, `
    SELECT id, index_key, name_en, name_zh,
           prerequisite_en, prerequisite_zh,
           ability_increase_json
    FROM feats ORDER BY name_en
  `);
  res.json(feats);
});

// GET /api/feats/:id — single feat with full details
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const feat = queryOne(db, `SELECT * FROM feats WHERE id = ?`, [req.params.id]);
  if (!feat) { res.status(404).json({ error: 'Feat not found' }); return; }
  attachRuleRelations(db, feat, 'feat');
  res.json(feat);
});

export default router;
