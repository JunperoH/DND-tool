import json
import shutil
import sqlite3
from pathlib import Path


PROTOTYPE = Path(__file__).resolve().parents[1]
REPO = PROTOTYPE.parent
ASSETS = PROTOTYPE / 'assets'
SPELLS_WITH_RULES = {
    'armor-of-agathys', 'arms-of-hadar', 'eldritch-blast', 'fire-bolt',
    'fireball', 'hunger-of-hadar', 'magic-missile', 'scorching-ray',
}


def catalog(edition):
    database = REPO / 'data' / 'generated' / f'{edition}.db'
    with sqlite3.connect(f'{database.as_uri()}?mode=ro', uri=True) as db:
        db.row_factory = sqlite3.Row
        spells = {}
        for row in db.execute('SELECT * FROM spells ORDER BY id'):
            spell_id = row['id']
            details = {
                'name': row['name_zh'] or row['name_en'],
                'english': row['name_en'], 'level': row['level'],
            }
            if spell_id in SPELLS_WITH_RULES:
                details.update(
                    range=row['range'], description=row['desc_zh'] or row['desc_en'],
                    higher=row['higher_level_zh'] or row['higher_level_en'],
                )
            spells[spell_id] = details
        labels = {'zh': {}, 'en': {}}
        for table in ('classes', 'races', 'backgrounds', 'skills'):
            for language in labels:
                labels[language][table] = {}
            for row in db.execute(f'SELECT id, name_zh, name_en FROM {table} ORDER BY id'):
                labels['zh'][table][row['id']] = row['name_zh'] or row['name_en']
                labels['en'][table][row['id']] = row['name_en'] or row['name_zh']
    return spells, labels


def main():
    for path in ('src/assets/river-ruins.webp', 'src/assets/charcoal-leather.webp'):
        source = REPO / 'app' / path
        shutil.copyfile(source, ASSETS / source.name)
    shutil.copyfile(PROTOTYPE / 'windows' / 'app-icon.png', ASSETS / 'ledger-icon.png')
    spells, labels = catalog('dnd5e')
    spells_2024, new_labels = catalog('dnd5r')
    data = {'spells': spells, 'spells2024': spells_2024}
    merged = {
        language: {
            key: {**new_labels[language][key], **entries}
            for key, entries in tables.items()
        }
        for language, tables in labels.items()
    }
    data.update(merged['zh'])
    data['labels_en'] = merged['en']
    (ASSETS / 'catalog.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    main()
