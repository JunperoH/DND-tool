import type { Database } from 'sql.js';
import { getDnd5eDb, queryAll, queryOne } from './db.js';
import {
  CHARACTER_DATA_VERSION,
  CHARACTER_EXPORT_FORMAT,
  CHARACTER_MAIN_FIELDS,
  CHARACTER_RELATION_FIELDS,
  type CharacterExportDocument,
  type CharacterPatchDocument,
  type CharacterRecord,
} from '../shared/character-document.js';

export { CHARACTER_DATA_VERSION, CHARACTER_EXPORT_FORMAT };
export type CharacterPayload = CharacterPatchDocument;

function insertRelations(db: Database, characterId: number, payload: CharacterPayload) {
  const classes = payload._classes;
  if (classes) {
    for (const cls of classes) {
      db.run(`
        INSERT INTO character_classes (
          character_id, class_id, subclass_id, level,
          hit_die_rolls, spellcasting_ability
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [
        characterId, cls.class_id, cls.subclass_id ?? null, cls.level ?? 1,
        cls.hit_die_rolls ?? null, cls.spellcasting_ability ?? null,
      ]);
    }
  }

  const levelChoices = payload._level_choices;
  if (levelChoices) {
    for (const choice of levelChoices) {
      db.run(`
        INSERT INTO character_level_choices (
          character_id, class_id, level, choice_type,
          ability_scores_json, feat_id, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, choice.class_id, choice.level, choice.choice_type,
        choice.ability_scores_json ?? null, choice.feat_id ?? null,
        choice.notes ?? null,
      ]);
    }
  }

  const spells = payload._spells;
  if (spells) {
    for (const spell of spells) {
      db.run(`
        INSERT INTO character_spells (
          character_id, spell_id, is_prepared, is_always_prepared
        ) VALUES (?, ?, ?, ?)
      `, [
        characterId, spell.spell_id, spell.is_prepared ?? 0,
        spell.is_always_prepared ?? 0,
      ]);
    }
  }

  const inventory = payload._inventory;
  if (inventory) {
    for (const item of inventory) {
      db.run(`
        INSERT INTO character_inventory (
          character_id, equipment_id, custom_name, quantity,
          is_equipped, notes
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [
        characterId, item.equipment_id ?? null, item.custom_name ?? null,
        item.quantity ?? 1, item.is_equipped ?? 0, item.notes ?? null,
      ]);
    }
  }

  const features = payload._features;
  if (features) {
    for (const feature of features) {
      db.run(`
        INSERT INTO character_features (
          character_id, feature_id, name, description,
          source_type, is_custom, level_gained
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, feature.feature_id ?? null, feature.name ?? '',
        feature.description ?? null, feature.source_type ?? null,
        feature.is_custom ?? 0, feature.level_gained ?? null,
      ]);
    }
  }

  const ruleChoices = payload._rule_choices;
  if (ruleChoices) {
    for (const choice of ruleChoices) {
      db.run(`
        INSERT INTO character_rule_choices (
          character_id, choice_id, option_type, option_id,
          owner_type, owner_id, class_id, level, name, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, choice.choice_id, choice.option_type, choice.option_id,
        choice.owner_type ?? null, choice.owner_id ?? null,
        choice.class_id ?? null, choice.level ?? 0, choice.name ?? null,
        choice.metadata_json ?? null,
      ]);
    }
  }
}

function replaceRelations(db: Database, characterId: number, payload: CharacterPayload) {
  let hasRelations = false;
  for (const [field, table] of CHARACTER_RELATION_FIELDS) {
    if (!Object.hasOwn(payload, field)) continue;
    hasRelations = true;
    db.run(`DELETE FROM ${table} WHERE character_id = ?`, [characterId]);
  }
  if (hasRelations) insertRelations(db, characterId, payload);
}

export function createCharacterRecord(
  db: Database,
  payload: CharacterPayload,
): number {
  const now = new Date().toISOString();
  const defaults: CharacterPayload = {
    name: '未命名角色',
    rule_version: 'phb2014',
    level: 1,
    ability_scores_json: '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
    gold: 0,
    silver: 0,
    copper: 0,
    data_version: CHARACTER_DATA_VERSION,
  };
  const values = CHARACTER_MAIN_FIELDS.map(
    (field) => payload[field] ?? defaults[field] ?? null,
  );

  db.run('BEGIN');
  try {
    db.run(`
      INSERT INTO characters (${CHARACTER_MAIN_FIELDS.join(', ')}, created_at, updated_at)
      VALUES (${CHARACTER_MAIN_FIELDS.map(() => '?').join(', ')}, ?, ?)
    `, [...values, now, now]);
    const id = Number(queryOne(db, 'SELECT last_insert_rowid() AS id')?.id);
    insertRelations(db, id, payload);
    db.run('COMMIT');
    return id;
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export function updateCharacterRecord(
  db: Database,
  characterId: number,
  payload: CharacterPayload,
) {
  const assignments: string[] = [];
  const values: unknown[] = [];
  for (const field of CHARACTER_MAIN_FIELDS) {
    if (Object.hasOwn(payload, field)) {
      assignments.push(`${field} = ?`);
      values.push(payload[field] ?? null);
    }
  }

  db.run('BEGIN');
  try {
    if (assignments.length > 0) {
      assignments.push('updated_at = ?');
      values.push(new Date().toISOString(), characterId);
      db.run(
        `UPDATE characters SET ${assignments.join(', ')} WHERE id = ?`,
        values,
      );
    }
    replaceRelations(db, characterId, payload);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export function loadCharacterRecord(
  db: Database,
  characterId: number,
  enrich = true,
): CharacterRecord | null {
  const row = queryOne(db, 'SELECT * FROM characters WHERE id = ?', [characterId]);
  if (!row) return null;
  const character = row as unknown as CharacterRecord;

  character.classes = queryAll(
    db,
    'SELECT * FROM character_classes WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['classes'];
  character.levelChoices = queryAll(
    db,
    `SELECT * FROM character_level_choices
     WHERE character_id = ? ORDER BY level, id`,
    [characterId],
  ) as unknown as CharacterRecord['levelChoices'];
  character.features = queryAll(
    db,
    `SELECT * FROM character_features
     WHERE character_id = ? ORDER BY level_gained, id`,
    [characterId],
  ) as unknown as CharacterRecord['features'];
  character.ruleChoices = queryAll(
    db,
    `SELECT * FROM character_rule_choices
     WHERE character_id = ? ORDER BY level, choice_id, id`,
    [characterId],
  ) as unknown as CharacterRecord['ruleChoices'];
  character.spells = queryAll(
    db,
    'SELECT * FROM character_spells WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['spells'];
  character.inventory = queryAll(
    db,
    'SELECT * FROM character_inventory WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['inventory'];

  if (!enrich) return character;
  const ruleDb = getDnd5eDb();
  for (const spell of character.spells) {
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, level, school_id, casting_time, range,
             components, material, duration, concentration, ritual, desc_zh
      FROM spells WHERE id = ?
    `, [spell.spell_id]);
    if (rule) Object.assign(spell, rule);
  }
  for (const item of character.inventory) {
    if (!item.equipment_id) continue;
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, category, subcategory, weight, cost_cp,
             damage_dice, damage_type_id, properties_json, armor_class,
             dex_bonus_max, stealth_disadvantage, str_minimum
      FROM equipment WHERE id = ?
    `, [item.equipment_id]);
    if (rule) Object.assign(item, rule);
  }
  return character;
}

export function toPortablePayload(character: CharacterRecord): CharacterPayload {
  const payload = Object.fromEntries(
    CHARACTER_MAIN_FIELDS
      .filter((field) => Object.hasOwn(character, field))
      .map((field) => [field, character[field]]),
  ) as CharacterPayload;
  payload._classes = character.classes.map((row) => ({
    class_id: row.class_id,
    subclass_id: row.subclass_id,
    level: row.level,
    hit_die_rolls: row.hit_die_rolls,
    spellcasting_ability: row.spellcasting_ability,
  }));
  payload._level_choices = character.levelChoices.map((row) => ({
    class_id: row.class_id,
    level: row.level,
    choice_type: row.choice_type,
    ability_scores_json: row.ability_scores_json,
    feat_id: row.feat_id,
    notes: row.notes,
  }));
  payload._features = character.features.map((row) => ({
    feature_id: row.feature_id,
    name: row.name,
    description: row.description,
    source_type: row.source_type,
    is_custom: row.is_custom,
    level_gained: row.level_gained,
  }));
  payload._rule_choices = character.ruleChoices.map((row) => ({
    choice_id: row.choice_id,
    option_type: row.option_type,
    option_id: row.option_id,
    owner_type: row.owner_type,
    owner_id: row.owner_id,
    class_id: row.class_id,
    level: row.level,
    name: row.name,
    metadata_json: row.metadata_json,
  }));
  payload._spells = character.spells.map((row) => ({
    spell_id: row.spell_id,
    is_prepared: row.is_prepared,
    is_always_prepared: row.is_always_prepared,
  }));
  payload._inventory = character.inventory.map((row) => ({
    equipment_id: row.equipment_id,
    custom_name: row.custom_name,
    quantity: row.quantity,
    is_equipped: row.is_equipped,
    notes: row.notes,
  }));
  return payload;
}

export function makeExportDocument(character: CharacterRecord): CharacterExportDocument {
  return {
    format: CHARACTER_EXPORT_FORMAT,
    version: CHARACTER_DATA_VERSION,
    exportedAt: new Date().toISOString(),
    character: toPortablePayload(character),
  };
}
