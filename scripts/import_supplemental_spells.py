"""Install individually verified spell supplements into the 2014 rules database.

Run after building the base database. Existing PHB/expansion rebuilds preserve
these non-PHB rows. Descriptions are short authored summaries, not book text.
"""
import argparse
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_URL = 'https://www.dndbeyond.com/posts/1371-silvery-barbs-snatch-a-victory-from-the-jaws-of'


def import_spells(conn):
    conn.execute('''INSERT INTO source_documents
        (id,title,edition,publisher,release_year,repository_url,notes)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET notes=excluded.notes''',
        ('official-strixhaven-spell-summary', 'Strixhaven: A Curriculum of Chaos',
         '5e 2014', 'Wizards of the Coast', 2021, SOURCE_URL,
         'Silvery Barbs metadata and authored bilingual summary; verified against the public D&D Beyond spell spotlight. Chinese name is a local translation.'))
    conn.execute('''INSERT INTO spells
        (id,index_key,source,name_en,name_zh,level,school_id,casting_time,range,
         components,duration,concentration,ritual,desc_en,desc_zh,url)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET source=excluded.source,name_en=excluded.name_en,
        name_zh=excluded.name_zh,level=excluded.level,school_id=excluded.school_id,
        casting_time=excluded.casting_time,range=excluded.range,components=excluded.components,
        duration=excluded.duration,concentration=excluded.concentration,ritual=excluded.ritual,
        desc_en=excluded.desc_en,desc_zh=excluded.desc_zh,url=excluded.url''',
        ('silvery-barbs', 'silvery-barbs', 'scc2021', 'Silvery Barbs', '锐言术',
         1, 'enchantment', '1 reaction', '60 feet', json.dumps(['V']), 'Instantaneous', 0, 0,
         'Rules summary: React to a visible creature within 60 feet succeeding on an attack, check, or save. It rerolls its d20 and keeps the lower result. A different visible creature in range, including you, gains advantage on its next attack, check, or save within one minute. No concentration. Resolve the reroll and advantage with the DM; casting here records the spell and resource cost.',
         '规则摘要：当60尺内你能看见的生物攻击检定、属性检定或豁免成功时，以反应令其重掷d20并取较低结果。再选择范围内另一个你能看见的生物（可以是自己），使其一分钟内下一次攻击检定、属性检定或豁免具有优势。无需专注。重掷与优势由DM现场处理；此处施放记录法术及资源消耗。',
         SOURCE_URL))
    for class_id in ('bard', 'sorcerer', 'wizard'):
        conn.execute('INSERT OR IGNORE INTO spell_classes VALUES (?,?)', ('silvery-barbs', class_id))
        conn.execute('''INSERT INTO spell_lists
            (spell_id,owner_type,owner_id,access_type,always_prepared,source_document_id,source_locator)
            VALUES (?,'class',?,'class_list',0,?,?)
            ON CONFLICT(spell_id,owner_type,owner_id,access_type) DO UPDATE SET
            source_document_id=excluded.source_document_id,source_locator=excluded.source_locator''',
            ('silvery-barbs', class_id, 'official-strixhaven-spell-summary', SOURCE_URL))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', type=Path, default=ROOT / 'data/generated/dnd5e.db')
    args = parser.parse_args()
    if not args.db.is_file():
        parser.error('Build the base rules database first.')
    with sqlite3.connect(args.db) as conn:
        conn.execute('PRAGMA foreign_keys=ON')
        import_spells(conn)
    print('Installed Silvery Barbs: bard, sorcerer, wizard (level 1).')
