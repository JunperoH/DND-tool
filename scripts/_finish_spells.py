"""
Finish remaining spell descriptions.
"""
import sqlite3, time, sys
from deep_translator import GoogleTranslator

DB = "data/generated/dnd5r.db"

def p(msg):
    print(msg, flush=True)

def main():
    conn = sqlite3.connect(DB)
    
    # Get remaining untranslated spells
    rows = conn.execute(
        "SELECT id, desc_en FROM spells WHERE (desc_zh IS NULL OR desc_zh = '') AND (desc_en IS NOT NULL AND desc_en != '')"
    ).fetchall()
    
    if not rows:
        p("All spells already translated!")
        return
    
    total = len(rows)
    p(f"Translating {total} remaining spells...")
    
    translator = GoogleTranslator(source="en", target="zh-CN")
    translated = 0
    
    for i in range(0, total, 3):
        batch = rows[i:i+3]
        texts = [r[1] for r in batch]
        ids = [r[0] for r in batch]
        
        try:
            zh_texts = translator.translate_batch(texts)
        except Exception as e:
            p(f"Batch error: {e}, retrying individually...")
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
                conn.execute("UPDATE spells SET desc_zh=? WHERE id=?", (zh, sp_id))
                translated += 1
        
        conn.commit()
        p(f"Progress: {min(i+3, total)}/{total}")
        
        if i + 3 < total:
            time.sleep(2)
    
    p(f"Done: {translated}/{total} spell descriptions translated")
    conn.close()

if __name__ == "__main__":
    main()
