import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
tables = ['races','subraces','race_traits','classes','subclasses','backgrounds','feats','spells','equipment']
for t in tables:
    cols = [r[1] for r in conn.execute(f"PRAGMA table_info([{t}])").fetchall()]
    desc_zh_col = [c for c in cols if 'description' in c.lower() and 'zh' in c.lower()]
    total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    for dc in desc_zh_col:
        done = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE [{dc}] IS NOT NULL AND [{dc}] != ''").fetchone()[0]
        # count chars in description_en total
        en_chars = conn.execute(f"SELECT SUM(LENGTH([{dc.replace('_zh','_en')}])) FROM [{t}]").fetchone()[0] or 0
        print(f"{t}.{dc}: {done}/{total}  (en chars: {en_chars})")
conn.close()
