import sqlite3, time
from deep_translator import GoogleTranslator

DB = "data/generated/dnd5r.db"
BATCH_SIZE = 20
DELAY = 2.0
CHECKPOINT = 100

def p(msg):
    print(msg, flush=True)

conn = sqlite3.connect(DB)
rows = conn.execute(
    "SELECT id, name_en FROM equipment "
    "WHERE (name_zh IS NULL OR name_zh = '') "
    "AND name_en IS NOT NULL AND name_en != ''"
).fetchall()

total = len(rows)
p(f"Translating {total} equipment names...")

translator = GoogleTranslator(source="en", target="zh-CN")
translated = 0

for i in range(0, total, BATCH_SIZE):
    batch = rows[i:i+BATCH_SIZE]
    texts = [r[1] for r in batch]
    ids = [r[0] for r in batch]

    try:
        zh_texts = translator.translate_batch(texts)
    except Exception as e:
        p(f"  Batch error: {e}")
        time.sleep(3)
        zh_texts = []
        for t in texts:
            try:
                zh_texts.append(translator.translate(t))
            except:
                zh_texts.append("")
            time.sleep(1)

    for sp_id, zh in zip(ids, zh_texts):
        if zh:
            zh = zh.strip()
            conn.execute("UPDATE equipment SET name_zh=? WHERE id=?", (zh, sp_id))
            translated += 1

    conn.commit()
    if translated % CHECKPOINT == 0 or i + BATCH_SIZE >= total:
        p(f"  {min(i+BATCH_SIZE, total)}/{total} ({translated} translated)")

    if i + BATCH_SIZE < total:
        time.sleep(DELAY)

p(f"\nDone: {translated}/{total} equipment names translated")
conn.close()
