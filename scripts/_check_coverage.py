import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
for t in ["races","classes","backgrounds","spells","equipment"]:
    total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    name_zh = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    desc_col = "desc_zh" if t == "spells" else "description_zh"
    desc_count = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE [{desc_col}] IS NOT NULL AND [{desc_col}] != ''").fetchone()[0]
    print(f"{t}: {name_zh}/{total} names_zh, {desc_count}/{total} {desc_col}")
conn.close()
