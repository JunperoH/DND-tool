import sqlite3
conn = sqlite3.connect("data/generated/dnd5r.db")
items = [
    ("Acid", "强酸"), ("Half-Plate Armor", "半身板甲"),
    ("Hand Crossbow", "手弩"), ("Heavy Crossbow", "重弩"),
    ("Light Crossbow", "轻弩"), ("Light Hammer", "轻锤"),
    ("Musket", "火枪"), ("Pistol", "手枪"),
    ("Spell Scroll, Cantrip", "法术卷轴（戏法）"),
    ("Spell Scroll, Level 1", "法术卷轴（1环）"),
    ("Tent", "帐篷"), ("War Pick", "战镐"),
]
for en, zh in items:
    conn.execute("UPDATE equipment SET name_zh=? WHERE name_en=?", (zh, en))
    print(f"  {en} -> {zh}")
conn.commit()

# Final summary
print("\n=== Final Translation Summary ===")
for t in ["ability_scores", "skills", "languages", "conditions", "damage_types",
           "magic_schools", "weapon_properties", "races", "subraces", "race_traits",
           "classes", "subclasses", "backgrounds", "feats", "spells", "equipment"]:
    total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    zh = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    print(f"  {t}: {zh}/{total}")
conn.close()
