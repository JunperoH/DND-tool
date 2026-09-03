import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';

const here = dirname(fileURLToPath(import.meta.url));
const databasePath = resolve(here, '../../data/generated/dnd5e.db');
const SQL = await initSqlJs();
const db = new SQL.Database(readFileSync(databasePath));

function scalar(sql: string, params: Array<string | number> = []): number {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    assert.ok(statement.step(), `query returned no row: ${sql}`);
    return Number(statement.get()[0]);
  } finally {
    statement.free();
  }
}

const sources = ['xgte2017', 'tcoe2020', 'mtof2018', 'vgm2016', 'motm2022', 'ftod2021', 'gotg2023'];
for (const source of sources) {
  assert.ok(
    scalar(`SELECT COUNT(*) FROM source_documents WHERE id=(
      SELECT source_document_id FROM entity_provenance WHERE source_document_id LIKE 'community-aurora-%'
        AND entity_id IN (
          SELECT id FROM subclasses WHERE source=?
          UNION SELECT id FROM races WHERE source=?
          UNION SELECT id FROM feats WHERE source=?
          UNION SELECT id FROM spells WHERE source=?
          UNION SELECT id FROM backgrounds WHERE source=?
          UNION SELECT id FROM classes WHERE source=?
        ) LIMIT 1
    )`, [source, source, source, source, source, source]) >= 1,
    `missing source provenance for ${source}`,
  );
}

assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE id='aberrant-mind' AND class_id='sorcerer'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE id='hexblade' AND class_id='warlock'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE source='xgte2017'"), 31);
assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE id='mastermind' AND class_id='rogue'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE id='swashbuckler' AND class_id='rogue'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE id='storm-sorcery' AND class_id='sorcerer'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subraces WHERE source='mtof2018'"), 16);
assert.equal(scalar("SELECT COUNT(*) FROM subraces WHERE source='mtof2018' AND name_en='Duergar'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subraces WHERE source='mtof2018' AND name_en='Deep Gnome'"), 1);
assert.equal(scalar(`SELECT COUNT(*) FROM race_trait_links l
  JOIN race_traits t ON t.id=l.trait_id
  WHERE l.subrace_id='mtof2018-duergar' AND t.name_en='Sunlight Sensitivity'`), 1);
assert.equal(scalar("SELECT COUNT(*) FROM feats WHERE source='mtof2018' AND name_en='Svirfneblin Magic'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subclasses WHERE source='xgte2017' AND name_en='Circle of Dreams'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM subraces WHERE source='mtof2018' AND name_en='Tiefling (Baalzebul)'"), 1);
assert.equal(scalar("SELECT COUNT(*) FROM spell_lists WHERE owner_type='subclass' AND owner_id='hexblade'"), 10);
assert.equal(scalar("SELECT COUNT(*) FROM feature_choices WHERE owner_id IN (SELECT id FROM class_features WHERE subclass_id='aberrant-mind') AND choice_type='Spell'"), 11);
assert.ok(scalar("SELECT COUNT(*) FROM spell_classes WHERE class_id='artificer'") >= 90);
assert.ok(scalar("SELECT COUNT(*) FROM feature_choices WHERE id LIKE 'choice--optional--tcoe2020--%'") >= 30);
assert.ok(scalar(`SELECT COUNT(DISTINCT option_id) FROM feature_choice_options
  WHERE choice_id IN (
    SELECT id FROM feature_choices WHERE owner_id IN (
      SELECT id FROM class_features WHERE class_id='artificer' AND name_en='Infuse Item'
    )
  ) AND option_type='class_feature'`) >= 30);
assert.equal(scalar("SELECT COUNT(*) FROM races WHERE name_en='Aasimar' AND source IN ('vgm2016','motm2022')"), 2);
assert.equal(scalar(`SELECT COUNT(*) FROM class_features f
  JOIN subclasses s ON s.id=f.subclass_id
  WHERE s.source IN ('xgte2017','tcoe2020','ftod2021','gotg2023')
    AND f.level < s.unlock_level`), 0);

console.log('expansion content tests passed');
