import { Router } from 'express';
import { z } from 'zod';
import { getCharactersDb, getDnd5eDb, saveCharactersDb, queryAll, queryOne } from '../db.js';

const characterCreateSchema = z.object({
  name: z.string().optional().default('未命名角色'),
  level: z.number().min(1).optional().default(1),
  race_id: z.string().optional(),
  class_id: z.string().optional(),
  ability_scores_json: z.string().refine(
    (val) => { try { JSON.parse(val); return true; } catch { return false; } },
    { message: 'ability_scores_json must be valid JSON' },
  ).optional(),
  gold: z.number().min(0).optional().default(0),
  silver: z.number().min(0).optional().default(0),
  copper: z.number().min(0).optional().default(0),
}).passthrough();

const router = Router();

// GET /api/characters — list all characters
router.get('/', (_req, res) => {
  const db = getCharactersDb();
  const characters = queryAll(db, `
    SELECT id, name, player_name, race_id, class_id, level,
           background_id, rule_version, created_at, updated_at
    FROM characters ORDER BY updated_at DESC
  `);
  res.json(characters);
});

// GET /api/characters/:id — single character with all related data
router.get('/:id', (req, res) => {
  const db = getCharactersDb();
  const ruleDb = getDnd5eDb();
  const charId = parseInt(req.params.id, 10);

  const character = queryOne(db, `SELECT * FROM characters WHERE id = ?`, [charId]);
  if (!character) { res.status(404).json({ error: 'Character not found' }); return; }

  // Multi-class info
  character.classes = queryAll(db,
    `SELECT * FROM character_classes WHERE character_id = ?`, [charId]
  );

  // Level choices (ASI/Feats)
  character.levelChoices = queryAll(db,
    `SELECT * FROM character_level_choices WHERE character_id = ? ORDER BY level`, [charId]
  );

  // Features
  character.features = queryAll(db,
    `SELECT * FROM character_features WHERE character_id = ?`, [charId]
  );

  character.ruleChoices = queryAll(db,
    `SELECT * FROM character_rule_choices
     WHERE character_id = ? ORDER BY level, choice_id, id`,
    [charId]
  );

  // Spells
  character.spells = queryAll(db,
    `SELECT * FROM character_spells WHERE character_id = ?`, [charId]
  );

  // Enrich spells with rule data
  const spellList = character.spells as Array<Record<string, unknown>>;
  for (const cs of spellList) {
    const spellInfo = queryOne(ruleDb,
      `SELECT id, name_en, name_zh, level, school_id, casting_time, range, components,
              material, duration, concentration, ritual, desc_zh
       FROM spells WHERE id = ?`,
      [cs.spell_id as string]
    );
    if (spellInfo) Object.assign(cs, spellInfo);
  }

  // Inventory
  character.inventory = queryAll(db,
    `SELECT * FROM character_inventory WHERE character_id = ?`, [charId]
  );

  // Enrich inventory with rule data
  const invList = character.inventory as Array<Record<string, unknown>>;
  for (const item of invList) {
    if (item.equipment_id) {
      const equipInfo = queryOne(ruleDb,
        `SELECT id, name_en, name_zh, category, weight, cost_cp, damage_dice, damage_type_id,
                properties_json, armor_class, dex_bonus_max
         FROM equipment WHERE id = ?`,
        [item.equipment_id as string]
      );
      if (equipInfo) Object.assign(item, equipInfo);
    }
  }

  res.json(character);
});

// POST /api/characters — create a new character
router.post('/', (req, res) => {
  const parsed = characterCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }

  const db = getCharactersDb();
  const {
    name, player_name, rule_version, race_id, subrace_id,
    background_id, class_id, subclass_id, level,
    ability_scores_json, custom_ability_scores_json,
    max_hp, current_hp, proficiency_bonus,
    skill_prof_json, saving_throw_prof_json,
    armor_prof_json, weapon_prof_json, tool_prof_json, language_json,
    spellcasting_ability_id, spell_slots_total_json,
    custom_traits_json, gold, silver, copper, notes,
    // Extended data from wizard
    _classes, _level_choices, _spells, _inventory, _features, _rule_choices,
  } = parsed.data;

  const now = new Date().toISOString();
  db.run(`
    INSERT INTO characters (
      name, player_name, rule_version, race_id, subrace_id,
      background_id, class_id, subclass_id, level,
      ability_scores_json, custom_ability_scores_json,
      max_hp, current_hp, proficiency_bonus,
      skill_prof_json, saving_throw_prof_json,
      armor_prof_json, weapon_prof_json, tool_prof_json, language_json,
      spellcasting_ability_id, spell_slots_total_json,
      custom_traits_json, gold, silver, copper, notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    name || '未命名角色', player_name || null, rule_version || 'phb2014',
    race_id || null, subrace_id || null,
    background_id || null, class_id || null, subclass_id || null,
    level || 1,
    ability_scores_json || '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
    custom_ability_scores_json || null,
    max_hp || null, current_hp || null,
    proficiency_bonus || null,
    skill_prof_json || null, saving_throw_prof_json || null,
    armor_prof_json || null, weapon_prof_json || null,
    tool_prof_json || null, language_json || null,
    spellcasting_ability_id || null, spell_slots_total_json || null,
    custom_traits_json || null,
    gold || 0, silver || 0, copper || 0, notes || null,
    now, now
  ]);

  // Get the new character's ID
  const idResult = queryOne(db, `SELECT last_insert_rowid() AS id`);
  const newId = idResult?.id as number;

  // Save multi-class entries
  if (Array.isArray(_classes)) {
    for (const cls of _classes) {
      db.run(`
        INSERT INTO character_classes (character_id, class_id, subclass_id, level, hit_die_rolls)
        VALUES (?, ?, ?, ?, ?)
      `, [newId, cls.class_id, cls.subclass_id || null, cls.level || 1, null]);
    }
  }

  // Save ASI / feat choices at their database-derived class feature levels.
  if (Array.isArray(_level_choices)) {
    for (const choice of _level_choices) {
      db.run(`
        INSERT INTO character_level_choices (
          character_id, class_id, level, choice_type,
          ability_scores_json, feat_id, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        newId,
        choice.class_id,
        choice.level,
        choice.choice_type,
        choice.ability_scores_json || null,
        choice.feat_id || null,
        choice.notes || null,
      ]);
    }
  }

  // Save spells
  if (Array.isArray(_spells)) {
    for (const sp of _spells) {
      db.run(`
        INSERT INTO character_spells (character_id, spell_id, is_prepared, is_always_prepared)
        VALUES (?, ?, ?, ?)
      `, [
        newId,
        sp.spell_id,
        sp.is_prepared ?? 0,
        sp.is_always_prepared ?? 0,
      ]);
    }
  }

  // Save inventory
  if (Array.isArray(_inventory)) {
    for (const inv of _inventory) {
      db.run(`
        INSERT INTO character_inventory (character_id, equipment_id, quantity, is_equipped)
        VALUES (?, ?, ?, ?)
      `, [newId, inv.equipment_id || null, inv.quantity || 1, inv.is_equipped ?? 0]);
    }
  }

  // Save feature choices
  if (Array.isArray(_features)) {
    for (const feat of _features) {
      db.run(`
        INSERT INTO character_features (
          character_id, feature_id, name, description, source_type, level_gained
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [
        newId,
        feat.feature_id || null,
        feat.name || '',
        feat.description || null,
        feat.source_type || null,
        feat.level_gained ?? null,
      ]);
    }
  }

  // Save stable database choice/option IDs separately from display features.
  if (Array.isArray(_rule_choices)) {
    for (const choice of _rule_choices) {
      db.run(`
        INSERT INTO character_rule_choices (
          character_id, choice_id, option_type, option_id,
          owner_type, owner_id, class_id, level, name, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        newId,
        choice.choice_id,
        choice.option_type,
        choice.option_id,
        choice.owner_type || null,
        choice.owner_id || null,
        choice.class_id || null,
        choice.level || 0,
        choice.name || null,
        choice.metadata_json || null,
      ]);
    }
  }

  saveCharactersDb();

  const character = queryOne(db, `SELECT * FROM characters WHERE id = ?`, [newId]);
  res.status(201).json(character);
});

// PUT /api/characters/:id — update a character
router.put('/:id', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);

  const existing = queryOne(db, `SELECT id FROM characters WHERE id = ?`, [charId]);
  if (!existing) { res.status(404).json({ error: 'Character not found' }); return; }

  const fields = req.body;
  const allowedFields = [
    'name', 'player_name', 'race_id', 'subrace_id', 'background_id',
    'class_id', 'subclass_id', 'level',
    'ability_scores_json', 'custom_ability_scores_json',
    'max_hp', 'current_hp', 'temp_hp', 'hit_dice_used',
    'proficiency_bonus', 'custom_proficiency_bonus',
    'skill_prof_json', 'saving_throw_prof_json',
    'armor_prof_json', 'weapon_prof_json', 'tool_prof_json', 'language_json',
    'spellcasting_ability_id', 'spell_slots_total_json', 'spell_slots_used_json',
    'custom_traits_json', 'gold', 'silver', 'copper', 'notes'
  ];

  const sets: string[] = [];
  const params: unknown[] = [];

  for (const [key, value] of Object.entries(fields)) {
    if (allowedFields.includes(key)) {
      sets.push(`${key} = ?`);
      params.push(value);
    }
  }

  if (sets.length === 0) {
    res.status(400).json({ error: 'No valid fields to update' });
    return;
  }

  sets.push('updated_at = ?');
  params.push(new Date().toISOString());
  params.push(charId);

  db.run(`UPDATE characters SET ${sets.join(', ')} WHERE id = ?`, params);
  saveCharactersDb();

  const updated = queryOne(db, `SELECT * FROM characters WHERE id = ?`, [charId]);
  res.json(updated);
});

// DELETE /api/characters/:id — delete a character
router.delete('/:id', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);

  const existing = queryOne(db, `SELECT id FROM characters WHERE id = ?`, [charId]);
  if (!existing) { res.status(404).json({ error: 'Character not found' }); return; }

  db.run(`DELETE FROM characters WHERE id = ?`, [charId]);
  saveCharactersDb();

  res.json({ success: true, message: 'Character deleted' });
});

// ---- Sub-resources ----

// POST /api/characters/:id/classes — add a class (multi-class)
router.post('/:id/classes', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);
  const { class_id, subclass_id, level, hit_die_rolls, spellcasting_ability } = req.body;

  db.run(`
    INSERT INTO character_classes (character_id, class_id, subclass_id, level, hit_die_rolls, spellcasting_ability)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [charId, class_id, subclass_id || null, level || 1, hit_die_rolls || null, spellcasting_ability || null]);

  saveCharactersDb();
  const result = queryOne(db, `SELECT last_insert_rowid() AS id`);
  const entry = queryOne(db, `SELECT * FROM character_classes WHERE id = ?`, [result?.id]);
  res.status(201).json(entry);
});

// POST /api/characters/:id/spells — add a spell
router.post('/:id/spells', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);
  const { spell_id, is_prepared, is_always_prepared } = req.body;

  db.run(`
    INSERT INTO character_spells (character_id, spell_id, is_prepared, is_always_prepared)
    VALUES (?, ?, ?, ?)
  `, [charId, spell_id, is_prepared ?? 1, is_always_prepared ?? 0]);

  saveCharactersDb();
  const result = queryOne(db, `SELECT last_insert_rowid() AS id`);
  const entry = queryOne(db, `SELECT * FROM character_spells WHERE id = ?`, [result?.id]);
  res.status(201).json(entry);
});

// DELETE /api/characters/:id/spells/:spellId — remove a spell
router.delete('/:id/spells/:spellId', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);

  db.run(`DELETE FROM character_spells WHERE character_id = ? AND spell_id = ?`,
    [charId, req.params.spellId]);
  saveCharactersDb();
  res.json({ success: true });
});

// POST /api/characters/:id/inventory — add inventory item
router.post('/:id/inventory', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);
  const { equipment_id, custom_name, quantity, is_equipped, notes } = req.body;

  db.run(`
    INSERT INTO character_inventory (character_id, equipment_id, custom_name, quantity, is_equipped, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [charId, equipment_id || null, custom_name || null, quantity || 1, is_equipped ?? 0, notes || null]);

  saveCharactersDb();
  const result = queryOne(db, `SELECT last_insert_rowid() AS id`);
  const entry = queryOne(db, `SELECT * FROM character_inventory WHERE id = ?`, [result?.id]);
  res.status(201).json(entry);
});

// DELETE /api/characters/:id/inventory/:itemId — remove inventory item
router.delete('/:id/inventory/:itemId', (req, res) => {
  const db = getCharactersDb();
  const itemId = parseInt(req.params.itemId, 10);

  db.run(`DELETE FROM character_inventory WHERE id = ?`, [itemId]);
  saveCharactersDb();
  res.json({ success: true });
});

// POST /api/characters/:id/features — add a feature
router.post('/:id/features', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);
  const { feature_id, name, description, source_type, is_custom, level_gained } = req.body;

  db.run(`
    INSERT INTO character_features (character_id, feature_id, name, description, source_type, is_custom, level_gained)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [charId, feature_id || null, name, description || null, source_type || null, is_custom ?? 0, level_gained || null]);

  saveCharactersDb();
  const result = queryOne(db, `SELECT last_insert_rowid() AS id`);
  const entry = queryOne(db, `SELECT * FROM character_features WHERE id = ?`, [result?.id]);
  res.status(201).json(entry);
});

// POST /api/characters/:id/level-choices — record ASI/Feat choice
router.post('/:id/level-choices', (req, res) => {
  const db = getCharactersDb();
  const charId = parseInt(req.params.id, 10);
  const { class_id, level, choice_type, ability_scores_json, feat_id, notes } = req.body;

  db.run(`
    INSERT INTO character_level_choices (character_id, class_id, level, choice_type, ability_scores_json, feat_id, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [charId, class_id, level, choice_type, ability_scores_json || null, feat_id || null, notes || null]);

  saveCharactersDb();
  const result = queryOne(db, `SELECT last_insert_rowid() AS id`);
  const entry = queryOne(db, `SELECT * FROM character_level_choices WHERE id = ?`, [result?.id]);
  res.status(201).json(entry);
});

export default router;
