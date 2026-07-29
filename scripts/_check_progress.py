import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
tables = ["race_traits","feats","subclasses","equipment","spells"]
for t in tables:
    zcol = "desc_zh" if t == "spells" else "description_zh"
    ecol = "desc_en" if t == "spells" else "description_en"
    total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    zh = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE [{zcol}] IS NOT NULL AND [{zcol}] != ''").fetchone()[0]
    en = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE [{ecol}] IS NOT NULL AND [{ecol}] != ''").fetchone()[0]
    print(f"{t}: desc_zh={zh}/{total}, desc_en={en}/{total}")
conn.close()
