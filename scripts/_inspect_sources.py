import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")

# Check races sub-fields
rows = conn.execute("SELECT name_en, size_desc_en, age_desc_en, alignment_desc_en, language_desc_en FROM races").fetchall()
for r in rows:
    print(f"\n--- {r[0]} ---")
    for i, label in enumerate(['size_desc','age_desc','alignment_desc','language_desc']):
        if r[i+1]:
            print(f"  {label}: {r[i+1][:200]}")

# Check subraces - do they have any description field?
print("\n\n=== Subraces ===")
rows = conn.execute("SELECT name_en, description_en FROM subraces LIMIT 5").fetchall()
for r in rows:
    print(f"  {r[0]}: desc_en={repr(r[1])}")

# Check subclasses
print("\n\n=== Subclasses ===")
rows = conn.execute("SELECT name_en, description_en FROM subclasses LIMIT 5").fetchall()
for r in rows:
    print(f"  {r[0]}: desc_en={repr(r[1]) if r[1] else 'NULL'}")

# Check backgrounds
print("\n\n=== Backgrounds ===")
rows = conn.execute("SELECT name_en, description_en, tool_prof_desc_en, feature_desc_en FROM backgrounds").fetchall()
for r in rows:
    print(f"  {r[0]}: desc={repr(r[1]) if r[1] else 'NULL'}, tool={repr(r[2]) if r[2] else 'NULL'}, feature={repr(r[3]) if r[3] else 'NULL'}")

# Check classes tool_prof_desc_en
print("\n\n=== Classes tool_prof ===")
rows = conn.execute("SELECT name_en, tool_prof_desc_en FROM classes").fetchall()
for r in rows:
    print(f"  {r[0]}: {repr(r[1]) if r[1] else 'NULL'}")

# Estimate total spell desc chars
total = conn.execute("SELECT SUM(LENGTH(desc_en)) FROM spells WHERE desc_en IS NOT NULL").fetchone()[0]
print(f"\n\n=== Spell desc total chars: {total} ===")

# Check spells per level
rows = conn.execute("SELECT level, COUNT(*) FROM spells GROUP BY level ORDER BY level").fetchall()
print("Spells by level:", dict(rows))

conn.close()
