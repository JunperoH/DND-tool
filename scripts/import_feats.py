"""
Import feats from lyoei/dnd-5e-2024 markdown into dnd5r.db feats table.
Source: https://github.com/lyoei/dnd-5e-2024 (PHB 2024, status: needs-source-check)
"""

import re
import sqlite3
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import URLError

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5r.db"
CACHE_DIR = BASE_DIR / "data" / "cache" / "lyoei_feats"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

BASE_URL = "https://raw.githubusercontent.com/lyoei/dnd-5e-2024/main/feats/"

FEAT_DIRS = {
    "origin": "origin",
    "general": "general",
    "fighting-style": "fighting-style",
    "epic-boon": "epic-boon",
}


def fetch_feat_list(subdir):
    """Fetch the list of .md files in a feats subdirectory from GitHub API."""
    api_url = f"https://api.github.com/repos/lyoei/dnd-5e-2024/contents/feats/{subdir}"
    try:
        req = Request(api_url, headers={"User-Agent": "Mozilla/5.0"})
        with urlopen(req, timeout=15) as resp:
            import json
            items = json.loads(resp.read().decode("utf-8"))
            return [item["name"] for item in items if item["name"].endswith(".md")]
    except URLError as e:
        print(f"  FAILED to list {subdir}: {e}")
        return []


def fetch_markdown(url_path):
    cache_path = CACHE_DIR / url_path.replace("/", "_")
    if cache_path.exists():
        return cache_path.read_text(encoding="utf-8")
    url = BASE_URL + url_path
    try:
        with urlopen(url, timeout=30) as resp:
            text = resp.read().decode("utf-8")
        cache_path.write_text(text, encoding="utf-8")
        return text
    except URLError as e:
        print(f"  FAILED {url}: {e}")
        return None


def parse_feat(text, category):
    """Parse a feat markdown file and return a dict for insertion."""
    if text is None:
        return None

    # Extract name from # Name header
    m = re.search(r"^#\s+(.+)$", text, re.MULTILINE)
    if not m:
        return None
    name = m.group(1).strip()

    # Extract prerequisite
    prereq = ""
    m = re.search(r"\*\*Prerequisite:\*\*\s*(.+?)(?:\n|$)", text)
    if m:
        prereq_text = m.group(1).strip()
        if prereq_text and prereq_text.lower() != "none":
            prereq = prereq_text

    # Extract description from ## Description section
    desc_start = re.search(r"^##\s+Description\s*$", text, re.MULTILINE)
    desc_end = re.search(r"^##\s+\w+", text, re.MULTILINE)
    if desc_start:
        start_pos = desc_start.end()
        if desc_end and desc_end.start() > start_pos:
            # Check if there's a 2024 Changes section
            changes_start = re.search(r"^##\s+2024 Changes", text, re.MULTILINE)
            if changes_start and changes_start.start() > start_pos:
                end_pos = changes_start.start()
            else:
                end_pos = desc_end.start()
        else:
            end_pos = len(text)
        description = text[start_pos:end_pos].strip()
    else:
        description = ""

    # Generate id/index_key from name
    idx = name.lower().strip()
    idx = re.sub(r"[^a-z0-9\s-]", "", idx)
    idx = re.sub(r"\s+", "-", idx)
    idx = re.sub(r"-+", "-", idx).strip("-")

    return {
        "id": idx,
        "index_key": idx,
        "name_en": name,
        "source": "phb2024",
        "prerequisite_en": prereq,
        "description_en": description,
        "ability_increase_json": None,
        "url": "",
    }


def main():
    conn = sqlite3.connect(str(DB_PATH))
    existing_count = conn.execute("SELECT COUNT(*) FROM feats").fetchone()[0]
    print(f"Current feats in DB: {existing_count}")

    # Get existing feat names for skip/update logic
    existing_names = set()
    for row in conn.execute("SELECT name_en FROM feats"):
        existing_names.add(row[0].lower())

    all_feats = []
    new_count = 0
    update_count = 0
    skip_count = 0

    for category, subdir in FEAT_DIRS.items():
        print(f"\n--- {category} ({subdir}/) ---")
        files = fetch_feat_list(subdir)
        if not files:
            print("  No files found or failed to fetch")
            continue
        print(f"  Found {len(files)} files")

        for filename in files:
            text = fetch_markdown(f"{subdir}/{filename}")
            feat = parse_feat(text, category)
            if feat is None:
                print(f"  SKIP {filename}: parse failed")
                skip_count += 1
                continue

            feat_name_lower = feat["name_en"].lower()
            if feat_name_lower in existing_names:
                # Update existing feat with 2024 data
                conn.execute(
                    """UPDATE feats SET
                       description_en=?, prerequisite_en=?, source=?
                       WHERE name_en=? COLLATE NOCASE""",
                    (feat["description_en"], feat["prerequisite_en"], "phb2024", feat["name_en"])
                )
                update_count += 1
            else:
                # Insert new feat
                try:
                    conn.execute(
                        """INSERT INTO feats
                           (id, index_key, source, name_en, name_zh,
                            prerequisite_en, prerequisite_zh,
                            description_en, description_zh,
                            ability_increase_json, url)
                           VALUES (?, ?, ?, ?, ?,
                            ?, ?, ?, ?,
                            ?, ?)""",
                        (
                            feat["id"], feat["index_key"], feat["source"],
                            feat["name_en"], None,
                            feat["prerequisite_en"], None,
                            feat["description_en"], None,
                            feat["ability_increase_json"], feat["url"],
                        )
                    )
                    new_count += 1
                except sqlite3.IntegrityError:
                    skip_count += 1

    conn.commit()

    final_count = conn.execute("SELECT COUNT(*) FROM feats").fetchone()[0]
    print(f"\n=== Summary ===")
    print(f"  New insertions: {new_count}")
    print(f"  Updated (2024 data): {update_count}")
    print(f"  Skipped: {skip_count}")
    print(f"  Total feats in DB: {final_count}")

    conn.close()


if __name__ == "__main__":
    main()