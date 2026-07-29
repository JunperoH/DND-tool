"""
Translate all description_en -> description_zh in dnd5r.db using Google Translate.
Also fixes subclass descriptions from JSON source.
"""
import sqlite3, json, os, time, sys
from deep_translator import GoogleTranslator

DB = "data/generated/dnd5r.db"
SRD_DIR = "data/external/5e-database-2024"
BATCH_SIZE = 3
DELAY = 2.0

def p(msg):
    print(msg, flush=True)

def init_translator():
    return GoogleTranslator(source="en", target="zh-CN")

def translate_batch(translator, texts):
    if not texts:
        return texts
    try:
        return translator.translate_batch(texts)
    except Exception as e:
        p(f"  Batch error: {e}, retrying one by one...")
        time.sleep(2)
        results = []
        for t in texts:
            try:
                results.append(translator.translate(t))
                time.sleep(1)
            except Exception as e2:
                p(f"    Item error: {e2}")
                results.append("")
        return results

def translate_table(conn, table, pk_col, desc_en_col, desc_zh_col):
    rows = conn.execute(
        f"SELECT {pk_col}, {desc_en_col} FROM [{table}] "
        f"WHERE ({desc_zh_col} IS NULL OR {desc_zh_col} = '') "
        f"AND ({desc_en_col} IS NOT NULL AND {desc_en_col} != '')"
    ).fetchall()

    if not rows:
        p("  Nothing to translate.")
        return 0

    total = len(rows)
    p(f"  Found {total} items to translate")

    translator = init_translator()
    translated = 0

    for i in range(0, total, BATCH_SIZE):
        batch = rows[i:i+BATCH_SIZE]
        texts = [r[1] for r in batch]
        pk_vals = [r[0] for r in batch]

        zh_texts = translate_batch(translator, texts)

        for pk, zh in zip(pk_vals, zh_texts):
            if zh:
                conn.execute(
                    f"UPDATE [{table}] SET [{desc_zh_col}]=? WHERE [{pk_col}]=?",
                    (zh, pk)
                )
                translated += 1

        conn.commit()
        p(f"  Progress: {min(i+len(batch), total)}/{total} ({translated} translated)")

        if i + BATCH_SIZE < total:
            time.sleep(DELAY)

    p(f"  Done: {translated}/{total}")
    return translated

def fix_subclass_descriptions(conn):
    path = os.path.join(SRD_DIR, "5e-SRD-Subclasses.json")
    if not os.path.exists(path):
        p("  JSON file not found")
        return
    with open(path, encoding="utf-8") as f:
        data = json.load(f)

    fixed = 0
    for item in data:
        name = item.get("name", "")
        desc = item.get("description", "")
        if not name or not desc:
            continue
        cur = conn.execute(
            "SELECT 1 FROM subclasses WHERE name_en=? AND (description_en IS NULL OR description_en='')",
            (name,)
        )
        if cur.fetchone():
            conn.execute("UPDATE subclasses SET description_en=? WHERE name_en=?", (desc, name))
            fixed += 1
    conn.commit()
    p(f"  Fixed {fixed} subclass descriptions in DB")

def main():
    conn = sqlite3.connect(DB)

    p("=== Fixing subclass descriptions in DB ===")
    fix_subclass_descriptions(conn)

    tables = [
        ("race_traits", "id", "description_en", "description_zh"),
        ("feats", "id", "description_en", "description_zh"),
        ("subclasses", "id", "description_en", "description_zh"),
        ("equipment", "id", "description_en", "description_zh"),
        ("spells", "id", "desc_en", "desc_zh"),
    ]

    for table, pk, en_col, zh_col in tables:
        p(f"\n=== Translating {table} ===")
        total = conn.execute(f"SELECT COUNT(*) FROM [{table}]").fetchone()[0]
        existing = conn.execute(
            f"SELECT COUNT(*) FROM [{table}] WHERE [{zh_col}] IS NOT NULL AND [{zh_col}] != ''"
        ).fetchone()[0]
        p(f"  Total: {total}, already translated: {existing}")

        if existing < total:
            translate_table(conn, table, pk, en_col, zh_col)
        else:
            p("  Already fully translated!")

    conn.close()
    p("\n=== All translations complete! ===")

if __name__ == "__main__":
    main()
