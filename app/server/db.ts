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
let lastCommittedBytes: Uint8Array | undefined;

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

function inspectCharacterDatabase(path: string) {
  let bytes: Buffer;
  try { bytes = readFileSync(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  let db: Database | undefined;
  try {
    if (bytes.length < 100 || bytes.subarray(0, 16).toString() !== 'SQLite format 3\0') {
      throw new Error('Missing SQLite database header');
    }
    db = new SQL.Database(bytes);
    if (queryOne(db, 'PRAGMA quick_check(1)')?.quick_check !== 'ok') throw new Error('SQLite integrity check failed');
    const columns = queryAll(db, 'PRAGMA table_info(characters)');
    if (!['id', 'name'].every(name => columns.some(column => column.name === name))) {
      throw new Error('Invalid character database schema');
    }
    return {db, bytes};
  } catch (cause) {
    db?.close();
    return {error: new Error(`Invalid character database: ${path}`, {cause})};
  }
}

function openCharacterDatabase(path: string) {
  const primary = inspectCharacterDatabase(path);
  if (primary?.db) return {db: primary.db, currentBytes: primary.bytes};
  const backup = inspectCharacterDatabase(`${path}.bak`);
  if (backup?.db) {
    console.warn('[DB] Restoring the verified character backup');
    return {db: backup.db};
  }
  if (primary || backup) {
    throw new Error('Character database recovery failed. No valid primary file or backup was found. Both files were preserved.', {
      cause: new AggregateError([primary?.error, backup?.error].filter(Boolean)),
    });
  }
  return {db: new SQL.Database()};
}

export async function initDatabases() {
  if (releaseCharacterFile) throw new Error('Character database is already open');
  releaseCharacterFile = acquireCharacterFile(CHARACTERS_DB_PATH);
  saveFailure = undefined;
  let rules: Database | undefined;
  let characters: Database | undefined;
  try {
    SQL = await initSqlJs();
    if (!existsSync(DND5E_DB_PATH)) {
      throw new Error(`dnd5e.db not found at ${DND5E_DB_PATH}\nRun "python scripts/json_to_schema.py && python scripts/apply_translations.py" first.`);
    }
    dnd5eDb = rules = new SQL.Database(readFileSync(DND5E_DB_PATH));
    console.log(`[DB] Loaded dnd5e.db from ${DND5E_DB_PATH}`);
    const {db, currentBytes} = openCharacterDatabase(CHARACTERS_DB_PATH);
    charactersDb = characters = db;
    const schemaPath = resolve(APP_DIR, 'schema', 'characters_schema.sql');
    charactersDb.run(readFileSync(schemaPath, 'utf-8'));
    migrateCharactersSchema();
    lastCommittedBytes = currentBytes;
    persistCharactersDb(currentBytes);
    console.log('[DB] Characters schema initialized');
    return { dnd5eDb, charactersDb };
  } catch (error) {
    try { characters?.close(); rules?.close(); }
    finally { releaseCharacterFile?.(); releaseCharacterFile = undefined; lastCommittedBytes = undefined; }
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
  persistCharactersDb();
}

function persistCharactersDb(unchangedBytes?: Buffer) {
  if (saveFailure) throw saveFailure;
  try {
    let data: Uint8Array;
    try { data = charactersDb.export(); }
    finally {
      // sql.js export reopens the connection and resets connection PRAGMAs.
      charactersDb.run('PRAGMA foreign_keys = ON');
    }
    if (queryOne(charactersDb, 'PRAGMA foreign_keys')?.foreign_keys !== 1) throw new Error('Foreign key protection could not be restored');
    if (!unchangedBytes?.equals(data)) writeCharacterFile(CHARACTERS_DB_PATH, data, lastCommittedBytes);
    lastCommittedBytes = data;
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
  } finally { releaseCharacterFile(); releaseCharacterFile = undefined; lastCommittedBytes = undefined; }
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
