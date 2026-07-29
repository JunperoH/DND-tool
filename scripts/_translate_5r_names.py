import sqlite3, os
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
DB = BASE / "data" / "generated" / "dnd5r.db"
E5 = BASE / "data" / "generated" / "dnd5e.db"

conn = sqlite3.connect(str(DB))
conn.execute("PRAGMA encoding = 'UTF-8'")

def match_by_en(table, en, **kw):
    sets = {k: v for k, v in kw.items() if v}
    if not sets: return False
    cur = conn.execute(f"SELECT 1 FROM [{table}] WHERE name_en=? AND (name_zh IS NULL OR name_zh='')", (en,))
    if cur.fetchone():
        set_clause = ", ".join(f"{k}=?" for k in sets)
        conn.execute(f"UPDATE [{table}] SET {set_clause} WHERE name_en=?", list(sets.values()) + [en])
        return True
    return False

# ── 1. Races ──
for en, zh in [("Goliath", "巨人裔"), ("Orc", "兽人")]:
    if match_by_en("races", en, name_zh=zh):
        print(f"  races: {en} -> {zh}")

# ── 2. Subraces ──
sub_trans = {
    "Draconic Ancestor: Black": "龙族始祖：黑龙", "Draconic Ancestor: Blue": "龙族始祖：蓝龙",
    "Draconic Ancestor: Brass": "龙族始祖：黄铜龙", "Draconic Ancestor: Bronze": "龙族始祖：青铜龙",
    "Draconic Ancestor: Copper": "龙族始祖：赤铜龙", "Draconic Ancestor: Gold": "龙族始祖：金龙",
    "Draconic Ancestor: Green": "龙族始祖：绿龙", "Draconic Ancestor: Red": "龙族始祖：红龙",
    "Draconic Ancestor: Silver": "龙族始祖：银龙", "Draconic Ancestor: White": "龙族始祖：白龙",
    "Elven Lineage: Drow": "精灵世系：卓尔", "Elven Lineage: High Elf": "精灵世系：高等精灵",
    "Elven Lineage: Wood Elf": "精灵世系：木精灵",
    "Fiendish Legacy: Abyssal": "魔族传承：深渊", "Fiendish Legacy: Chthonic": "魔族传承：冥界",
    "Fiendish Legacy: Infernal": "魔族传承：炼狱",
    "Giant Ancestry: Cloud's Jaunt": "巨人血统：云之瞬移", "Giant Ancestry: Fire's Burn": "巨人血统：火之灼烧",
    "Giant Ancestry: Frost's Chill": "巨人血统：霜之寒凛", "Giant Ancestry: Hill's Tumble": "巨人血统：山之滚落",
    "Giant Ancestry: Stone's Endurance": "巨人血统：石之坚韧", "Giant Ancestry: Storm's Thunder": "巨人血统：暴风之雷",
    "Gnomish Lineage: Forest Gnome": "侏儒世系：森林侏儒", "Gnomish Lineage: Rock Gnome": "侏儒世系：岩侏儒",
}
for en, zh in sub_trans.items():
    if match_by_en("subraces", en, name_zh=zh):
        print(f"  subraces: {en} -> {zh}")

# ── 3. Race Traits ──
trait_trans = {
    "Adrenaline Rush": "肾上腺素涌动", "Brave": "勇敢",
    "Darkvision (120 ft.)": "黑暗视觉（120尺）", "Darkvision (60 ft.)": "黑暗视觉（60尺）",
    "Draconic Ancestry": "龙族始祖", "Breath Weapon: Acid": "喷吐武器：强酸",
    "Breath Weapon: Cold": "喷吐武器：冷冻", "Breath Weapon: Fire": "喷吐武器：火焰",
    "Breath Weapon: Lightning": "喷吐武器：闪电", "Breath Weapon: Poison": "喷吐武器：毒素",
    "Damage Resistance: Acid": "伤害抗性：强酸", "Damage Resistance: Cold": "伤害抗性：冷冻",
    "Damage Resistance: Fire": "伤害抗性：火焰", "Damage Resistance: Lightning": "伤害抗性：闪电",
    "Damage Resistance: Poison": "伤害抗性：毒素", "Damage Resistance: Necrotic": "伤害抗性：黯蚀",
    "Draconic Flight": "龙族飞行", "Dwarven Resilience": "矮人韧性", "Dwarven Toughness": "矮人体魄",
    "Elven Lineage": "精灵世系", "Fey Ancestry": "精类血统", "Fiendish Legacy": "魔族传承",
    "Giant Ancestry": "巨人血统", "Gnomish Cunning": "侏儒狡黠", "Gnomish Lineage": "侏儒世系",
    "Giant Ancestry: Cloud's Jaunt": "巨人血统：云之瞬移", "Giant Ancestry: Fire's Burn": "巨人血统：火之灼烧",
    "Giant Ancestry: Frost's Chill": "巨人血统：霜之寒凛", "Giant Ancestry: Hill's Tumble": "巨人血统：山之滚落",
    "Giant Ancestry: Stone's Endurance": "巨人血统：石之坚韧", "Giant Ancestry: Storm's Thunder": "巨人血统：暴风之雷",
    "Gnomish Lineage: Forest Gnome": "侏儒世系：森林侏儒", "Gnomish Lineage: Rock Gnome": "侏儒世系：岩侏儒",
    "Halfling Nimbleness": "半身人灵巧", "High Elf: Cantrip Versatility": "高等精灵：戏法更换",
    "Keen Senses": "敏锐感官", "Large Form": "大体型",
    "Chill Touch": "冷冻之触", "Dancing Lights": "舞光术", "Darkness": "黑暗术",
    "Detect Magic": "侦测魔法", "Faerie Fire": "妖火", "False Life": "虚假生命",
    "Fire Bolt": "火焰箭", "Hellish Rebuke": "炼狱叱喝", "Hold Person": "人类定身术",
    "Longstrider": "大步奔行", "Mending": "修复术", "Minor Illusion": "次级幻影",
    "Misty Step": "迷踪步", "Pass without Trace": "行踪无迹", "Poison Spray": "毒液溅射",
    "Ray of Enfeeblement": "衰弱射线", "Ray of Sickness": "致病射线",
    "Luck": "幸运", "Naturally Stealthy": "天生隐匿", "Otherworldly Presence": "异界存在",
    "Powerful Build": "强力体魄", "Relentless Endurance": "不屈耐力",
    "Resourceful": "足智多谋", "Skillful": "技艺娴熟", "Stonecunning": "岩石敏锐",
    "Trance": "出神", "Versatile": "多才多艺",
    "Wood Elf: Movement Speed Increase": "木精灵：速度提升",
}
for en, zh in trait_trans.items():
    if match_by_en("race_traits", en, name_zh=zh):
        print(f"  race_traits: {en} -> {zh}")

# ── 4. Subclasses ──
sc_trans = {
    "Circle of the Land": "大地结社", "College of Lore": "学识学院",
    "Draconic Sorcery": "龙族魔法", "Evoker": "塑能师",
    "Fiend Patron": "魔族宗主", "Life Domain": "生命领域",
    "Oath of Devotion": "奉献之誓", "Path of the Berserker": "狂战士之道",
    "Warrior of the Open Hand": "空手武僧",
}
for en, zh in sc_trans.items():
    if match_by_en("subclasses", en, name_zh=zh):
        print(f"  subclasses: {en} -> {zh}")

# ── 5. Backgrounds ──
bg_trans = {"Criminal": "罪犯", "Sage": "贤者", "Soldier": "士兵"}
for en, zh in bg_trans.items():
    if match_by_en("backgrounds", en, name_zh=zh):
        print(f"  backgrounds: {en} -> {zh}")

# ── 6. Feats ──
feat_trans = {
    "Ability Score Improvement": "属性值提升", "Alert": "警觉", "Archery": "箭术",
    "Boon of Combat Prowess": "战斗神威祝福", "Boon of Dimensional Travel": "次元旅行祝福",
    "Boon of Fate": "命运祝福", "Boon of Irresistible Offense": "不可阻挡攻势祝福",
    "Boon of Spell Recall": "法术回忆祝福", "Boon of the Night Spirit": "夜灵祝福",
    "Boon of Truesight": "真知祝福", "Defense": "防御", "Great Weapon Fighting": "巨武器战斗",
    "Magic Initiate": "魔法学徒", "Savage Attacker": "凶蛮攻击者",
    "Skilled": "技艺熟练", "Two Weapon Fighting": "双武器战斗",
}
for en, zh in feat_trans.items():
    if match_by_en("feats", en, name_zh=zh):
        print(f"  feats: {en} -> {zh}")

# ── 7. Weapon Properties ──
wp_trans = {"Cleave": "劈斩", "Graze": "擦伤", "Nick": "划切", "Push": "推击",
            "Sap": "削弱", "Slow": "迟滞", "Topple": "击倒", "Vex": "烦扰"}
for en, zh in wp_trans.items():
    if match_by_en("weapon_properties", en, name_zh=zh):
        print(f"  weapon_properties: {en} -> {zh}")

# ── 8. Copy from dnd5e.db ──
if os.path.exists(str(E5)):
    conn5 = sqlite3.connect(str(E5))
    for table in ["spells", "equipment", "languages"]:
        rows = conn5.execute(
            f"SELECT name_en, name_zh FROM [{table}] WHERE name_zh IS NOT NULL AND name_zh != ''"
        ).fetchall()
        cnt = 0
        for en, zh in rows:
            cur = conn.execute(
                f"SELECT 1 FROM [{table}] WHERE name_en=? AND (name_zh IS NULL OR name_zh='')",
                (en,)
            )
            if cur.fetchone():
                conn.execute(f"UPDATE [{table}] SET name_zh=? WHERE name_en=?", (zh, en))
                cnt += 1
        print(f"  {table}: {cnt} copied from dnd5e.db")
    conn5.close()

conn.commit()

print("\n=== Summary ===")
for t in ["ability_scores","skills","languages","conditions","damage_types","magic_schools","weapon_properties","races","subraces","race_traits","classes","subclasses","backgrounds","feats","spells","equipment"]:
    total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    zh = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    print(f"  {t}: {zh}/{total}")
conn.close()
