import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';
import {
  attachRuleRelations,
  attachRuleRelationsToAll,
} from '../rule-relations.js';

const router = Router();

// GET /api/classes — list all classes
router.get('/', (_req, res) => {
  const db = getDnd5eDb();
  const classes = queryAll(db, `
    SELECT id, index_key, source, name_en, name_zh, hit_die,
           spellcasting_ability_id, spellcasting_type,
           saving_throws_json, armor_prof_json, weapon_prof_json,
           tool_prof_desc_zh, skill_count, skill_options_json,
           multiclass_prereq_json, starting_equipment_json
    FROM classes ORDER BY name_en
  `);
  res.json(classes);
});

// GET /api/classes/:id — single class with subclasses and features
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const cls = queryOne(db, `SELECT * FROM classes WHERE id = ?`, [req.params.id]);
  if (!cls) { res.status(404).json({ error: 'Class not found' }); return; }
  attachRuleRelations(db, cls, 'class');

  cls.subclasses = attachRuleRelationsToAll(
    db,
    queryAll(db,
      `SELECT * FROM subclasses WHERE class_id = ? ORDER BY unlock_level`, [req.params.id]
    ),
    'subclass',
  );
  cls.features = attachRuleRelationsToAll(
    db,
    queryAll(db,
      `SELECT * FROM class_features WHERE class_id = ? ORDER BY level, id`, [req.params.id]
    ),
    'class_feature',
  );

  res.json(cls);
});

// GET /api/classes/:id/features?level=N — features up to a given level
router.get('/:id/features', (req, res) => {
  const db = getDnd5eDb();
  const maxLevel = parseInt(req.query.level as string, 10) || 20;
  const features = attachRuleRelationsToAll(
    db,
    queryAll(db, `
      SELECT * FROM class_features
      WHERE class_id = ? AND level <= ?
      ORDER BY level, id
    `, [req.params.id, maxLevel]),
    'class_feature',
  );
  res.json(features);
});

// GET /api/classes/:id/subclasses/:subId — single subclass with its features
router.get('/:id/subclasses/:subId', (req, res) => {
  const db = getDnd5eDb();
  const sub = queryOne(db,
    `SELECT * FROM subclasses WHERE id = ? AND class_id = ?`,
    [req.params.subId, req.params.id]
  );
  if (!sub) { res.status(404).json({ error: 'Subclass not found' }); return; }

  attachRuleRelations(db, sub, 'subclass');
  sub.features = attachRuleRelationsToAll(
    db,
    queryAll(db,
      `SELECT * FROM class_features WHERE subclass_id = ? ORDER BY level`,
      [req.params.subId]
    ),
    'class_feature',
  );

  res.json(sub);
});

export default router;
