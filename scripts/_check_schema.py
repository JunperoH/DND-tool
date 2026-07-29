import sqlite3, sys
db = sys.argv[1]
conn = sqlite3.connect(db)
cur = conn.execute("SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name")
for name, sql in cur.fetchall():
    cols = [line.strip().split()[0] for line in sql.split('\n') if line.strip().startswith(('    ', '\t')) and 'CREATE' not in line]
    print(f"{name}: {', '.join(cols)}")
conn.close()
