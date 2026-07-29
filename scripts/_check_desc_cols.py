import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
tables = ['races','subraces','race_traits','classes','subclasses','backgrounds','feats','spells','equipment']
for t in tables:
    cols = [r[1] for r in conn.execute(f"PRAGMA table_info([{t}])").fetchall()]
    desc_cols = [c for c in cols if 'desc' in c.lower()]
    print(f"{t}: {desc_cols}")
    if desc_cols:
        # Check first row sample
        row = conn.execute(f"SELECT {','.join(desc_cols[:2])} FROM [{t}] LIMIT 1").fetchone()
        if row:
            print(f"  sample: {row}")
    print()
conn.close()
