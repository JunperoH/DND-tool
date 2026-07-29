"""
Apply translations to the new dnd5r.db from seed files and 5e database.
"""
import json, sqlite3, os
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
SEEDS_DIR = BASE / "data" / "seeds"
NEW_DB = BASE / "data" / "generated" / "dnd5r.db"
E5_DB = BASE / "data" / "generated" / "dnd5e.db"

conn = sqlite3.connect(str(NEW_DB))
conn.execute("PRAGMA encoding = 'UTF-8'")

def load_seed(name):
    path = SEEDS_DIR / name
    if path.exists():
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return None

applied = 0

# basic_translations.json: {table: [{id, name_zh, ...}, ...]}
basic = load_seed("basic_translations.json")
if isinstance(basic, dict):
    for table, entries in basic.items():
        if not isinstance(entries, list):
            continue
        for entry in entries:
            mid = entry.get("id") or entry.get("index")
            zh = entry.get("name_zh")
            if mid and zh:
                cur = conn.execute(f"SELECT name_zh FROM [{table}] WHERE id=?", (mid,))
                existing = cur.fetchone()
                if existing and not existing[0]:
                    conn.execute(f"UPDATE [{table}] SET name_zh=? WHERE id=?", (zh, mid))
                    applied += 1

# List-based seed files
list_seeds = [
    ("spells_translations.json", "spells", ["name_zh"]),
    ("races_translations.json", "races", ["name_zh"]),
    ("subraces_translations.json", None, ["name_zh"]),
    ("classes_translations.json", "classes", ["name_zh"]),
    ("subclasses_translations.json", "subclasses", ["name_zh"]),
    ("backgrounds_translations.json", "backgrounds", ["name_zh"]),
    ("feats_translations.json", "feats", ["name_zh", "description_zh"]),
    ("conditions_translations.json", "conditions", ["name_zh"]),
    ("class_features_translations.json", None, None),
]

for seed_name, table_name, zh_cols in list_seeds:
    data = load_seed(seed_name)
    if not isinstance(data, list):
        continue
    for entry in data:
        mid = entry.get("id") or entry.get("index")
        if not mid:
            continue

        # Try matching tables
        if entry.get("race_id"):
            target_table = "subraces"
            target_col = "id"
        else:
            target_table = table_name
            target_col = "id"

        for tbl in [target_table, table_name]:
            if not tbl:
                continue
            # Check if entry exists
            cur = conn.execute(f"SELECT COUNT(*) FROM [{tbl}] WHERE {target_col}=?", (mid,))
            if cur.fetchone()[0] == 0:
                continue

            for col in zh_cols:
                val = entry.get(col)
                if not val:
                    continue
                existing = conn.execute(f"SELECT {col} FROM [{tbl}] WHERE {target_col}=?", (mid,)).fetchone()
                if existing and existing[0]:
                    continue
                conn.execute(f"UPDATE [{tbl}] SET {col}=? WHERE {target_col}=?", (val, mid))
                applied += 1

# Supplement from dnd5e.db
if os.path.exists(str(E5_DB)):
    conn5 = sqlite3.connect(str(E5_DB))
    tables_5e = [
        ("languages", "id", ["name_zh"]),
        ("conditions", "index_key", ["name_zh"]),
        ("damage_types", "index_key", ["name_zh"]),
        ("magic_schools", "index_key", ["name_zh"]),
        ("weapon_properties", "id", ["name_zh", "description_zh"]),
    ]
    for table, match_col, zh_cols in tables_5e:
        set_clause = ", ".join(f"{c}=?" for c in zh_cols)
        select_cols = ", ".join([match_col] + zh_cols)
        rows = conn5.execute(f"SELECT {select_cols} FROM [{table}]").fetchall()
        for row in rows:
            mval = row[0]
            zh_vals = list(row[1:])
            if not any(zh_vals):
                continue
            cur = conn.execute(f"SELECT COUNT(*) FROM [{table}] WHERE {match_col}=?", (mval,))
            if cur.fetchone()[0] > 0:
                existing = conn.execute(f"SELECT {', '.join(zh_cols)} FROM [{table}] WHERE {match_col}=?", (mval,)).fetchone()
                if existing and not any(existing):
                    conn.execute(f"UPDATE [{table}] SET {set_clause} WHERE {match_col}=?", zh_vals + [mval])
                    applied += 1
    conn5.close()

conn.commit()

print(f"\nApplied {applied} translations")
print("\n=== Translation Summary ===")
for table in ["ability_scores", "skills", "languages", "conditions", "damage_types", "magic_schools", "weapon_properties", "races", "subraces", "race_traits", "classes", "subclasses", "backgrounds", "feats", "spells"]:
    total = conn.execute(f"SELECT COUNT(*) FROM [{table}]").fetchone()[0]
    with_zh = conn.execute(f"SELECT COUNT(*) FROM [{table}] WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    desc_zh = 0
    cols = [r[1] for r in conn.execute(f"PRAGMA table_info([{table}])").fetchall()]
    if "description_zh" in cols:
        desc_zh = conn.execute(f"SELECT COUNT(*) FROM [{table}] WHERE description_zh IS NOT NULL AND description_zh != ''").fetchone()[0]
    print(f"  {table}: {with_zh}/{total} name_zh" + (f", {desc_zh}/{total} desc_zh" if desc_zh > 0 else ""))

conn.close()
