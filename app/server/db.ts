import initSqlJs, { type Database } from 'sql.js';
import { readFileSync, existsSync } from 'fs';
import { acquireCharacterFile, writeCharacterFile } from './character-file.js';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, '..');

let dnd5eDb: Database;
let charactersDb: Database;
let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let releaseCharacterFile: (() => void) | undefined;
let saveFailure: Error | undefined;

const CHARACTER_COLUMNS: Array<[string, string]> = [
  ['revision', 'INTEGER NOT NULL DEFAULT 1'],
  ['build_revision', 'INTEGER NOT NULL DEFAULT 1'],
  ['portrait_data_url', 'TEXT'],
  ['data_version', 'INTEGER NOT NULL DEFAULT 1'],
  ['input_json', 'TEXT'],
  ['computed_snapshot_json', 'TEXT'],
  ['custom_overrides_json', 'TEXT'],
  ['combat_state_json', 'TEXT'],
  ['death_save_successes', 'INTEGER NOT NULL DEFAULT 0'],
  ['death_save_failures', 'INTEGER NOT NULL DEFAULT 0'],
  ['pact_slots_used', 'INTEGER NOT NULL DEFAULT 0'],
  ['feature_resources_json', 'TEXT'],
  ['hit_dice_pools_json', 'TEXT'],
  ['life_status', "TEXT NOT NULL DEFAULT 'alive'"],
];

const CHARACTER_SPELL_COLUMNS: Array<[string, string]> = [
  ['casting_origin', 'TEXT'],
  ['spellcasting_source', 'TEXT'],
  ['grant_owner_type', 'TEXT'],
  ['grant_owner_id', 'TEXT'],
];

function migrateCharactersSchema() {
  const columns = new Set(
    queryAll(charactersDb, 'PRAGMA table_info(characters)')
      .map((column) => String(column.name)),
  );
  for (const [name, definition] of CHARACTER_COLUMNS) {
    if (!columns.has(name)) {
      charactersDb.run(`ALTER TABLE characters ADD COLUMN ${name} ${definition}`);
      if (name === 'life_status') {
        charactersDb.run(`UPDATE characters SET life_status = CASE
          WHEN COALESCE(current_hp, max_hp, 0) > 0 THEN 'alive'
          WHEN death_save_failures >= 3 THEN 'dead' ELSE 'dying' END`);
      }
    }
  }

  const spellColumns = new Set(
    queryAll(charactersDb, 'PRAGMA table_info(character_spells)')
      .map((column) => String(column.name)),
  );
  const inventoryColumns = queryAll(charactersDb, 'PRAGMA table_info(character_inventory)');
  if (!inventoryColumns.some((column) => column.name === 'item_details_json')) {
    charactersDb.run('ALTER TABLE character_inventory ADD COLUMN item_details_json TEXT');
  }
  if (!inventoryColumns.some((column) => column.name === 'custom_weight')) {
    charactersDb.run('ALTER TABLE character_inventory ADD COLUMN custom_weight REAL');
  }
  if (!inventoryColumns.some((column) => column.name === 'instance_id')) {
    charactersDb.run('ALTER TABLE character_inventory ADD COLUMN instance_id TEXT');
  }
  for (const [name, definition] of CHARACTER_SPELL_COLUMNS) {
    if (!spellColumns.has(name)) {
      charactersDb.run(`ALTER TABLE character_spells ADD COLUMN ${name} ${definition}`);
    }
  }
}

const CHARACTERS_DB_PATH = process.env.CHARACTERS_DB_PATH
  ? resolve(process.env.CHARACTERS_DB_PATH)
  : resolve(APP_DIR, 'data', 'characters.db');
const DND5E_DB_PATH = process.env.DND5E_DB_PATH
  ? resolve(process.env.DND5E_DB_PATH)
  : resolve(APP_DIR, '..', 'data', 'generated', 'dnd5e.db');

export async function initDatabases() {
  if (releaseCharacterFile) throw new Error('Character database is already open');
  SQL = await initSqlJs();
  releaseCharacterFile = acquireCharacterFile(CHARACTERS_DB_PATH);
  saveFailure = undefined;
  try {

  // Load dnd5e.db (read-only rule data)
  if (!existsSync(DND5E_DB_PATH)) {
    throw new Error(
      `dnd5e.db not found at ${DND5E_DB_PATH}\n` +
      `Run "python scripts/json_to_schema.py && python scripts/apply_translations.py" first.`
    );
  }
  const dnd5eBuffer = readFileSync(DND5E_DB_PATH);
  dnd5eDb = new SQL.Database(new Uint8Array(dnd5eBuffer));
  console.log(`[DB] Loaded dnd5e.db from ${DND5E_DB_PATH}`);

  // Load or create characters.db (read-write character data)
  if (existsSync(CHARACTERS_DB_PATH)) {
    const charBuffer = readFileSync(CHARACTERS_DB_PATH);
    charactersDb = new SQL.Database(new Uint8Array(charBuffer));
    console.log(`[DB] Loaded existing characters.db`);
  } else {
    charactersDb = new SQL.Database();
    console.log(`[DB] Created new characters.db`);
  }

  // Initialize characters schema
  const schemaPath = resolve(APP_DIR, 'schema', 'characters_schema.sql');
  const schema = readFileSync(schemaPath, 'utf-8');
  charactersDb.run(schema);
  migrateCharactersSchema();
  saveCharactersDb();
  console.log(`[DB] Characters schema initialized`);

  return { dnd5eDb, charactersDb };
  } catch (error) {
    releaseCharacterFile?.();
    releaseCharacterFile = undefined;
    throw error;
  }
}

export function getDnd5eDb(): Database {
  return dnd5eDb;
}

export function getCharactersDb(): Database {
  if (saveFailure) throw saveFailure;
  return charactersDb;
}

export function saveCharactersDb() {
  if (saveFailure) throw saveFailure;
  try {
    let data: Uint8Array;
    try { data = charactersDb.export(); }
    finally {
      // sql.js export reopens the connection and resets connection PRAGMAs.
      charactersDb.run('PRAGMA foreign_keys = ON');
    }
    if (queryOne(charactersDb, 'PRAGMA foreign_keys')?.foreign_keys !== 1) throw new Error('Foreign key protection could not be restored');
    writeCharacterFile(CHARACTERS_DB_PATH, data);
  } catch (cause) {
    console.error('[DB] Character file persistence failed:', cause);
    saveFailure = new Error('Character save failed. The last saved file is preserved. Restart the service before retrying.', { cause });
    throw saveFailure;
  }
}

export function closeDatabases() {
  if (!releaseCharacterFile) return;
  try {
    if (dnd5eDb) dnd5eDb.close();
    if (charactersDb) charactersDb.close(); // Successful writes are already durable; never retry a failed save here.
  } finally { releaseCharacterFile(); releaseCharacterFile = undefined; }
}

/**
 * Helper: run a SELECT query and return array of objects
 */
export function queryAll(db: Database, sql: string, params: unknown[] = []): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const results: Record<string, unknown>[] = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

/**
 * Helper: run a SELECT query and return single object or null
 */
export function queryOne(db: Database, sql: string, params: unknown[] = []): Record<string, unknown> | null {
  const results = queryAll(db, sql, params);
  return results.length > 0 ? results[0] : null;
}
