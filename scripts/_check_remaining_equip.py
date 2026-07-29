import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
rows = conn.execute("SELECT name_en FROM equipment WHERE name_zh IS NULL OR name_zh='' ORDER BY name_en").fetchall()
print(f"Remaining equipment: {len(rows)}")
for r in rows:
    print(f"  {r[0]}")
conn.close()
