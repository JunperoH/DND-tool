import { Router } from 'express';
import { getDnd5eDb, queryAll } from '../db.js';

const router = Router();

// GET /api/skills — list all 18 skills with Chinese names
router.get('/', (_req, res) => {
  const db = getDnd5eDb();
  const skills = queryAll(db, `
    SELECT id, name_en, name_zh, ability_id
    FROM skills ORDER BY name_en
  `);
  res.json(skills);
});

export default router;
