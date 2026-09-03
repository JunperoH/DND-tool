import { Router } from 'express';
import { resolveChoiceOptions } from '../choice-resolver.js';
import { getDnd5eDb } from '../db.js';

const router = Router();

// GET /api/rule-choices/:id/options
// Optional query:
//   maxSpellLevel=N  Override the derived spell-level ceiling.
//   exclude=a,b,c    Remove already-selected option IDs.
router.get('/:id/options', (req, res) => {
  const maxSpellLevelRaw = req.query.maxSpellLevel;
  const parsedMaxSpellLevel = typeof maxSpellLevelRaw === 'string'
    ? Number.parseInt(maxSpellLevelRaw, 10)
    : undefined;
  const exclude = typeof req.query.exclude === 'string'
    ? req.query.exclude.split(',').map((value) => value.trim()).filter(Boolean)
    : [];
  const enabledSources = typeof req.query.sources === 'string'
    ? req.query.sources.split(',').map((value) => value.trim()).filter(Boolean)
    : undefined;

  const result = resolveChoiceOptions(
    getDnd5eDb(),
    req.params.id,
    {
      maxSpellLevel: Number.isFinite(parsedMaxSpellLevel)
        ? parsedMaxSpellLevel
        : undefined,
      excludeOptionIds: exclude,
      enabledSources,
    },
  );

  if (!result) {
    res.status(404).json({ error: 'Rule choice not found' });
    return;
  }
  res.json(result);
});

export default router;
