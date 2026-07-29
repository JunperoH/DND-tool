"""
Check what names are missing translations in the new dnd5r.db
"""
import sqlite3, json

conn = sqlite3.connect("data/generated/dnd5r.db")
conn.execute("PRAGMA encoding = 'UTF-8'")

tables = [
    ("races", ["name_en", "name_zh"], "id"),
    ("subraces", ["name_en", "name_zh"], "id"),
    ("race_traits", ["name_en", "name_zh"], "id"),
    ("subclasses", ["name_en", "name_zh"], "id"),
    ("backgrounds", ["name_en", "name_zh"], "id"),
    ("feats", ["name_en", "name_zh", "description_en", "description_zh"], "id"),
    ("spells", ["name_en", "name_zh"], "id"),
    ("weapon_properties", ["name_en", "name_zh"], "id"),
    ("equipment", ["name_en", "name_zh"], "id"),
    ("conditions", ["name_en", "name_zh"], "id"),
    ("languages", ["name_en", "name_zh"], "id"),
]

for table, cols, match in tables:
    total = conn.execute(f"SELECT COUNT(*) FROM [{table}]").fetchone()[0]
    missing = conn.execute(f"SELECT COUNT(*) FROM [{table}] WHERE name_zh IS NULL OR name_zh = ''").fetchone()[0]
    print(f"\n=== {table} ({missing}/{total} missing) ===")
    if missing > 0:
        rows = conn.execute(f"SELECT {', '.join(cols)} FROM [{table}] WHERE name_zh IS NULL OR name_zh = '' ORDER BY {match}").fetchall()
        for row in rows:
            print(f"  {row[0]}")
    # Also check description_zh where applicable
    if "description_zh" in cols:
        desc_missing = conn.execute(f"SELECT COUNT(*) FROM [{table}] WHERE description_zh IS NULL OR description_zh = ''").fetchone()[0]
        if desc_missing > 0 and desc_missing != total:
            print(f"  (description_zh: {desc_missing}/{total} missing)")

conn.close()
