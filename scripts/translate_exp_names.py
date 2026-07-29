import sqlite3, time
from deep_translator import GoogleTranslator

DB = "data/generated/dnd5r.db"
BATCH_SIZE = 5
DELAY = 1.5

def p(msg):
    print(msg, flush=True)

def translate_names(conn, table, name_col="name_en", zh_col="name_zh"):
    rows = conn.execute(
        f"SELECT id, [{name_col}] FROM [{table}] "
        f"WHERE ([{zh_col}] IS NULL OR [{zh_col}] = '') "
        f"AND [{name_col}] IS NOT NULL AND [{name_col}] != ''"
    ).fetchall()
    
    if not rows:
        p(f"  {table}: all names already translated")
        return 0
    
    total = len(rows)
    p(f"  {table}: translating {total} names...")
    
    translator = GoogleTranslator(source="en", target="zh-CN")
    translated = 0
    
    for i in range(0, total, BATCH_SIZE):
        batch = rows[i:i+BATCH_SIZE]
        texts = [r[1] for r in batch]
        ids = [r[0] for r in batch]
        
        try:
            zh_texts = translator.translate_batch(texts)
        except Exception as e:
            p(f"  Batch error: {e}, retrying...")
            time.sleep(2)
            zh_texts = []
            for t in texts:
                try:
                    zh_texts.append(translator.translate(t))
                except:
                    zh_texts.append("")
                time.sleep(1)
        
        for sp_id, zh in zip(ids, zh_texts):
            if zh:
                # Clean up - Google Translate might include extra text for names
                zh = zh.strip()
                conn.execute(
                    f"UPDATE [{table}] SET [{zh_col}]=? WHERE id=?",
                    (zh, sp_id)
                )
                translated += 1
        
        conn.commit()
        if (i + BATCH_SIZE) % 20 == 0 or i + BATCH_SIZE >= total:
            p(f"    {min(i+BATCH_SIZE, total)}/{total}")
        
        if i + BATCH_SIZE < total:
            time.sleep(DELAY)
    
    p(f"  {table}: {translated} names translated")
    return translated

def main():
    conn = sqlite3.connect(DB)
    
    tables = [
        "races", "classes", "backgrounds", "spells", "equipment",
    ]
    
    total = 0
    for t in tables:
        count = conn.execute(
            f"SELECT COUNT(*) FROM [{t}] "
            f"WHERE (name_zh IS NULL OR name_zh = '') "
            f"AND name_en IS NOT NULL AND name_en != ''"
        ).fetchone()[0]
        total += count
    
    if total == 0:
        p("All names already translated!")
        conn.close()
        return
    
    p(f"Total untranslated names: {total}")
    
    for t in tables:
        total += translate_names(conn, t)
    
    conn.close()
    p("\n=== Name translation complete! ===")

if __name__ == "__main__":
    main()
