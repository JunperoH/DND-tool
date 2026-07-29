"""
Translate class_features and feats (name_zh + description_zh) in dnd5r.db using Google Translate.
"""

import sqlite3, time
from deep_translator import GoogleTranslator

DB = "data/generated/dnd5r.db"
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

def translate_column(conn, table, pk_col, src_col, tgt_col, translator, label=""):
    rows = conn.execute(
        f"SELECT {pk_col}, {src_col} FROM [{table}] "
        f"WHERE ({tgt_col} IS NULL OR {tgt_col} = '') "
        f"AND ({src_col} IS NOT NULL AND {src_col} != '')"
    ).fetchall()

    if not rows:
        p(f"  {label}: Nothing to translate.")
        return 0

    total = len(rows)
    p(f"  {label}: Found {total} items to translate")
    translated = 0

    for i in range(0, total, BATCH_SIZE):
        batch = rows[i:i+BATCH_SIZE]
        texts = [r[1][:4800] for r in batch]
        pk_vals = [r[0] for r in batch]

        zh_texts = translate_batch(translator, texts)

        for pk, zh in zip(pk_vals, zh_texts):
            if zh:
                conn.execute(
                    f"UPDATE [{table}] SET [{tgt_col}]=? WHERE [{pk_col}]=?",
                    (zh, pk)
                )
                translated += 1

        conn.commit()
        if (i + BATCH_SIZE) % 15 == 0 or i + BATCH_SIZE >= total:
            p(f"    Progress: {min(i+len(batch), total)}/{total} ({translated} translated)")

        if i + BATCH_SIZE < total:
            time.sleep(DELAY)

    p(f"  {label}: Done {translated}/{total}")
    return translated


def main():
    conn = sqlite3.connect(DB)
    translator = init_translator()

    # ── class_features ──
    p("=== class_features ===")
    total = conn.execute("SELECT COUNT(*) FROM class_features").fetchone()[0]
    existing_name = conn.execute("SELECT COUNT(*) FROM class_features WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    existing_desc = conn.execute("SELECT COUNT(*) FROM class_features WHERE description_zh IS NOT NULL AND description_zh != ''").fetchone()[0]
    p(f"  Total: {total}, name_zh: {existing_name}/{total}, desc_zh: {existing_desc}/{total}")

    translate_column(conn, "class_features", "id", "name_en", "name_zh", translator, "name_zh")
    translate_column(conn, "class_features", "id", "description_en", "description_zh", translator, "description_zh")

    # ── feats (only untranslated) ──
    p("\n=== feats ===")
    total = conn.execute("SELECT COUNT(*) FROM feats").fetchone()[0]
    existing_name = conn.execute("SELECT COUNT(*) FROM feats WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    existing_desc = conn.execute("SELECT COUNT(*) FROM feats WHERE description_zh IS NOT NULL AND description_zh != ''").fetchone()[0]
    p(f"  Total: {total}, name_zh: {existing_name}/{total}, desc_zh: {existing_desc}/{total}")

    translate_column(conn, "feats", "id", "name_en", "name_zh", translator, "name_zh")
    translate_column(conn, "feats", "id", "description_en", "description_zh", translator, "description_zh")

    conn.close()
    p("\n=== All translations complete! ===")


if __name__ == "__main__":
    main()