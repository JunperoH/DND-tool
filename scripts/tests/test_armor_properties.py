"""Import actual 2014 equipment JSON, then verify all armor properties."""
import json
import sqlite3
import sys
import unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
from json_to_schema import import_equipment

class ArmorPropertiesTests(unittest.TestCase):
    def test_actual_equipment_import(self):
        with sqlite3.connect((ROOT/'data/generated/dnd5e.db').as_uri()+'?mode=ro', uri=True) as source:
            ddl = source.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='equipment'").fetchone()[0]
        with sqlite3.connect(':memory:') as rebuilt:
            rebuilt.execute(ddl)
            import_equipment(rebuilt)
            data = json.loads((ROOT/'data/external/5e-SRD-Equipment.json').read_text(encoding='utf-8'))
            armor = [item for item in data if item.get('equipment_category',{}).get('index') == 'armor']
            self.assertEqual(len(armor),13)
            self.assertEqual(sum(bool(item.get('stealth_disadvantage')) for item in armor),7)
            for item in armor:
                row = rebuilt.execute('SELECT stealth_disadvantage,str_minimum FROM equipment WHERE id=?',(item['index'],)).fetchone()
                self.assertEqual(row,(int(bool(item['stealth_disadvantage'])),item['str_minimum']),item['index'])

if __name__ == '__main__': unittest.main()
