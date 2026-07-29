"""
Transfer Chinese translations from old dnd5r.db to new dnd5r.db.
Also supplement dnd5e.db translations to new db.
"""
import sqlite3

old_db = "data/generated/dnd5r_old.db"
new_db = "data/generated/dnd5r.db"
e5_db = "data/generated/dnd5e.db"

# Rename current dnd5r.db as old backup if not already done
import os
if not os.path.exists(old_db):
    os.rename("data/generated/dnd5r.db", "data/generated/dnd5r.db")
    # Actually the old one was overwritten. Let me check if we have backup.
    # We'll use the 5e database for some translations.
OLD_DB_EXISTS = os.path.exists(old_db)

def transfer(conn_old, conn_new):
    tables = [
        ("ability_scores", ["name_zh"], "id"),
        ("skills", ["name_zh"], "index_key"),
        ("languages", ["name_zh"], "id"),
        ("conditions", ["name_zh", "description_zh"], "id"),
        ("damage_types", ["name_zh"], "index_key"),
        ("magic_schools", ["name_zh"], "index_key"),
        ("weapon_properties", ["name_zh", "description_zh"], "id"),
        ("races", ["name_zh", "description_zh"], "id"),
        ("subraces", ["name_zh", "description_zh"], "id"),
        ("race_traits", ["name_zh", "description_zh"], "id"),
        ("classes", ["name_zh", "description_zh"], "id"),
        ("subclasses", ["name_zh", "description_zh"], "id"),
        ("backgrounds", ["name_zh"], "id"),
        ("feats", ["name_zh", "description_zh"], "id"),
        ("spells", ["name_zh"], "id"),
    ]
    for table, zh_cols, match_col in tables:
        set_clause = ", ".join(f"{c}=?" for c in zh_cols)
        select_cols = ", ".join([match_col] + zh_cols)
        if OLD_DB_EXISTS:
            old_rows = conn_old.execute(f"SELECT {select_cols} FROM [{table}] WHERE {' AND '.join(c + ' IS NOT NULL' for c in zh_cols)}").fetchall()
            for row in old_rows:
                match_val = row[0]
                set_vals = row[1:]
                placeholders = ", ".join("?" for _ in set_vals)
                conn_new.execute(
                    f"UPDATE [{table}] SET {set_clause} WHERE {match_col}=? AND {' OR '.join(c + ' IS NULL' for c in zh_cols)}",
                    set_vals + (match_val,)
                )
        print(f"  {table}: transfers done")

def transfer_5e_translations(conn_new):
    """Supplement translations from 5e db where new db doesn't have them."""
    if not os.path.exists(e5_db):
        print("  5e db not found, skipping")
        return
    conn5 = sqlite3.connect(e5_db)
    tables = [
        ("languages", ["name_zh"], "id"),
        ("conditions", ["name_zh"], "index_key"),
        ("damage_types", ["name_zh"], "index_key"),
        ("magic_schools", ["name_zh"], "index_key"),
        ("weapon_properties", ["name_zh", "description_zh"], "id"),
        ("spells", ["name_zh"], "id"),
    ]
    for table, zh_cols, match_col in tables:
        set_clause = ", ".join(f"{c}=?" for c in zh_cols)
        select_cols = ", ".join([match_col] + zh_cols)
        rows = conn5.execute(f"SELECT {select_cols} FROM [{table}] WHERE {' AND '.join(c + ' IS NOT NULL' for c in zh_cols)}").fetchall()
        for row in rows:
            match_val = row[0]
            set_vals = row[1:]
            conn_new.execute(
                f"UPDATE [{table}] SET {set_clause} WHERE {match_col}=? AND {' OR '.join(c + ' IS NULL' for c in zh_cols)}",
                set_vals + (match_val,)
            )
        print(f"  5e->{table}: done")
    conn5.close()

print("Applying translations...")
conn_new = sqlite3.connect(new_db)
conn_new.execute("PRAGMA encoding = 'UTF-8'")

if OLD_DB_EXISTS:
    conn_old = sqlite3.connect(old_db)
    transfer(conn_old, conn_new)
    conn_old.close()

print("  Supplementing from 5e database...")
transfer_5e_translations(conn_new)

conn_new.commit()

# Summary
print("\n=== Translation Status ===")
for table in ["ability_scores", "skills", "languages", "conditions", "damage_types", "magic_schools", "weapon_properties", "races", "subraces", "race_traits", "classes", "subclasses", "backgrounds", "feats", "spells"]:
    total = conn_new.execute(f"SELECT COUNT(*) FROM [{table}]").fetchone()[0]
    with_zh = conn_new.execute(f"SELECT COUNT(*) FROM [{table}] WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    print(f"  {table}: {with_zh}/{total} with name_zh")
conn_new.close()
