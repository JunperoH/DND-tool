"""Analyze dnd-data JSON structures for DB mapping."""
import json, os

DND = "data/external/dnd-data/package/data"

def show_structure(data, label, n=2):
    print(f"\n=== {label} ===")
    for item in data[:n]:
        name = item.get("name", "?")
        print(f"\n  --- {name} ---")
        for k, v in item.items():
            if k == "description":
                print(f"    {k}: (len={len(str(v))}) {str(v)[:100]}")
            elif k == "properties":
                print(f"    {k}: {json.dumps(v, ensure_ascii=False)[:200]}")
            elif isinstance(v, (list, dict)):
                print(f"    {k}: {json.dumps(v, ensure_ascii=False)[:200]}")
            else:
                print(f"    {k}: {v}")

# Species
with open(os.path.join(DND, "species.json"), encoding="utf-8") as f:
    sp = json.load(f)
# Filter to a MotM entry
motm = [s for s in sp if "Monsters of the Multiverse" in s.get("book", "")]
show_structure(motm, "Species (MotM)")

# Classes - show Artificer
with open(os.path.join(DND, "classes.json"), encoding="utf-8") as f:
    cl = json.load(f)
art = [c for c in cl if c.get("name") == "Artificer" and "Tasha" in c.get("book", "")]
show_structure(art, "Classes (Artificer)")
# Also show a subclass within Artificer
for c in art:
    for sub in c.get("subclasses", []):
        print(f"\n  Subclass: {sub}")
        break

# Backgrounds
with open(os.path.join(DND, "backgrounds.json"), encoding="utf-8") as f:
    bg = json.load(f)
strix = [b for b in bg if "Strixhaven" in b.get("book", "")]
show_structure(strix, "Backgrounds (Strixhaven)")

# Spells - Xanathar
with open(os.path.join(DND, "spells.json"), encoding="utf-8") as f:
    sp_all = json.load(f)
xan = [s for s in sp_all if "Xanathar" in s.get("book", "")]
show_structure(xan, "Spells (Xanathar)", n=1)

# Items - DMG 2024
with open(os.path.join(DND, "items.json"), encoding="utf-8") as f:
    it = json.load(f)
dmg24 = [i for i in it if "Dungeon Master" in i.get("book", "") and "2024" in i.get("book", "")]
show_structure(dmg24, "Items (DMG 2024)", n=2)
print(f"\nTotal DMG 2024 items: {len(dmg24)}")
# Check item categories
cats = set()
for i in dmg24:
    cats.add(i.get("category", ""))
print(f"Categories: {sorted(cats)}")
