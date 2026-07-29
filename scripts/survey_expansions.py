import json, os

DND_DATA = "data/external/dnd-data/package/data"

# Books we're interested in (2024-era and major expansions)
expansions = [
    "Tasha's Cauldron of Everything",
    "Xanathar's Guide to Everything",  
    "Fizban's Treasury of Dragons",
    "Mordenkainen Presents - Monsters of the Multiverse",
    "Dungeon Master's Guide (2024)",
    "Bigby Presents - Glory of the Giants",
    "The Book of Many Things",
    "Spelljammer - Adventures in Space",
    "Strixhaven A Curriculum of Chaos",
    "Mythic Odysseys of Theros",
    "Guildmasters' Guide to Ravnica",
    "Eberron - Rising from the Last War",
    "Van Richten's Guide To Ravenloft",
]

files = [
    ("species.json", "species/races"),
    ("classes.json", "classes+subclasses"),
    ("backgrounds.json", "backgrounds"),
    ("spells.json", "spells"),
    ("items.json", "equipment+magic items"),
]

for fname, label in files:
    fpath = os.path.join(DND_DATA, fname)
    with open(fpath, encoding="utf-8") as f:
        data = json.load(f)
    
    print(f"\n=== {label} ({fname}) ===")
    
    # Count by book
    book_counts = {}
    for item in data:
        b = item.get("book", "")
        if not b:
            continue
        book_counts[b] = book_counts.get(b, 0) + 1
    
    # Show expansion book counts
    for exp in expansions:
        count = book_counts.get(exp, 0)
        if count > 0:
            # Show first item name
            names = [s.get("name","") for s in data if s.get("book")==exp][:3]
            print(f"  {exp}: {count} items ({', '.join(names)})")
    
    # Show unknown books that might be interesting
    known = set(expansions) | {"Player's Handbook (2024)", "Free Basic Rules (2024)", "Player's Handbook", 
                                "Free Basic Rules (2014)", "Basic Rules", "(Deprecated) Rime of the Frostmaiden",
                                "Dungeon Master's Guide", "Monster Manual"}
    for b, c in sorted(book_counts.items()):
        if b not in known and c >= 5:
            names = [s.get("name","") for s in data if s.get("book")==b][:2]
            print(f"  [OTHER] {b}: {c} items ({', '.join(names)})")
