import { Router } from 'express';
import { getDnd5eDb } from '../db.js';
import { getRuleLabels } from '../rule-labels.js';
import { auditRuleDatabase } from '../rule-diagnostics.js';
import { getWildShapeForms } from '../wild-shape-catalog.js';

const router = Router();

router.get('/wild-shape-forms', (_req, res) => {
  res.json(getWildShapeForms(getDnd5eDb()));
});

router.get('/labels', (_req, res) => {
  res.json(getRuleLabels(getDnd5eDb()));
});

// GET /api/rules/diagnostics — full PHB rule relation coverage report.
router.get('/diagnostics', (_req, res) => {
  const audit = auditRuleDatabase(getDnd5eDb());
  res.status(audit.ready ? 200 : 422).json(audit);
});

export default router;
