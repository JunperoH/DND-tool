"""
Import class features & subclass features from lyoei/dnd-5e-2024 markdown into dnd5r.db class_features table.
Source: https://github.com/lyoei/dnd-5e-2024 (status: verified, PHB 2024)
"""

import re
import sqlite3
import json
import os
from pathlib import Path
from urllib.request import urlopen
from urllib.error import URLError

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5r.db"
CACHE_DIR = BASE_DIR / "data" / "cache" / "lyoei_classes"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

CLASSES = [
    "barbarian", "bard", "cleric", "druid", "fighter",
    "monk", "paladin", "ranger", "rogue", "sorcerer",
    "warlock", "wizard"
]

BASE_URL = "https://raw.githubusercontent.com/lyoei/dnd-5e-2024/main/classes/"

# Map lyoei class name -> our DB class id
CLASS_ID_MAP = {
    "barbarian": "barbarian",
    "bard": "bard",
    "cleric": "cleric",
    "druid": "druid",
    "fighter": "fighter",
    "monk": "monk",
    "paladin": "paladin",
    "ranger": "ranger",
    "rogue": "rogue",
    "sorcerer": "sorcerer",
    "warlock": "warlock",
    "wizard": "wizard",
}

# Map lyoei subclass name -> our DB subclass id
SUBCLASS_NAME_MAP = {
    "Berserker": "path-of-the-berserker",
    "Path of the Berserker": "path-of-the-berserker",
    "Lore": "college-of-lore",
    "College of Lore": "college-of-lore",
    "Life": "life-domain",
    "Life Domain": "life-domain",
    "Land": "circle-of-the-land",
    "Circle of the Land": "circle-of-the-land",
    "Champion": "champion",
    "Open Hand": "warrior-of-the-open-hand",
    "Warrior of the Open Hand": "warrior-of-the-open-hand",
    "Devotion": "oath-of-devotion",
    "Oath of Devotion": "oath-of-devotion",
    "Hunter": "hunter",
    "Thief": "thief",
    "Draconic": "draconic-sorcery",
    "Draconic Sorcery": "draconic-sorcery",
    "Fiend": "fiend-patron",
    "Fiend Patron": "fiend-patron",
    "Evocation": "evoker",
    "Evoker": "evoker",
}


def fetch_markdown(class_name):
    cache_path = CACHE_DIR / f"{class_name}.md"
    if cache_path.exists():
        return cache_path.read_text(encoding="utf-8")
    url = BASE_URL + class_name + ".md"
    try:
        with urlopen(url, timeout=30) as resp:
            text = resp.read().decode("utf-8")
        cache_path.write_text(text, encoding="utf-8")
        return text
    except URLError as e:
        print(f"  FAILED to fetch {class_name}.md: {e}")
        return None


def strip_yaml_frontmatter(text):
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) >= 3:
            return parts[2]
    return text


def make_index_key(feature_name, class_id):
    name = feature_name.lower().strip()
    name = re.sub(r"[^a-z0-9\s-]", "", name)
    name = re.sub(r"\s+", "-", name)
    name = re.sub(r"-+", "-", name)
    name = name.strip("-")
    return f"{class_id}-{name}"


def make_feature_id(index_key):
    return index_key


def parse_class_features(text, class_id, class_display_name):
    features = []
    lines = text.split("\n")
    n = len(lines)

    # Find "## Class Features" or "## Class Feature Descriptions" section
    section_start = -1
    for i, line in enumerate(lines):
        if re.match(r"^##\s+Class Feature", line.strip()):
            section_start = i
            break
    if section_start < 0:
        print(f"  Warning: Could not find 'Class Features' section in {class_display_name}")
        return features

    # Find where the section ends (next ## heading or end of file)
    section_end = n
    for i in range(section_start + 1, n):
        if re.match(r"^##\s+", lines[i].strip()) and not re.match(r"^###\s+", lines[i].strip()):
            section_end = i
            break

    # Find all feature headers (### Level N: ...) and their content
    i = section_start
    while i < section_end:
        line = lines[i].strip()
        m = re.match(r"^###\s+Level\s+(\d+)[:\-–]\s*(.+)$", line, re.IGNORECASE)
        if m:
            level = int(m.group(1))
            raw_name = m.group(2).strip()
            # Remove trailing bold/formatting
            name = re.sub(r"\*\*", "", raw_name).strip()
            if name.endswith("."):
                name = name[:-1]
            # Collect description text until next feature header or section end
            desc_parts = []
            j = i + 1
            while j < section_end:
                next_line = lines[j].strip()
                if re.match(r"^###\s+Level\s+\d+[:\-–]", next_line, re.IGNORECASE):
                    break
                if next_line:
                    desc_parts.append(next_line)
                j += 1
            description = "\n\n".join(desc_parts) if desc_parts else ""
            index_key = make_index_key(name, class_id)
            feat_id = make_feature_id(index_key)
            features.append({
                "id": feat_id,
                "index_key": index_key,
                "class_id": class_id,
                "subclass_id": None,
                "name_en": name,
                "level": level,
                "description_en": description,
                "feature_type": "class",
            })
            i = j
        else:
            i += 1
    return features


def parse_subclass_features(text, class_id):
    """Parse subclass features from the Subclasses section."""
    features = []
    lines = text.split("\n")
    n = len(lines)

    # Find "## Subclasses" section
    section_start = -1
    for i, line in enumerate(lines):
        if re.match(r"^##\s+Subclasses", line.strip()):
            section_start = i
            break
    if section_start < 0:
        return features

    section_end = n
    for i in range(section_start + 1, n):
        if re.match(r"^##\s+", lines[i].strip()) and not re.match(r"^###\s+", lines[i].strip()):
            section_end = i
            break

    # Find subclass headers (### Subclass Name)
    i = section_start
    current_subclass = None
    while i < section_end:
        line = lines[i].strip()
        sub_m = re.match(r"^###\s+(.+)$", line)
        if sub_m:
            candidate = sub_m.group(1).strip()
            # Check if this is a real subclass name (not "Level N:" or "Class Feature Descriptions")
            if not re.match(r"(Level\s+\d+|Class Feature)", candidate, re.IGNORECASE):
                current_subclass = candidate
                i += 1
                continue

        # Find subclass feature headers (#### Level N: ...)
        feat_m = re.match(r"^####\s+Level\s+(\d+)[:\-–]\s*(.+)$", line, re.IGNORECASE)
        if feat_m and current_subclass:
            level = int(feat_m.group(1))
            raw_name = feat_m.group(2).strip()
            name = re.sub(r"\*\*", "", raw_name).strip()
            if name.endswith("."):
                name = name[:-1]

            # Check if this subclass exists in our DB
            subclass_id = None
            for key, sid in SUBCLASS_NAME_MAP.items():
                if key.lower() in current_subclass.lower() or current_subclass.lower() in key.lower():
                    subclass_id = sid
                    break

            if subclass_id is None:
                i += 1
                continue

            desc_parts = []
            j = i + 1
            while j < section_end:
                next_line = lines[j].strip()
                if re.match(r"^####\s+Level\s+\d+[:\-–]", next_line, re.IGNORECASE):
                    break
                if re.match(r"^###\s+", next_line) and not re.match(r"^####\s+", next_line):
                    break
                if next_line:
                    desc_parts.append(next_line)
                j += 1
            description = "\n\n".join(desc_parts) if desc_parts else ""
            index_key = make_index_key(name, class_id) + f"-{subclass_id.split('/')[-1]}"
            feat_id = make_feature_id(index_key)
            features.append({
                "id": feat_id,
                "index_key": index_key,
                "class_id": class_id,
                "subclass_id": subclass_id,
                "name_en": name,
                "level": level,
                "description_en": description,
                "feature_type": "subclass",
            })
            i = j
        else:
            i += 1

    return features


def main():
    conn = sqlite3.connect(str(DB_PATH))

    # Check existing features
    existing = conn.execute("SELECT COUNT(*) FROM class_features").fetchone()[0]
    print(f"Existing class_features: {existing}")

    all_features = []
    class_feature_counts = {}

    for cls in CLASSES:
        print(f"\nProcessing {cls}...")
        text = fetch_markdown(cls)
        if text is None:
            continue

        body = strip_yaml_frontmatter(text)
        class_id = CLASS_ID_MAP.get(cls)
        class_display = cls.capitalize()

        # Parse class features
        class_feats = parse_class_features(body, class_id, class_display)
        print(f"  Found {len(class_feats)} class features")

        # Parse subclass features
        subclass_feats = parse_subclass_features(body, class_id)
        print(f"  Found {len(subclass_feats)} matching subclass features (from our DB subclass list)")

        all_features.extend(class_feats)
        all_features.extend(subclass_feats)
        class_feature_counts[cls] = {"class": len(class_feats), "subclass": len(subclass_feats)}

    print(f"\n=== Total features to insert: {len(all_features)} ===")

    # Sort by class, then level, then name
    all_features.sort(key=lambda f: (f["class_id"], f["level"], f["name_en"]))

    # Insert in batch
    inserted = 0
    skipped = 0
    cur = conn.cursor()
    for feat in all_features:
        try:
            cur.execute(
                """INSERT INTO class_features
                   (id, index_key, class_id, subclass_id, source,
                    name_en, name_zh, level, description_en, description_zh,
                    choices_json, is_optional, feature_type, url)
                   VALUES (?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?)""",
                (
                    feat["id"], feat["index_key"], feat["class_id"],
                    feat["subclass_id"], "phb2024",
                    feat["name_en"], None, feat["level"],
                    feat["description_en"], None,
                    None, 0, feat["feature_type"], "",
                )
            )
            inserted += 1
        except sqlite3.IntegrityError:
            skipped += 1

    conn.commit()
    print(f"\nInserted: {inserted}, Skipped (duplicates): {skipped}")
    print(f"Total in table now: {conn.execute('SELECT COUNT(*) FROM class_features').fetchone()[0]}")

    # Summary per class
    print("\n=== Summary per class ===")
    for cls in CLASSES:
        counts = class_feature_counts.get(cls, {"class": 0, "subclass": 0})
        if counts["class"] > 0 or counts["subclass"] > 0:
            print(f"  {cls.capitalize():12s}: {counts['class']:3d} class + {counts['subclass']:2d} subclass")

    conn.close()


if __name__ == "__main__":
    main()