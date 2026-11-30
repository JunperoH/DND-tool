import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';
import {
  attachRuleRelations,
  attachRuleRelationsToAll,
} from '../rule-relations.js';
import { subraceOverrides } from '../../src/engine/ancestry.js';

const router = Router();

// GET /api/races/traits/:traitId — one resolved race/subrace trait
router.get('/traits/:traitId', (req, res) => {
  const db = getDnd5eDb();
  const trait = queryOne(db, `SELECT * FROM race_traits WHERE id = ?`, [req.params.traitId]);
  if (!trait) { res.status(404).json({ error: 'Race trait not found' }); return; }
  attachRuleRelations(db, trait, 'race_trait');
  res.json(trait);
});

// GET /api/races — list all races with subraces
router.get('/', (_req, res) => {
  const db = getDnd5eDb();
  const races = queryAll(db, `
    SELECT id, index_key, source, name_en, name_zh, speed, size,
           ability_bonuses_json, languages_json, traits_json, subraces_json,
           size_desc_zh, age_desc_zh, alignment_desc_zh, language_desc_zh,
           is_customizable
    FROM races ORDER BY name_en
  `);

  // Attach subraces to each race
  for (const race of races) {
    const subraces = queryAll(db,
      `SELECT * FROM subraces WHERE race_id = ?`,
      [race.id as string]
    );
    race.subraces = subraces;
  }

  res.json(races);
});

// GET /api/races/:id — single race with subraces and traits
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const race = queryOne(db, `SELECT * FROM races WHERE id = ?`, [req.params.id]);
  if (!race) { res.status(404).json({ error: 'Race not found' }); return; }
  attachRuleRelations(db, race, 'race');

  race.subraces = queryAll(db,
    `SELECT * FROM subraces WHERE race_id = ?`, [req.params.id]
  );
  race.traits = attachRuleRelationsToAll(
    db,
    queryAll(db, `
      SELECT rt.*, 0 AS inherited
      FROM race_trait_links l
      JOIN race_traits rt ON rt.id = l.trait_id
      WHERE l.race_id = ?
      GROUP BY rt.id
      ORDER BY MIN(l.display_order), rt.id
    `, [req.params.id]),
    'race_trait',
  );
  for (const subrace of race.subraces as Record<string, unknown>[]) {
    attachRuleRelations(db, subrace, 'subrace');
    const replaced = subraceOverrides(subrace).replaceTraits ?? [];
    subrace.traits = attachRuleRelationsToAll(
      db,
      queryAll(db, `
        SELECT rt.*,
               MAX(CASE WHEN l.race_id = ? THEN 1 ELSE 0 END) AS inherited
        FROM race_trait_links l
        JOIN race_traits rt ON rt.id = l.trait_id
        WHERE l.race_id = ? OR l.subrace_id = ?
        GROUP BY rt.id
        ORDER BY inherited DESC, MIN(l.display_order), rt.id
      `, [req.params.id, req.params.id, subrace.id]).filter(trait => !replaced.includes(String(trait.id))),
      'race_trait',
    );
  }

  res.json(race);
});

export default router;
