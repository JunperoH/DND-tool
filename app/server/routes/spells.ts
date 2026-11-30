import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';

const router = Router();

// GET /api/spells — list spells with optional filters
export function readSpellList({ level, classId, subclassId, school, backgroundId }: {
  level?: number; classId?: string; subclassId?: string; school?: string; backgroundId?: string;
}) {
  const db = getDnd5eDb();

  let sql = `
    SELECT DISTINCT s.id, s.index_key, s.name_en, s.name_zh, s.level, s.source,
           s.school_id, s.casting_time, s.range, s.components,
           s.material, s.duration, s.concentration, s.ritual,
           s.attack_type, m.name_zh AS school_name_zh
    FROM spells s
    LEFT JOIN magic_schools m ON s.school_id = m.id
  `;
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (level !== undefined) {
    conditions.push('s.level = ?');
    params.push(level);
  }
  if (school) {
    conditions.push('s.school_id = ?');
    params.push(school);
  }
  if (classId) {
    const lists = [subclassId
      ? `EXISTS (SELECT 1 FROM spell_lists WHERE spell_id = s.id AND owner_type = 'class' AND owner_id = ? AND access_type = 'class_list')`
      : 'EXISTS (SELECT 1 FROM spell_classes WHERE spell_id = s.id AND class_id = ?)'];
    params.push(classId);
    if (subclassId) {
      lists.push("EXISTS (SELECT 1 FROM spell_lists WHERE spell_id = s.id AND owner_type = 'subclass' AND owner_id = ?)");
      params.push(subclassId);
    }
    if (backgroundId) {
      lists.push("EXISTS (SELECT 1 FROM spell_lists WHERE spell_id = s.id AND owner_type = 'background' AND owner_id = ? AND access_type = 'expanded')");
      params.push(backgroundId);
    }
    conditions.push(`(${lists.join(' OR ')})`);
  }
  if (conditions.length > 0) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }
  sql += ' ORDER BY s.level, s.name_en';

  return queryAll(db, sql, params);
}

router.get('/', (req, res) => {
  const { level, class: classId, subclass: subclassId, school, background: backgroundId } = req.query;
  res.json(readSpellList({
    level: level === undefined ? undefined : parseInt(String(level), 10),
    classId: classId ? String(classId) : undefined,
    subclassId: subclassId ? String(subclassId) : undefined,
    school: school ? String(school) : undefined,
    backgroundId: backgroundId ? String(backgroundId) : undefined,
  }));
});

// GET /api/spells/:id — single spell with full details
router.get('/:id', (req, res) => {
  const db = getDnd5eDb();
  const spell = queryOne(db, `
    SELECT s.*, m.name_zh AS school_name_zh, m.name_en AS school_name_en
    FROM spells s
    LEFT JOIN magic_schools m ON s.school_id = m.id
    WHERE s.id = ?
  `, [req.params.id]);

  if (!spell) { res.status(404).json({ error: 'Spell not found' }); return; }

  // Get classes that can cast this spell
  spell.classes = queryAll(db,
    `SELECT c.id, c.name_en, c.name_zh FROM spell_classes sc
     JOIN classes c ON sc.class_id = c.id WHERE sc.spell_id = ?`,
    [req.params.id]
  );
  spell.lists = queryAll(db, `
    SELECT owner_type, owner_id, access_type, level_granted,
           always_prepared, source_document_id, source_locator
    FROM spell_lists
    WHERE spell_id = ?
    ORDER BY owner_type, owner_id, access_type
  `, [req.params.id]);

  res.json(spell);
});

export default router;
