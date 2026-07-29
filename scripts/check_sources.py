import sqlite3, json, os
conn = sqlite3.connect("data/generated/dnd5r.db")

# Check source column in each table
for t in ["races","subraces","classes","subclasses","backgrounds","feats","spells","equipment"]:
    try:
        rows = conn.execute(f"SELECT DISTINCT source FROM [{t}] WHERE source IS NOT NULL AND source != ''").fetchall()
        sources = [r[0] for r in rows]
        total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
        print(f"{t} ({total}): sources={sources}")
    except:
        print(f"{t}: no source column")

conn.close()

# Also check dnd-data for what books are available for 2024
print("\n=== dnd-data books ===")
for fname, label in [("species.json","species"),("classes.json","classes"),("backgrounds.json","backgrounds"),("spells.json","spells"),("items.json","items")]:
    fpath = f"data/external/dnd-data/package/data/{fname}"
    if not os.path.exists(fpath):
        continue
    with open(fpath, encoding="utf-8") as f:
        data = json.load(f)
    books = set()
    for item in data:
        b = item.get("book", "")
        if b:
            books.add(b)
    print(f"{label}: {sorted(books)}")
