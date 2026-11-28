import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import initSqlJs from 'sql.js';
import { acquireCharacterFile } from '../server/character-file.js';

const scratch = mkdtempSync(join(tmpdir(), 'dnd-save-integrity-'));
const path = join(scratch, 'characters.db');
process.env.CHARACTERS_DB_PATH = path;
const { initDatabases, closeDatabases, getCharactersDb, saveCharactersDb, queryAll, queryOne } = await import('../server/db.js');
try {
  const { charactersDb: db } = await initDatabases();
  assert.equal(queryOne(db, 'PRAGMA foreign_keys')?.foreign_keys, 1);
  assert.throws(() => acquireCharacterFile(path), /locked/);
  db.run("INSERT INTO characters(name) VALUES ('Save test')");
  const id = queryOne(db, 'SELECT id FROM characters')!.id as number;
  const relations = [
    ['character_classes', 'class_id', 'fighter'],
    ['character_features', 'name', 'Test feature'],
    ['character_spells', 'spell_id', 'shield'],
    ['character_inventory', 'equipment_id', 'longsword'],
  ];
  for (const [table, column, value] of relations) db.run(`INSERT INTO ${table}(character_id, ${column}) VALUES (?, ?)`, [id, value]);
  db.run("INSERT INTO character_level_choices(character_id,class_id,level,choice_type) VALUES (?, 'fighter',4,'asi')", [id]);
  db.run("INSERT INTO character_rule_choices(character_id,choice_id,option_type,option_id) VALUES (?, 'test','skill','athletics')", [id]);
  for (let i = 0; i < 3; i++) { saveCharactersDb(); assert.equal(queryOne(db, 'PRAGMA foreign_keys')?.foreign_keys, 1); }
  assert.throws(() => db.run("INSERT INTO character_inventory(character_id,equipment_id) VALUES (-1,'shield')"), /FOREIGN KEY/);
  db.run('DELETE FROM characters WHERE id=?', [id]);
  saveCharactersDb();
  for (const table of [...relations.map(r => r[0]), 'character_level_choices', 'character_rule_choices']) assert.equal(queryOne(db, `SELECT COUNT(*) AS n FROM ${table}`)?.n, 0, table);
  assert.deepEqual(queryAll(db, 'PRAGMA foreign_key_check'), []);
  const SQL = await initSqlJs();
  const previous = new SQL.Database(readFileSync(`${path}.bak`));
  assert.equal(queryOne(previous, 'SELECT COUNT(*) AS n FROM characters')?.n, 1, 'previous save is recoverable');
  previous.close();
  if (process.platform === 'win32') {
    // A reader may briefly deny replacement of either destination on Windows.
    // Exercise the actual save boundary; a temporary conflict must not poison it.
    for (const destination of [path + '.bak', path]) {
      const rename = fs.renameSync;
      let rejectedOnce = false;
      fs.renameSync = (from, to) => {
        if (String(to) === destination && !rejectedOnce) {
          rejectedOnce = true;
          throw Object.assign(new Error('Temporary Windows sharing conflict'), { code: 'EPERM' });
        }
        return rename(from, to);
      };
      syncBuiltinESMExports();
      try {
        db.run("INSERT INTO characters(name) VALUES ('Saved after temporary file conflict')");
        assert.doesNotThrow(saveCharactersDb, 'a temporary sharing conflict is retried before failing the service');
        assert(rejectedOnce, 'the test reached the real replacement boundary');
        assert.equal(queryOne(getCharactersDb(), 'PRAGMA foreign_keys')?.foreign_keys, 1);
        const saved = new SQL.Database(readFileSync(path));
        assert.equal(queryOne(saved, 'SELECT name FROM characters')?.name, 'Saved after temporary file conflict');
        saved.close();
        const backup = new SQL.Database(readFileSync(path + '.bak'));
        assert.equal(queryOne(backup, 'SELECT COUNT(*) AS n FROM characters')?.n, 0, 'backup is the prior durable state');
        backup.close();
      } finally {
        fs.renameSync = rename;
        syncBuiltinESMExports();
      }
      db.run('DELETE FROM characters');
      saveCharactersDb();
    }
  }
  const durable = readFileSync(path);
  rmSync(`${path}.bak`);
  mkdirSync(`${path}.bak`); // Simulate an occupied backup destination.
  db.run("INSERT INTO characters(name) VALUES ('Must not replace the saved file')");
  assert.throws(saveCharactersDb, /save failed/);
  assert.equal(queryOne(db, 'PRAGMA foreign_keys')?.foreign_keys, 1, 'protection survives failed save');
  assert.deepEqual(readFileSync(path), durable, 'failed replacement leaves the live file intact');
  assert.throws(getCharactersDb, /save failed/, 'divergent in-memory state cannot accept another request');
  closeDatabases();
  assert.deepEqual(readFileSync(path), durable, 'shutdown does not retry failed writes');
  assert.equal(existsSync(`${path}.lock`), false);
  rmSync(`${path}.bak`, { recursive: true });
  await initDatabases();
  assert.equal(queryOne(getCharactersDb(), 'SELECT COUNT(*) AS n FROM characters')?.n, 0, 'restart recovers last durable state');
  console.log('PASS save integrity: real export, cascade, FK enforcement, backup restore, failed replacement, fail-closed state, writer lock and restart');
} finally { closeDatabases(); rmSync(scratch, { recursive: true, force: true }); }
