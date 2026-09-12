"""The base importer must preserve ancestry alternatives as optional rows."""
import importlib.util
import sqlite3
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('importer',ROOT/'scripts/json_to_schema.py')
importer=importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)
class DragonAncestorOptions(unittest.TestCase):
 def test_imported_options_are_not_passives(self):
  with sqlite3.connect(':memory:') as db:
   db.executescript((ROOT/'schema/dnd5e_schema.sql').read_text(encoding='utf-8'))
   db.execute('PRAGMA foreign_keys=OFF')
   importer.import_class_features(db)
   rows=db.execute("select is_optional,feature_type from class_features where subclass_id='draconic' and id like 'dragon-ancestor-%'").fetchall()
   self.assertEqual(len(rows),10)
   self.assertEqual(set(rows),{(1,'subclass_option')})
   self.assertEqual(db.execute("select is_optional,feature_type from class_features where id='dragon-ancestor'").fetchone(),(0,'subclass'))
if __name__=='__main__':unittest.main()
