import { Router } from 'express';
import { getDnd5eDb, queryAll } from '../db.js';
import { auditRuleDatabase } from '../rule-diagnostics.js';

const router = Router();

router.get('/labels', (_req, res) => {
  res.json(queryAll(getDnd5eDb(), `
    SELECT id, name_en, name_zh FROM skills
    UNION ALL SELECT id, name_en, name_zh FROM languages
    UNION ALL SELECT id, name_en, name_zh FROM equipment
    UNION ALL SELECT id, name_en, name_zh FROM subraces
  `));
});

// GET /api/rules/diagnostics — full PHB rule relation coverage report.
router.get('/diagnostics', (_req, res) => {
  const audit = auditRuleDatabase(getDnd5eDb());
  res.status(audit.ready ? 200 : 422).json(audit);
});

export default router;
