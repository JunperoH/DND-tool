import sqlite3, json, os
conn = sqlite3.connect("data/generated/dnd5r.db")

# Check subclass descriptions - they exist in JSON but showed empty in DB
cur = conn.execute("SELECT name_en, description_en FROM subclasses")
for r in cur.fetchall():
    print(f"{r[0]}: desc_en={repr(r[1] and r[1][:100])}")

# Check equipment descriptions - how many have vs don't have
print()
cur = conn.execute("SELECT COUNT(*) FROM equipment WHERE description_en IS NOT NULL AND description_en != ''")
print(f"Equipment with desc_en: {cur.fetchone()[0]}")
cur = conn.execute("SELECT COUNT(*) FROM equipment WHERE description_en IS NULL OR description_en = ''")
print(f"Equipment without desc_en: {cur.fetchone()[0]}")

# Check race_traits description length total
cur = conn.execute("SELECT SUM(LENGTH(description_en)) FROM race_traits")
print(f"Race traits total desc chars: {cur.fetchone()[0]}")

# Check feats description length
cur = conn.execute("SELECT SUM(LENGTH(description_en)) FROM feats")
print(f"Feats total desc chars: {cur.fetchone()[0]}")

conn.close()
