import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
for t in ["spells", "equipment", "backgrounds", "races"]:
    r = conn.execute(f"SELECT sql FROM sqlite_master WHERE type='table' AND name='{t}'").fetchone()
    print(f"\n--- {t} ---")
    print(r[0])
conn.close()
