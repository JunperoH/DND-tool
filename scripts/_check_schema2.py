import sqlite3, re, sys

db = sys.argv[1]
conn = sqlite3.connect(db)
cur = conn.execute("SELECT name, sql FROM sqlite_master WHERE type='table' AND sql IS NOT NULL ORDER BY name")
for name, sql in cur.fetchall():
    cols = re.findall(r'^\s+(\w+)\s', sql, re.MULTILINE)
    print(f"{name}: {', '.join(cols)}")
conn.close()
