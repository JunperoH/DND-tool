import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
r = conn.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='classes'").fetchone()
print(r[0])
conn.close()
