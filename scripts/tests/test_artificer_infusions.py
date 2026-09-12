"""Correct the upstream select typo without rewriting saved choice identities."""
import sqlite3
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
from import_aurora_expansions import (
    DEFAULT_AURORA, PACKS, correct_artificer_infusion_schedule, import_artificer, validate,
)

CHOICE = 'choice--class-feature--artificer-infuse-item-lvl2--16--5'
OWNER = 'artificer--infuse-item--lvl2'


class ArtificerInfusionImportTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(':memory:')
        with sqlite3.connect((ROOT / 'data/generated/dnd5e.db').as_uri() + '?mode=ro', uri=True) as source:
            source.backup(self.conn)
        self.conn.execute('PRAGMA foreign_keys=ON')

    def tearDown(self):
        self.conn.close()

    def schedule(self):
        return self.conn.execute(
            "SELECT level,choose_count FROM feature_choices WHERE owner_id=? AND name_en LIKE 'Artificer Infusion (Level %' ORDER BY level",
            (OWNER,),
        ).fetchall()

    def test_correction_preserves_identity_options_and_unrelated_rows(self):
        self.conn.execute("UPDATE feature_choices SET level=16,name_en='Artificer Infusion (Level 16)',name_zh=NULL WHERE id=?", (CHOICE,))
        choices = self.conn.execute('SELECT * FROM feature_choices WHERE id<>? ORDER BY id', (CHOICE,)).fetchall()
        options = self.conn.execute('SELECT * FROM feature_choice_options ORDER BY choice_id,option_id').fetchall()
        correct_artificer_infusion_schedule(self.conn)
        self.assertEqual(self.schedule(), [(2, 4), (6, 2), (10, 2), (14, 2), (18, 2)])
        self.assertEqual(self.conn.execute('SELECT name_en,name_zh FROM feature_choices WHERE id=?', (CHOICE,)).fetchone(),
                         ('Artificer Infusion (Level 18)', '奇械师注法（18 级）'))
        corrected = self.conn.execute('SELECT * FROM feature_choices WHERE id=?', (CHOICE,)).fetchone()
        correct_artificer_infusion_schedule(self.conn)
        self.assertEqual(corrected, self.conn.execute('SELECT * FROM feature_choices WHERE id=?', (CHOICE,)).fetchone())
        self.assertEqual(choices, self.conn.execute('SELECT * FROM feature_choices WHERE id<>? ORDER BY id', (CHOICE,)).fetchall())
        self.assertEqual(options, self.conn.execute('SELECT * FROM feature_choice_options ORDER BY choice_id,option_id').fetchall())
        self.assertEqual(self.conn.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_actual_upstream_reimport_applies_correction_and_validator_detects_regression(self):
        path = DEFAULT_AURORA / 'supplements/tashas-cauldron-of-everything/class-artificer.xml'
        original = path.read_bytes()
        pack = next(pack for pack in PACKS if pack.code == 'tcoe2020')
        import_artificer(self.conn, [(pack, path, ET.fromstring(original))], 'test-local-reference')
        self.assertEqual(self.schedule(), [(2, 4), (6, 2), (10, 2), (14, 2), (18, 2)])
        self.assertEqual(path.read_bytes(), original)
        self.assertFalse(any('学习等级' in error for error in validate(self.conn)[1]))
        self.conn.execute('UPDATE feature_choices SET level=16 WHERE id=?', (CHOICE,))
        self.assertTrue(any('学习等级' in error for error in validate(self.conn)[1]))


if __name__ == '__main__':
    unittest.main()
