import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
rows = conn.execute("SELECT name_en, index_key FROM equipment WHERE source != 'phb2024' LIMIT 10").fetchall()
for r in rows:
    print(f"{r[0]} -> {r[1]}")
total = conn.execute("SELECT COUNT(*) FROM equipment WHERE source != 'phb2024'").fetchone()[0]
print(f"Total expansion items: {total}")
# Check Absorbing Tattoo
r = conn.execute("SELECT name_en, index_key FROM equipment WHERE name_en LIKE '%bsorb%'").fetchall()
for x in r:
    print(f"Found: {x[0]} -> {x[1]}")
conn.close()
