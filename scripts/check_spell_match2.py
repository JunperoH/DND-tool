import sqlite3

conn5e = sqlite3.connect(r'E:\Claudework\DND-Sheets\dnd5e-data\data\generated\dnd5e.db')
c5e = conn5e.cursor()
conn5r = sqlite3.connect(r'E:\Claudework\DND-Sheets\dnd5e-data\data\generated\dnd5r.db')
c5r = conn5r.cursor()

check = ['Blade Ward', 'Friends', 'Thorn Whip', 'Hex', 'Armor of Agathys', 'Chromatic Orb']
for name in check:
    c5e.execute('SELECT name_en, name_zh FROM spells WHERE name_en=? COLLATE NOCASE', (name,))
    row5e = c5e.fetchone()
    c5r.execute('SELECT name_en, name_zh FROM spells WHERE name_en=? COLLATE NOCASE', (name,))
    row5r = c5r.fetchone()
    e5 = (row5e[0], row5e[1]) if row5e else (None, None)
    r5 = (row5r[0], row5r[1]) if row5r else (None, None)
    print(f'{name:30s} 5e_zh={e5[1]}  5r_zh={r5[1]}')

# 看5r法术表和5e法术表name_en长度差异
print('\n--- 5r spell count with 5e name match ---')
c5e.execute('SELECT name_en FROM spells WHERE name_zh IS NOT NULL')
names_5e = set()
for r in c5e.fetchall():
    names_5e.add(r[0].lower().strip())

c5r.execute('SELECT name_en FROM spells WHERE name_zh IS NULL OR name_zh = ""')
match = 0
nomatch = 0
for r in c5r.fetchall():
    if r[0].lower().strip() in names_5e:
        match += 1
    else:
        nomatch += 1
        print(f'  5r only: {r[0]}')
print(f'  Match in 5e: {match}, Not in 5e: {nomatch}')

conn5e.close()
conn5r.close()
