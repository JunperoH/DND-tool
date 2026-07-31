import { Router } from 'express';
import { getDnd5eDb } from '../db.js';
import { auditRuleDatabase } from '../rule-diagnostics.js';

const router = Router();

// GET /api/rules/diagnostics — full PHB rule relation coverage report.
router.get('/diagnostics', (_req, res) => {
  const audit = auditRuleDatabase(getDnd5eDb());
  res.status(audit.ready ? 200 : 422).json(audit);
});

export default router;
