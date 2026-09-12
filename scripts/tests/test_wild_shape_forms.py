"""The importer keeps the catalog complete and never replaces unrelated rule tables."""
import json
import shutil
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from import_wild_shape_forms import SOURCE, catalog, import_forms, verify_connection, verify_database


class WildShapeImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.forms = catalog()

    def test_scope_and_complete_source_text(self):
        forms = {form['id']: form for form in self.forms}
        self.assertEqual(len(forms), 91)
        self.assertEqual(sum(f['type'] == 'beast' for f in self.forms), 87)
        self.assertFalse(any('swarm' in key for key in forms))
        self.assertIn('tyrannosaurus-rex', forms)  # Catalog completeness differs from Wild Shape eligibility.
        self.assertEqual(forms['wolf']['actions'][0]['damage'][0]['formula'], '2d4+2')
        self.assertIn('DC 11 Strength', forms['wolf']['actions'][0]['descriptionEn'])
        self.assertIn('2d8', forms['giant-spider']['actions'][0]['descriptionEn'])
        self.assertEqual(len(forms['giant-spider']['actions'][0]['damage']), 1)  # Poison is a separate saving throw.
        self.assertEqual(forms['air-elemental']['speeds']['fly'], 90)
        self.assertTrue(forms['air-elemental']['hover'])
        self.assertEqual(forms['brown-bear']['maxHp'], 34)
        self.assertEqual(forms['brown-bear']['hitDice'], {'count': 4, 'sides': 10})
        self.assertIn('nonmagical', forms['fire-elemental']['resistances'][0])

    def test_idempotent_and_preserves_existing_rules(self):
        with sqlite3.connect(':memory:') as db:
            db.execute('CREATE TABLE existing_rules (id TEXT PRIMARY KEY, value TEXT)')
            db.execute("INSERT INTO existing_rules VALUES ('user-work', 'keep')")
            import_forms(db, self.forms)
            before = list(db.iterdump())
            import_forms(db, self.forms)
            self.assertEqual(list(db.iterdump()), before)
            verify_connection(db, self.forms)

    def test_failed_import_rolls_back_existing_catalog(self):
        with sqlite3.connect(':memory:') as db:
            import_forms(db, self.forms)
            before = list(db.iterdump())
            invalid = json.loads(json.dumps(self.forms))
            invalid[0]['maxHp'] = 999
            invalid.append(invalid[0])
            with self.assertRaisesRegex(ValueError, 'differ'):
                import_forms(db, invalid)
            self.assertEqual(list(db.iterdump()), before)

    def test_content_and_edition_are_pinned(self):
        with tempfile.TemporaryDirectory(prefix='dnd-wild-shape-source-') as scratch:
            copied = Path(scratch)
            for path in SOURCE.iterdir():
                if path.is_file():
                    shutil.copy2(path, copied / path.name)
            data = copied / '5e-SRD-Monsters.json'
            data.write_bytes(data.read_bytes() + b' ')
            with self.assertRaisesRegex(ValueError, 'hash mismatch'):
                catalog(copied)
            manifest = copied / 'PROVENANCE.json'
            info = json.loads(manifest.read_text())
            info['edition'] = '2024'
            manifest.write_text(json.dumps(info))
            with self.assertRaisesRegex(ValueError, '2014'):
                catalog(copied)

    def test_verifier_releases_its_database_handle(self):
        # Windows cannot clean up the temporary rebuild if the read-only verifier leaves SQLite open.
        with tempfile.TemporaryDirectory(prefix='dnd-wild-shape-verify-') as scratch:
            database = Path(scratch) / 'rules.db'
            with closing(sqlite3.connect(database)) as db:
                import_forms(db, self.forms)
                db.commit()
            verify_database(database)


if __name__ == '__main__':
    unittest.main()
