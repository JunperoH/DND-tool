"""
Import ALL expansion content from dnd-data into dnd5r.db.
Expansion books: Tasha's, Xanathar's, Fizban's, MotM, DMG2024, Spelljammer,
Strixhaven, Ravnica, Eberron, Van Richten's, Bigby's, Book of Many Things, Theros
"""
import sqlite3, json, os, re, time, sys

DB = "data/generated/dnd5r.db"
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

def p(msg):
    print(msg, flush=True)

def clean_name(name):
    """Convert name to index_key."""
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

def is_duplicate(conn, table, name_en):
    cur = conn.execute(
        f"SELECT 1 FROM [{table}] WHERE name_en=? COLLATE NOCASE",
        (name_en,)
    )
    return cur.fetchone() is not None

# ═══════════════════════════════════════════
# 1. SPECIES → races
# ═══════════════════════════════════════════
def import_species(conn):
    p("\n=== Importing Species → races ===")
    with open(os.path.join(DND_DATA, "species.json"), encoding="utf-8") as f:
        data = json.load(f)

    added = skipped = 0
    for item in data:
        book = item.get("book", "")
        name = item.get("name", "")
        desc = item.get("description", "")
        if book not in EXPANSION_BOOKS or not name:
            continue
        if is_duplicate(conn, "races", name):
            skipped += 1
            continue

        rid = make_id(name, book)
        idx = clean_name(name)
        conn.execute(
            """INSERT INTO races (id,index_key,source,name_en,description_en,speed,size)
               VALUES (?,?,?,?,?,?,?)""",
            (rid, idx, book, name, desc, 30, "Medium")
        )
        added += 1
        if added <= 5:
            p(f"  + {name} ({book})")

    conn.commit()
    p(f"  Species: +{added}, skipped={skipped}")

# ═══════════════════════════════════════════
# 2. CLASSES → classes (Artificer + subclasses)
# ═══════════════════════════════════════════
def import_classes(conn):
    p("\n=== Importing Classes → classes ===")
    with open(os.path.join(DND_DATA, "classes.json"), encoding="utf-8") as f:
        data = json.load(f)

    added = skipped = 0
    for item in data:
        book = item.get("book", "")
        name = item.get("name", "")
        desc = item.get("description", "")
        if book not in EXPANSION_BOOKS or not name:
            continue
        if is_duplicate(conn, "classes", name):
            skipped += 1
            continue

        cid = make_id(name, book)
        idx = clean_name(name)
        conn.execute(
            """INSERT INTO classes
               (id,index_key,source,name_en,description_en,
                name_zh,description_zh,hit_die,spellcasting_ability_id,spellcasting_type,
                saving_throws_json,armor_prof_json,weapon_prof_json,
                tool_prof_desc_en,tool_prof_desc_zh,
                skill_count,skill_options_json,multiclass_prereq_json,url)
               VALUES (?,?,?,?,?,
                '','',8,'','',
                '[]','[]','[]',
                '','',
                0,'[]','[]','')""",
            (cid, idx, book, name, desc)
        )
        added += 1
        p(f"  + {name} ({book})")

    conn.commit()
    p(f"  Classes: +{added}, skipped={skipped}")

# ═══════════════════════════════════════════
# 3. BACKGROUNDS → backgrounds
# ═══════════════════════════════════════════
def import_backgrounds(conn):
    p("\n=== Importing Backgrounds → backgrounds ===")
    with open(os.path.join(DND_DATA, "backgrounds.json"), encoding="utf-8") as f:
        data = json.load(f)

    added = skipped = 0
    for item in data:
        book = item.get("book", "")
        name = item.get("name", "")
        desc = item.get("description", "")
        if book not in EXPANSION_BOOKS or not name:
            continue
        if is_duplicate(conn, "backgrounds", name):
            skipped += 1
            continue

        bid = make_id(name, book)
        idx = clean_name(name)
        conn.execute(
            """INSERT INTO backgrounds
               (id,index_key,source,name_en,description_en,
                name_zh,description_zh,skill_prof_json,tool_prof_desc_en,tool_prof_desc_zh,
                language_count,equipment_json,
                feature_name_en,feature_name_zh,feature_desc_en,feature_desc_zh,
                personality_traits_json,ideals_json,bonds_json,flaws_json,url)
               VALUES (?,?,?,?,?,
                '','','[]','','',
                0,'[]',
                '','','','',
                '[]','[]','[]','[]','')""",
            (bid, idx, book, name, desc)
        )
        added += 1
        if added <= 5:
            p(f"  + {name} ({book})")

    conn.commit()
    p(f"  Backgrounds: +{added}, skipped={skipped}")

# ═══════════════════════════════════════════
# 4. SPELLS → spells
# ═══════════════════════════════════════════
def import_spells(conn):
    p("\n=== Importing Spells → spells ===")
    with open(os.path.join(DND_DATA, "spells.json"), encoding="utf-8") as f:
        data = json.load(f)

    added = skipped = 0
    for item in data:
        book = item.get("book", "")
        name = item.get("name", "")
        desc = item.get("description", "")
        props = item.get("properties", {})
        if book not in EXPANSION_BOOKS or not name:
            continue

        # Check duplicate by matching name_en + level
        level = int(props.get("Level", 0))
        cur = conn.execute(
            "SELECT 1 FROM spells WHERE name_en=? COLLATE NOCASE AND level=?",
            (name, level)
        )
        if cur.fetchone():
            skipped += 1
            continue

        sid = make_id(name, book)
        idx = clean_name(name)
        school = props.get("School", "")
        components = props.get("Components", "")
        casting_time = props.get("Casting Time", "1 action")
        spell_range = props.get("data-RangeAoe", props.get("Range", "Self"))
        duration = props.get("Duration", "Instantaneous")
        save = props.get("Save", "")
        damage_type = props.get("Damage Type", "")
        ritual = 1 if "Ritual" in (components or "") else 0
        concentration = 1 if "Concentration" in (desc or "")[:300] else 0

        conn.execute(
            """INSERT INTO spells
               (id,index_key,source,name_en,level,school_id,desc_en,
                casting_time,range,components,material,duration,concentration,ritual,
                attack_type,damage_json,heal_at_slot_level_json,
                desc_zh,higher_level_en,higher_level_zh,
                area_of_effect_json,dc_json,url)
               VALUES (?,?,?,?,?,?,?,
                ?,'','','',?,?,?,
                '','[]','[]',
                '','','',
                '[]','[]','')""",
            (sid, idx, book, name, level, school, desc,
             casting_time, duration, concentration, ritual)
        )
        added += 1
        if added <= 5:
            p(f"  + {name} (lvl{level}, {book})")

    conn.commit()
    p(f"  Spells: +{added}, skipped={skipped}")

# ═══════════════════════════════════════════
# 5. ITEMS → equipment
# ═══════════════════════════════════════════
def import_items(conn):
    p("\n=== Importing Items → equipment ===")
    with open(os.path.join(DND_DATA, "items.json"), encoding="utf-8") as f:
        data = json.load(f)

    added = skipped = 0
    for item in data:
        book = item.get("book", "")
        name = item.get("name", "")
        desc = item.get("description", "")
        props = item.get("properties", {})
        if book not in EXPANSION_BOOKS or not name:
            continue

        # DMG 2024 has 1870 items - most are magic items; skip mundane duplicates
        if is_duplicate(conn, "equipment", name):
            skipped += 1
            continue

        eid = make_id(name, book)
        idx = clean_name(name)
        item_type = props.get("Item Type", "")
        rarity = props.get("Item Rarity", "")
        cost = props.get("Cost", None)
        weight = props.get("Weight", None)

        cat = item_type if item_type else "Other"
        try:
            conn.execute(
                """INSERT INTO equipment
                   (id,index_key,source,name_en,description_en,
                    name_zh,description_zh,category,
                    subcategory,cost_cp,weight,damage_dice,damage_type_id,
                    properties_json,weapon_range_json,
                    armor_class,dex_bonus_max,stealth_disadvantage,str_minimum,
                    capacity_json,tool_category,speed_json,vehicle_category,url)
                   VALUES (?,?,?,?,?,
                    '','',?,
                    '',0,0,'','',
                    '[]','[]',
                    0,0,0,0,
                    '[]','','[]','','')""",
                (eid, idx, book, name, desc, cat)
            )
        except sqlite3.IntegrityError as ex:
            p(f"  SKIP {name}: {ex}")
            skipped += 1
        added += 1
        if added <= 3:
            p(f"  + {name} ({item_type}, {book})")

    conn.commit()
    p(f"  Items: +{added}, skipped={skipped}")


# ═══════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════
def main():
    conn = sqlite3.connect(DB)

    import_species(conn)
    import_classes(conn)
    import_backgrounds(conn)
    import_spells(conn)
    import_items(conn)

    conn.close()

    # Summary
    conn2 = sqlite3.connect(DB)
    for t in ["races","classes","backgrounds","spells","equipment"]:
        total = conn2.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
        phb = conn2.execute(f"SELECT COUNT(*) FROM [{t}] WHERE source='phb2024'").fetchone()[0]
        exp = total - phb
        p(f"\n  {t}: {total} total ({phb} PHB + {exp} expansion)")
    conn2.close()

if __name__ == "__main__":
    main()
