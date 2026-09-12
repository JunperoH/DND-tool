"""Rebuilding the Swords choice restores exactly the two installed PHB styles."""
import sqlite3
import sys
import unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
from import_aurora_expansions import materialize_swords_styles
import import_phb2014 as phb
CHOICE = 'choice--class-feature--swords-fighting-style-lvl3--3--1'
class SwordsStylesTests(unittest.TestCase):
    def test_materialization_is_scoped_and_idempotent(self):
        conn = sqlite3.connect(':memory:')
        with sqlite3.connect((ROOT / 'data/generated/dnd5e.db').as_uri()+'?mode=ro',uri=True) as source:
            source.backup(conn)
        conn.execute('PRAGMA foreign_keys=ON')
        others = conn.execute('SELECT * FROM feature_choice_options WHERE choice_id != ? ORDER BY choice_id,option_id',(CHOICE,)).fetchall()
        conn.execute('DELETE FROM feature_choice_options WHERE choice_id=?',(CHOICE,))
        materialize_swords_styles(conn)
        self.assertEqual(conn.execute('SELECT name_zh FROM feature_choices WHERE id=?',(CHOICE,)).fetchone()[0],'战斗风格（剑舞学院）')
        first = conn.execute('SELECT * FROM feature_choice_options WHERE choice_id=? ORDER BY option_id',(CHOICE,)).fetchall()
        self.assertEqual([row[2] for row in first],['fighter-fighting-style-dueling','fighter-fighting-style-two-weapon-fighting'])
        materialize_swords_styles(conn)
        self.assertEqual(first,conn.execute('SELECT * FROM feature_choice_options WHERE choice_id=? ORDER BY option_id',(CHOICE,)).fetchall())
        self.assertEqual(others,conn.execute('SELECT * FROM feature_choice_options WHERE choice_id != ? ORDER BY choice_id,option_id',(CHOICE,)).fetchall())
        preserved = phb.non_phb_snapshot(conn)['feature_choice_options']
        self.assertTrue(all(row in preserved for row in first))
        self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(),[])
        conn.close()
if __name__ == '__main__': unittest.main()
