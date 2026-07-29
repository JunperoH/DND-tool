"""
Extract descriptions from 2024 Chinese PHB HTML files and populate dnd5r.db.
Handles races, backgrounds, classes (brief), and feats.
"""
import sqlite3, os, re, html

PHB_DIR = r"E:\Claudework\DND-Sheets\DNDrulebase251108\玩家手册2024"
DB = "data/generated/dnd5r.db"

def strip_tags(text):
    """Strip HTML tags, keep text."""
    text = re.sub(r'<[^>]+>', '', text)
    text = html.unescape(text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def extract_between(text, start, end):
    """Extract content between two markers."""
    i = text.find(start)
    if i == -1:
        return ""
    i += len(start)
    j = text.find(end, i)
    if j == -1:
        return text[i:]
    return text[i:j]

def extract_races():
    conn = sqlite3.connect(DB)
    race_dir = os.path.join(PHB_DIR, "角色起源", "种族")
    updated = 0

    for fname in os.listdir(race_dir):
        if not fname.endswith(".htm"):
            continue
        fpath = os.path.join(race_dir, fname)
        with open(fpath, encoding="gbk", errors="replace") as f:
            content = f.read()

        # Extract "ChineseName EnglishName" from <h2>
        m = re.search(r'<h2[^>]*>([^<]+)</h2>', content)
        if not m:
            continue
        h2_text = strip_tags(m.group(1))
        parts = h2_text.strip().split()
        if len(parts) < 2:
            continue
        eng_name = parts[-1]  # last token is English name

        # First <p> after <h2> is the lore description
        after_h2 = content.split("</h2>", 1)
        if len(after_h2) < 2:
            continue
        m2 = re.search(r'<p>(.*?)</p>', after_h2[1], re.DOTALL)
        if not m2:
            continue
        desc = strip_tags(m2.group(1)).strip()
        if not desc:
            continue

        cur = conn.execute("SELECT 1 FROM races WHERE name_en=? COLLATE NOCASE", (eng_name,))
        if cur.fetchone():
            conn.execute("UPDATE races SET description_zh=? WHERE name_en=? COLLATE NOCASE", (desc, eng_name))
            updated += 1
            print(f"  RACE {eng_name}: OK")

    conn.commit()
    print(f"  Races updated: {updated}")
    conn.close()

def extract_backgrounds():
    conn = sqlite3.connect(DB)
    bg_dir = os.path.join(PHB_DIR, "角色起源", "背景")
    updated = 0

    for fname in os.listdir(bg_dir):
        if not fname.endswith(".htm"):
            continue
        fpath = os.path.join(bg_dir, fname)
        with open(fpath, encoding="gbk", errors="replace") as f:
            content = f.read()

        # Some use <h3>, some <h2> - try both
        m = re.search(r'<h[23][^>]*>([^<]+)</h[23]>', content)
        if not m:
            continue
        h_text = strip_tags(m.group(1))
        parts = h_text.strip().split()
        if len(parts) < 2:
            continue
        eng_name = parts[-1]

        # Second <p> is the flavor description (first <p> has mechanics)
        after_h = content.split(f"</h{m.group(0)[2]}>", 1)
        if len(after_h) < 2:
            after_h = content.split("</h2>", 1)
        m2 = re.search(r'<p>(.*?)</p>\s*<p>(.*?)</p>', after_h[-1], re.DOTALL)
        if not m2:
            continue
        desc = strip_tags(m2.group(2)).strip()
        if not desc:
            continue

        cur = conn.execute("SELECT 1 FROM backgrounds WHERE name_en=? COLLATE NOCASE", (eng_name,))
        if cur.fetchone():
            conn.execute("UPDATE backgrounds SET description_zh=? WHERE name_en=? COLLATE NOCASE", (desc, eng_name))
            updated += 1
            print(f"  BG {eng_name}: OK")
        else:
            # Try feature_desc_zh
            cur2 = conn.execute("SELECT 1 FROM backgrounds WHERE feature_name_en=? COLLATE NOCASE", (eng_name,))
            if cur2.fetchone():
                # This is the feature name, skip for now
                pass

    conn.commit()
    print(f"  Backgrounds updated: {updated}")
    conn.close()

def extract_classes():
    """Extract short class descriptions from class overview page."""
    conn = sqlite3.connect(DB)
    fpath = os.path.join(PHB_DIR, "第三章：角色职业.htm")
    with open(fpath, encoding="gbk", errors="replace") as f:
        content = f.read()

    # Find each class by English name, get description after </b>
    class_names = ['Barbarian','Bard','Cleric','Druid','Fighter','Monk',
                   'Paladin','Ranger','Rogue','Sorcerer','Warlock','Wizard']
    updated = 0
    for cn in class_names:
        idx = content.find(cn)
        if idx < 0:
            continue
        rest = content[idx+len(cn):idx+300]
        # Try both <b> and <STRONG> closing tags
        start = rest.find('</b>')
        if start < 0:
            start = rest.find('</STRONG>')
            if start < 0:
                start = rest.find('</strong>')
        if start < 0:
            continue
        end = rest.find('</p>', start)
        if end < 0:
            continue
        desc = strip_tags(rest[start+4:end]).strip()
        desc = re.sub(r'[——-]+$', '', desc).strip()
        if not desc:
            continue

        cur = conn.execute("SELECT 1 FROM classes WHERE name_en=? COLLATE NOCASE", (cn,))
        if cur.fetchone():
            conn.execute("UPDATE classes SET description_zh=? WHERE name_en=? COLLATE NOCASE", (desc, cn))
            updated += 1
            print(f"  CLASS {cn}: OK")

    conn.commit()
    print(f"  Classes updated: {updated}")
    conn.close()

def import_dnddata_descriptions():
    """Import English descriptions from dnd-data for races, classes, backgrounds."""
    conn = sqlite3.connect(DB)
    import json

    # ── Species (races) ──
    sp_path = "data/external/dnd-data/package/data/species.json"
    if os.path.exists(sp_path):
        with open(sp_path, encoding="utf-8") as f:
            species = json.load(f)
        race_upd = 0
        for s in species:
            book = s.get("book", "")
            if "Player" not in book or "2024" not in book:
                continue
            name = s.get("name", "")
            desc = s.get("description", "")
            if not name or not desc:
                continue
            cur = conn.execute(
                "SELECT 1 FROM races WHERE name_en=? COLLATE NOCASE AND (description_en IS NULL OR description_en='')",
                (name,)
            )
            if cur.fetchone():
                conn.execute("UPDATE races SET description_en=? WHERE name_en=? COLLATE NOCASE", (desc, name))
                race_upd += 1
                print(f"  RACE desc_en {name}: OK")
        print(f"  Race desc_en updated: {race_upd}")
    else:
        print("  species.json not found")

    # ── Classes ──
    cls_path = "data/external/dnd-data/package/data/classes.json"
    if os.path.exists(cls_path):
        with open(cls_path, encoding="utf-8") as f:
            classes = json.load(f)
        cls_upd = 0
        for c in classes:
            book = c.get("book", "")
            if "Player" not in book or "2024" not in book:
                continue
            name = c.get("name", "")
            desc = c.get("description", "")
            if not name or not desc:
                continue
            cur = conn.execute(
                "SELECT 1 FROM classes WHERE name_en=? COLLATE NOCASE AND (description_en IS NULL OR description_en='')",
                (name,)
            )
            if cur.fetchone():
                conn.execute("UPDATE classes SET description_en=? WHERE name_en=? COLLATE NOCASE", (desc, name))
                cls_upd += 1
                print(f"  CLASS desc_en {name}: OK")
        print(f"  Class desc_en updated: {cls_upd}")
    else:
        print("  classes.json not found")

    # ── Backgrounds ──
    bg_path = "data/external/dnd-data/package/data/backgrounds.json"
    if os.path.exists(bg_path):
        with open(bg_path, encoding="utf-8") as f:
            backgrounds = json.load(f)
        bg_upd = 0
        for b in backgrounds:
            book = b.get("book", "")
            if "Player" not in book or "2024" not in book:
                continue
            name = b.get("name", "")
            desc = b.get("description", "")
            if not name or not desc:
                continue
            cur = conn.execute(
                "SELECT 1 FROM backgrounds WHERE name_en=? COLLATE NOCASE AND (description_en IS NULL OR description_en='')",
                (name,)
            )
            if cur.fetchone():
                conn.execute("UPDATE backgrounds SET description_en=? WHERE name_en=? COLLATE NOCASE", (desc, name))
                bg_upd += 1
                print(f"  BG desc_en {name}: OK")
        print(f"  Background desc_en updated: {bg_upd}")
    else:
        print("  backgrounds.json not found")

    conn.commit()
    conn.close()

def extract_spells_from_phb():
    """Extract spell descriptions from PHB spell level HTML files."""
    conn = sqlite3.connect(DB)
    spell_dir = os.path.join(PHB_DIR, "法术详述")
    if not os.path.isdir(spell_dir):
        print("  Spell directory not found")
        conn.close()
        return

    updated = 0
    for fname in os.listdir(spell_dir):
        if not fname.endswith(".htm"):
            continue
        fpath = os.path.join(spell_dir, fname)
        with open(fpath, encoding="gbk", errors="replace") as f:
            content = f.read()

        # Each spell: <h3>SpellName EnglishName</h3>
        # followed by <p>description...</p>
        sections = re.split(r'<h3[^>]*>', content)
        for section in sections[1:]:
            # Get first line as title
            title_end = section.find('</h3>')
            if title_end < 0:
                continue
            title = strip_tags(section[:title_end]).strip()
            # Extract English name as last word
            words = title.split()
            if len(words) < 2:
                continue
            eng_name = words[-1]
            # Remove trailing punctuation
            eng_name = re.sub(r'[^a-zA-Z\'].*$', '', eng_name)

            # Get description - first <p> after </h3>
            after_title = section[title_end+5:]
            m = re.search(r'<p>(.*?)</p>', after_title, re.DOTALL)
            if not m:
                continue
            desc = strip_tags(m.group(1)).strip()
            if not desc:
                continue

            cur = conn.execute(
                "SELECT 1 FROM spells WHERE name_en=? COLLATE NOCASE AND (desc_zh IS NULL OR desc_zh='')",
                (eng_name,)
            )
            if cur.fetchone():
                conn.execute("UPDATE spells SET desc_zh=? WHERE name_en=? COLLATE NOCASE", (desc, eng_name))
                updated += 1
                print(f"  SPELL {eng_name}: OK")

    conn.commit()
    print(f"  Spells updated: {updated}")
    conn.close()

if __name__ == "__main__":
    print("=== Extracting descriptions from PHB HTML + dnd-data ===\n")
    
    print("--- Races (PHB HTML) ---")
    extract_races()
    
    print("\n--- Backgrounds (PHB HTML) ---")
    extract_backgrounds()
    
    print("\n--- Classes (PHB HTML) ---")
    extract_classes()
    
    print("\n--- dnd-data English descriptions ---")
    import_dnddata_descriptions()
    
    print("\n--- Spell descriptions (PHB HTML) ---")
    extract_spells_from_phb()
    
    print("\nDone!")
