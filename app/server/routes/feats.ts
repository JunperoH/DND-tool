import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';
import { attachRuleRelations } from '../rule-relations.js';

const router = Router();

const ABILITY_TARGETS: Record<string, string> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

function attachAbilityIncrease(
  db: ReturnType<typeof getDnd5eDb>,
  feat: Record<string, unknown>,
) {
  if (typeof feat.ability_increase_json === 'string'
      && feat.ability_increase_json.length > 0) {
    return feat;
  }

  const increases: Record<string, number> = {};
  const effects = queryAll(db, `
    SELECT target, value_json
    FROM rule_effects
    WHERE owner_type = 'feat'
      AND owner_id = ?
      AND effect_type = 'stat'
      AND operation = 'add'
  `, [feat.id]);

  for (const effect of effects) {
    const ability = ABILITY_TARGETS[String(effect.target ?? '').toLowerCase()];
    if (!ability || typeof effect.value_json !== 'string') continue;
    try {
      const value = Number(
        (JSON.parse(effect.value_json) as { value?: unknown }).value,
      );
      if (Number.isFinite(value) && value > 0) {
        increases[ability] = (increases[ability] ?? 0) + value;
      }
    } catch {
      // Ignore malformed effect payloads; validation reports them separately.
    }
  }
  if (Object.keys(increases).length > 0) {
    feat.ability_increase_json = JSON.stringify(increases);
  }
  return feat;
}

// GET /api/feats — list all feats
router.get('/', (_req, res) => {
  const db = getDnd5eDb();
  const feats = queryAll(db, `
    SELECT id, index_key, source, name_en, name_zh,
           prerequisite_en, prerequisite_zh,
           description_en, description_zh, ability_increase_json
    FROM feats ORDER BY name_en
  `).map((feat) => attachAbilityIncrease(db, feat));
  res.json(feats);
});

// GET /api/feats/:id — single feat with full details
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const feat = queryOne(db, `SELECT * FROM feats WHERE id = ?`, [req.params.id]);
  if (!feat) { res.status(404).json({ error: 'Feat not found' }); return; }
  attachAbilityIncrease(db, feat);
  attachRuleRelations(db, feat, 'feat');
  res.json(feat);
});

export default router;
