import { Router } from 'express';
import {
  getCharactersDb,
  queryAll,
  queryOne,
  saveCharactersDb,
} from '../db.js';
import {
  createCharacterRecord,
  applyCharacterAction,
  CharacterActionError,
  CharacterConflictError,
  loadCharacterRecord,
  normalizeArmor,
  makeExportDocument,
  toPortablePayload,
  updateCharacterRecord,
} from '../character-store.js';
import {
  characterExportDocumentSchema,
  characterActionSchema,
  characterPayloadSchema,
} from '../../shared/character-schema.js';
import type { CharacterPatchDocument } from '../../shared/character-document.js';
import { withCharacterDerivation } from '../character-derivation.js';

const router = Router();

function characterId(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function saveAndLoad(id: number) {
  saveCharactersDb();
  return withCharacterDerivation(loadCharacterRecord(getCharactersDb(), id));
}

// GET /api/characters — list all characters
router.get('/', (_req, res) => {
  const characters = queryAll(getCharactersDb(), `
    SELECT id, name, player_name, race_id, class_id, level,
           background_id, rule_version, data_version, created_at, updated_at
    FROM characters ORDER BY updated_at DESC
  `);
  res.json(characters);
});

// POST /api/characters/import — import a portable JSON document
router.post('/import', async (req, res) => {
  const parsedDocument = characterExportDocumentSchema.safeParse(req.body);
  if (!parsedDocument.success) {
    res.status(400).json({
      error: 'Unsupported character export document',
      details: parsedDocument.error.issues,
    });
    return;
  }
  const parsed = characterPayloadSchema.safeParse(parsedDocument.data.character);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }
  try {
    const id = createCharacterRecord(getCharactersDb(), parsed.data as CharacterPatchDocument);
    res.status(201).json(await saveAndLoad(id));
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Import failed' });
  }
});

// GET /api/characters/:id/export — export a portable, versioned JSON document
router.get('/:id/export', (req, res) => {
  const id = characterId(req.params.id);
  const character = id === null
    ? null
    : loadCharacterRecord(getCharactersDb(), id, false);
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  res.json(makeExportDocument(character));
});

// POST /api/characters/:id/copy — duplicate the complete character document
router.post('/:id/copy', async (req, res) => {
  const id = characterId(req.params.id);
  const source = id === null
    ? null
    : loadCharacterRecord(getCharactersDb(), id, false);
  if (!source) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const payload = toPortablePayload(source);
  const name = `${String(source.name)}（副本）`;
  payload.name = name;
  if (typeof payload.input_json === 'string') {
    try {
      const input = JSON.parse(payload.input_json) as Record<string, unknown>;
      input.characterName = name;
      payload.input_json = JSON.stringify(input);
    } catch {
      // Preserve legacy malformed input as-is; the main payload remains valid.
    }
  }
  try {
    const newId = createCharacterRecord(getCharactersDb(), payload);
    res.status(201).json(await saveAndLoad(newId));
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Copy failed' });
  }
});

// GET /api/characters/:id — one character with all related data
router.get('/:id', async (req, res) => {
  const id = characterId(req.params.id);
  const character = id === null ? null : loadCharacterRecord(getCharactersDb(), id);
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  res.json(await withCharacterDerivation(character));
});

// POST /api/characters — create a complete character
router.post('/', async (req, res) => {
  const parsed = characterPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }
  try {
    const id = createCharacterRecord(getCharactersDb(), parsed.data as CharacterPatchDocument);
    res.status(201).json(await saveAndLoad(id));
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Create failed' });
  }
});

// PUT /api/characters/:id — patch fields or atomically replace a full build
router.put('/:id', async (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  const parsed = characterPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }
  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: 'No valid fields to update' });
    return;
  }
  try {
    const revision = req.header('If-Match');
    const build = req.header('If-Unmodified-Build');
    if ([revision, build].some((value) => value !== undefined && !/^[1-9][0-9]*$/.test(value))) {
      res.status(400).json({ error: 'Invalid revision' }); return;
    }
    updateCharacterRecord(getCharactersDb(), id, parsed.data as CharacterPatchDocument, {
      revision: revision === undefined ? undefined : Number(revision), buildRevision: build === undefined ? undefined : Number(build),
    });
    res.json(await saveAndLoad(id));
  } catch (error) {
    res.status(error instanceof CharacterConflictError ? 409 : 500).json({ code: error instanceof CharacterConflictError ? 'character-conflict' : 'update-failed', error: error instanceof Error ? error.message : 'Update failed' });
  }
});

router.delete('/:id', (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  getCharactersDb().run('DELETE FROM characters WHERE id = ?', [id]);
  saveCharactersDb();
  res.json({ success: true, message: 'Character deleted' });
});

// POST /api/characters/:id/actions — the transactional runtime command boundary
router.post('/:id/actions', async (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  const parsed = characterActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid character action', details: parsed.error.issues });
    return;
  }
  try {
    applyCharacterAction(getCharactersDb(), id, parsed.data);
    res.json(await saveAndLoad(id));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Character action failed';
    res.status(error instanceof CharacterActionError ? 400 : 500).json({ error: message });
  }
});

// Runtime-oriented sub-resources remain available for later M5 controls.
router.post('/:id/classes', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { class_id, subclass_id, level, hit_die_rolls, spellcasting_ability } = req.body;
  db.run(`
    INSERT INTO character_classes (
      character_id, class_id, subclass_id, level, hit_die_rolls, spellcasting_ability
    ) VALUES (?, ?, ?, ?, ?, ?)
  `, [id, class_id, subclass_id ?? null, level ?? 1, hit_die_rolls ?? null, spellcasting_ability ?? null]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_classes WHERE id = ?', [rowId]));
});

router.post('/:id/spells', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { spell_id, is_prepared, is_always_prepared } = req.body;
  db.run(`
    INSERT INTO character_spells (
      character_id, spell_id, is_prepared, is_always_prepared
    ) VALUES (?, ?, ?, ?)
  `, [id, spell_id, is_prepared ?? 1, is_always_prepared ?? 0]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_spells WHERE id = ?', [rowId]));
});

router.delete('/:id/spells/:spellId', (req, res) => {
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  getCharactersDb().run(
    'DELETE FROM character_spells WHERE character_id = ? AND spell_id = ?',
    [id, req.params.spellId],
  );
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  res.json({ success: true });
});

router.post('/:id/inventory', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { equipment_id, custom_name, quantity, is_equipped, notes } = req.body;
  db.run(`
    INSERT INTO character_inventory (
      character_id, equipment_id, custom_name, quantity, is_equipped, notes
    ) VALUES (?, ?, ?, ?, ?, ?)
  `, [id, equipment_id ?? null, custom_name ?? null, quantity ?? 1, is_equipped ?? 0, notes ?? null]);
  normalizeArmor(db, id);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_inventory WHERE id = ?', [rowId]));
});

router.delete('/:id/inventory/:itemId', (req, res) => {
  const id = characterId(req.params.id);
  const itemId = characterId(req.params.itemId);
  if (id === null || itemId === null) { res.status(400).json({ error: 'Invalid id' }); return; }
  getCharactersDb().run(
    'DELETE FROM character_inventory WHERE id = ? AND character_id = ?',
    [itemId, id],
  );
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  res.json({ success: true });
});

router.post('/:id/features', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { feature_id, name, description, source_type, is_custom, level_gained } = req.body;
  db.run(`
    INSERT INTO character_features (
      character_id, feature_id, name, description, source_type, is_custom, level_gained
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [id, feature_id ?? null, name, description ?? null, source_type ?? null, is_custom ?? 0, level_gained ?? null]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_features WHERE id = ?', [rowId]));
});

router.post('/:id/level-choices', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { class_id, level, choice_type, ability_scores_json, feat_id, notes } = req.body;
  db.run(`
    INSERT INTO character_level_choices (
      character_id, class_id, level, choice_type, ability_scores_json, feat_id, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [id, class_id, level, choice_type, ability_scores_json ?? null, feat_id ?? null, notes ?? null]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_level_choices WHERE id = ?', [rowId]));
});

export default router;
