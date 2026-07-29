import sqlite3, csv, os

DB = "data/generated/dnd5r.db"
OUT = "data/generated/missing_descriptions.csv"

conn = sqlite3.connect(DB)

rows = []

# races
for r in conn.execute("SELECT name_en, index_key FROM races").fetchall():
    rows.append(("races", r[0], r[1], ""))

# subraces
for r in conn.execute("SELECT name_en, index_key FROM subraces").fetchall():
    rows.append(("subraces", r[0], r[1], ""))

# classes
for r in conn.execute("SELECT name_en, index_key FROM classes").fetchall():
    rows.append(("classes", r[0], r[1], ""))

# backgrounds
for r in conn.execute("SELECT name_en, index_key FROM backgrounds").fetchall():
    rows.append(("backgrounds", r[0], r[1], ""))

with open(OUT, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow(["table", "name_en", "index_key", "note"])
    for r in rows:
        w.writerow(r)

conn.close()
print(f"Written {len(rows)} rows to {OUT}")
