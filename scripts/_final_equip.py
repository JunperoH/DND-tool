"""Translate remaining equipment names - pre-clean game terms for better translation."""
import sqlite3, time, re
from deep_translator import GoogleTranslator

DB = "data/generated/dnd5r.db"
conn = sqlite3.connect(DB)

rows = conn.execute(
    "SELECT id, name_en FROM equipment "
    "WHERE (name_zh IS NULL OR name_zh = '') "
    "AND name_en IS NOT NULL AND name_en != ''"
).fetchall()
total = len(rows)
print(f"Remaining: {total}")

if total == 0:
    print("All done!")
    conn.close()
    exit()

# Pre-clean names: replace D&D game terms with more translatable versions
REPLACE = {
    "Enspelled ": "Magical ",
    "Cantrip": "Cantrip",
}
t = GoogleTranslator(source="en", target="zh-CN")
done = 0

for i in range(0, total, 30):
    batch = rows[i:i+30]
    texts = [r[1] for r in batch]
    ids = [r[0] for r in batch]
    
    # Pre-clean: remove parentheses content that might confuse translator
    clean_texts = []
    for tx in texts:
        # Remove parenthesized suffixes for cleaner translation
        clean = re.sub(r'\s*\([^)]*\)', '', tx).strip()
        clean_texts.append(clean)
    
    try:
        zh = t.translate_batch(clean_texts)
    except Exception as e:
        print(f"  Batch error at {i}: {e}")
        time.sleep(3)
        zh = []
        for ti, tx in enumerate(clean_texts):
            try:
                zh.append(t.translate(tx))
            except:
                zh.append("")
            time.sleep(1)
    
    for sp_id, z in zip(ids, zh):
        if z and z.strip():
            # Extract parenthesized part from original name
            orig = dict(zip(ids, texts))[sp_id]
            paren = re.search(r'\(([^)]+)\)', orig)
            paren_suffix = ""
            if paren:
                pt = paren.group(1)
                if pt == "Cantrip":
                    paren_suffix = "（戏法）"
                elif pt.startswith("Level "):
                    paren_suffix = f"（{pt.replace('Level ', '')}环）"
                else:
                    paren_suffix = f"（{pt}）"
            conn.execute("UPDATE equipment SET name_zh=? WHERE id=?", (z.strip() + paren_suffix, sp_id))
            done += 1
    
    conn.commit()
    print(f"  {min(i+30, total)}/{total} ({done} translated)")
    time.sleep(1.5)

print(f"Done: {done}/{total}")
conn.close()
