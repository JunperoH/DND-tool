import sqlite3, json, os, re

DND_DATA = "data/external/dnd-data/package/data"
EXPANSION_BOOKS = [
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

def clean_name(name):
    n = name.lower().strip()
    n = re.sub(r"[^a-z0-9\s-]", "", n)
    n = re.sub(r"\s+", "-", n)
    return n

_id_counter = {}
def make_id(name, book):
    global _id_counter
    src = clean_name(book.split("-")[0].split("'")[0].split("(")[0].strip()[:8])
    base = f"{src}-{clean_name(name)}"
    if base in _id_counter:
        _id_counter[base] += 1
        return f"{base}-{_id_counter[base]}"
    _id_counter[base] = 0
    return base

with open(os.path.join(DND_DATA, "items.json"), encoding="utf-8") as f:
    data = json.load(f)

used = {}
for item in data:
    book = item.get("book", "")
    name = item.get("name", "")
    if book not in EXPANSION_BOOKS or not name:
        continue
    idx = make_id(name, book)
    if idx in used:
        print(f"DUPLICATE: '{name}' ({book}) -> {idx} (also: {used[idx]})")
    used[idx] = (name, book)

print(f"\nTotal expansion items: {sum(1 for i in data if i.get('book') in EXPANSION_BOOKS)}")
print(f"Unique index_keys: {len(used)}")
