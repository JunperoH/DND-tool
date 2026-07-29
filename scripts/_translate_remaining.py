import sqlite3
from pathlib import Path

DB = Path(__file__).resolve().parent.parent / "data" / "generated" / "dnd5r.db"
conn = sqlite3.connect(str(DB))
conn.execute("PRAGMA encoding = 'UTF-8'")

def update_by_en(table, en, **kw):
    sets = {k: v for k, v in kw.items() if v}
    if not sets: return
    clauses = ", ".join(f"{k}=?" for k in sets)
    conn.execute(f"UPDATE [{table}] SET {clauses} WHERE name_en=?", list(sets.values()) + [en])

# ── Languages (match by name_en directly) ──
langs = {
    "Abyssal": "深渊语", "Celestial": "天界语", "Common": "通用语",
    "Common Sign Language": "通用手语", "Deep Speech": "深潜语",
    "Draconic": "龙语", "Druidic": "德鲁伊语", "Dwarvish": "矮人语",
    "Elvish": "精灵语", "Giant": "巨人语", "Gnomish": "侏儒语",
    "Goblin": "地精语", "Halfling": "半身人语", "Infernal": "炼狱语",
    "Orc": "兽人语", "Primordial": "原初语", "Sylvan": "林地语",
    "Thieves' Cant": "盗贼黑话", "Undercommon": "地底通用语",
}
for en, zh in langs.items():
    cur = conn.execute("SELECT 1 FROM languages WHERE name_en=? AND (name_zh IS NULL OR name_zh='')", (en,))
    if cur.fetchone():
        conn.execute("UPDATE languages SET name_zh=? WHERE name_en=?", (zh, en))
        print(f"  languages: {en} -> {zh}")

# ── Remaining spells (91) ──
spells = {
    "Arcane Gate": "奥术门", "Arcane Vigor": "奥术活力",
    "Armor of Agathys": "阿加莎的护甲", "Arms of Hadar": "哈达之臂",
    "Aura of Life": "生命灵光", "Aura of Purity": "净化灵光",
    "Aura of Vitality": "活力灵光", "Banishing Smite": "放逐斩",
    "Beast Sense": "野兽感知", "Befuddlement": "困惑术",
    "Bigby's Hand": "毕格比之手", "Blade Ward": "刀锋防护",
    "Blinding Smite": "致盲斩", "Charm Monster": "惑控怪物",
    "Chromatic Orb": "彩色球", "Circle of Power": "力量法阵",
    "Cloud of Daggers": "匕首之云", "Compelled Duel": "强制决斗",
    "Conjure Barrage": "召唤弹幕", "Conjure Volley": "召唤齐射",
    "Cordon of Arrows": "箭栅", "Crown of Madness": "疯狂冠冕",
    "Crusader's Mantle": "十字军斗篷", "Destructive Wave": "毁灭波动",
    "Dissonant Whispers": "不谐低语", "Divine Smite": "神圣斩击",
    "Dragon's Breath": "龙息术", "Drawmij's Instant Summons": "卓米吉的即时召唤",
    "Elemental Weapon": "元素武器", "Elementalism": "元素技艺",
    "Ensnaring Strike": "纠缠打击", "Evard's Black Tentacles": "艾伐的黑触手",
    "Feign Death": "假死术", "Fount of Moonlight": "月光之泉",
    "Friends": "交友术", "Grasping Vine": "擒抱藤",
    "Hail of Thorns": "荆棘之雨", "Hex": "灾祸术",
    "Hunger of Hadar": "哈达之饥", "Ice Knife": "冰刃",
    "Jallarzi's Storm of Radiance": "杰拉齐的辉光风暴",
    "Leomund's Secret Chest": "利奥蒙德的秘藏箱",
    "Leomund's Tiny Hut": "利奥蒙德的小屋",
    "Lightning Arrow": "闪电箭", "Melf's Acid Arrow": "梅尔夫酸箭",
    "Mind Sliver": "心灵切割", "Mind Spike": "心灵尖刺",
    "Mordenkainen's Faithful Hound": "魔邓肯的忠犬",
    "Mordenkainen's Magnificent Mansion": "魔邓肯的豪宅",
    "Mordenkainen's Private Sanctum": "魔邓肯的私人 sanctum",
    "Mordenkainen's Sword": "魔邓肯之剑",
    "Nystul's Magic Aura": "奈斯图的魔法灵光",
    "Otiluke's Freezing Sphere": "欧提路克的冷冻球",
    "Otiluke's Resilient Sphere": "欧提路克的灵动球",
    "Otto's Irresistible Dance": "欧图的不可抗拒之舞",
    "Phantasmal Force": "幻景之力",
    "Power Word Fortify": "强化真言",
    "Power Word Heal": "治愈真言",
    "Rary's Telepathic Bond": "拉瑞的 telepathic 链接",
    "Ray of Sickness": "致病射线",
    "Searing Smite": "灼热斩",
    "Shining Smite": "光耀斩",
    "Sorcerous Burst": "法术爆发",
    "Staggering Smite": "震慑斩",
    "Starry Wisp": "星之火",
    "Steel Wind Strike": "钢铁风暴打击",
    "Summon Aberration": "召唤异怪",
    "Summon Beast": "召唤野兽",
    "Summon Celestial": "召唤天界生物",
    "Summon Construct": "召唤构装体",
    "Summon Dragon": "召唤龙",
    "Summon Elemental": "召唤元素",
    "Summon Fey": "召唤精类",
    "Summon Fiend": "召唤魔族",
    "Summon Undead": "召唤亡灵",
    "Swift Quiver": "速射箭袋",
    "Synaptic Static": "突触静止",
    "Tasha's Bubbling Cauldron": "塔莎的沸腾坩埚",
    "Tasha's Hideous Laughter": "塔莎的狂笑术",
    "Telepathy": "心灵感应",
    "Tenser's Floating Disk": "坦瑟的浮碟",
    "Thorn Whip": "荆棘之鞭",
    "Thunderclap": "雷鸣波",
    "Thunderous Smite": "雷鸣斩",
    "Toll the Dead": "丧钟",
    "Tsunami": "海啸",
    "Vitriolic Sphere": "强酸球",
    "Witch Bolt": "巫术箭",
    "Word of Radiance": "光辉圣言",
    "Wrathful Smite": "愤怒斩",
    "Yolande's Regal Presence": "尤兰达的皇家威仪",
}
for en, zh in spells.items():
    cur = conn.execute("SELECT 1 FROM spells WHERE name_en=? AND (name_zh IS NULL OR name_zh='')", (en,))
    if cur.fetchone():
        conn.execute("UPDATE spells SET name_zh=? WHERE name_en=?", (zh, en))
        print(f"  spell: {en} -> {zh}")

# ── Equipment (copy more from 5e where possible, or hardcode remaining) ──
remaining_equip = conn.execute(
    "SELECT name_en FROM equipment WHERE name_zh IS NULL OR name_zh='' ORDER BY name_en"
).fetchall()
remaining_equip = [r[0] for r in remaining_equip]

# Hardcode translations for remaining equipment
equip_trans = {
    "Alchemist's Fire": "炼金火焰", "Alchemist's Supplies": "炼金工具",
    "Amulet": "护符", "Antitoxin": "抗毒剂", "Arrows": "箭矢",
    "Backpack": "背包", "Bagpipes": "风笛", "Ball bearings": "滚珠",
    "Barrel": "木桶", "Basket": "篮子", "Bedroll": "铺盖卷",
    "Bell": "铃铛", "Blanket": "毯子", "Block and tackle": "滑轮组",
    "Blowgun": "吹箭", "Bolts": "弩矢", "Book": "书", "Bottle, Glass": "玻璃瓶",
    "Brewer's Supplies": "酿酒工具", "Bucket": "水桶",
    "Bullets, Firearm": "子弹（火器）", "Bullets, Sling": "弹丸（投石索）",
    "Burglar's Pack": "盗贼工具包", "Calligrapher's Supplies": "书法工具",
    "Caltrops": "铁蒺藜", "Candle": "蜡烛",
    "Carpenter's Tools": "木匠工具", "Cartographer's Tools": "制图工具",
    "Case, Crossbow Bolt": "弩矢盒", "Case, Map or Scroll": "地图卷轴盒",
    "Chain": "铁链", "Chest": "箱子", "Climber's Kit": "攀爬工具包",
    "Clothes, Fine": "华服", "Clothes, Traveler's": "旅行者服装",
    "Cobbler's Tools": "修鞋工具", "Component Pouch": "施法材料包",
    "Cook's Utensils": "烹饪用具", "Costume": "戏服", "Crowbar": "撬棍",
    "Crystal": "水晶", "Dice": "骰子", "Diplomat's Pack": "外交官工具包",
    "Disguise Kit": "易容工具", "Dragonchess": "龙棋",
    "Drum": "鼓", "Dulcimer": "扬琴", "Dungeoneer's Pack": "地城探险工具包",
    "Emblem": "徽章", "Entertainer's Pack": "艺人工具包",
    "Explorer's Pack": "探险工具包", "Flask": "扁瓶", "Flute": "长笛",
    "Forgery Kit": "伪造工具", "Glassblower's Tools": "玻璃吹制工具",
    "Grappling Hook": "抓钩", "Healer's Kit": "医疗包",
    "Herbalism Kit": "草药工具", "Holy Water": "圣水", "Horn": "号角",
    "Hunting Trap": "捕兽夹", "Ink": "墨水", "Ink Pen": "墨水笔",
    "Jeweler's Tools": "珠宝工具", "Jug": "水罐", "Ladder": "梯子",
    "Lamp": "提灯", "Lantern, Bullseye": "牛眼提灯",
    "Lantern, Hooded": "有罩提灯", "Leatherworker's Tools": "皮匠工具",
    "Lock": "锁", "Magnifying Glass": "放大镜", "Manacles": "镣铐",
    "Map": "地图", "Mason's Tools": "石匠工具", "Mirror": "镜子",
    "Navigator's Tools": "导航工具", "Needles": "针",
    "Oil": "油", "Orb": "宝珠", "Painter's Supplies": "画家工具",
    "Pan flute": "排箫", "Paper": "纸", "Parchment": "羊皮纸",
    "Perfume": "香水", "Playing Cards": "扑克牌", "Poison, Basic": "基础毒药",
    "Poisoner's Kit": "制毒工具", "Pole": "长杆", "Pot, Iron": "铁锅",
    "Potion of Healing": "治疗药水", "Potter's Tools": "陶匠工具",
    "Pouch": "小袋", "Priest's Pack": "牧师工具包", "Quiver": "箭袋",
    "Ram, Portable": "便携攻城锤", "Rations": "干粮",
    "Reliquary": "圣物匣", "Robe": "长袍", "Rod": "权杖",
    "Rope": "绳索", "Sack": "麻袋", "Scholar's Pack": "学者工具包",
    "Shawm": "肖姆管", "Signal Whistle": "信号哨", "Smith's Tools": "铁匠工具",
    "Spellbook": "法术书", "Spikes, Iron": "铁刺",
    "Sprig of Mistletoe": "槲寄生枝", "Spyglass": "望远镜",
    "Staff": "法杖", "String": "细绳",
    "Thieves' Tools": "盗贼工具", "Three-Dragon Ante": "三龙赌牌",
    "Tinker's Tools": "工匠工具", "Tinderbox": "火绒盒",
    "Torch": "火把", "Vial": "小瓶", "Viol": "提琴", "Wand": "魔杖",
    "Waterskin": "水袋", "Weaver's Tools": "织工工具",
    "Woodcarver's Tools": "木雕工具", "Yew Wand": "紫杉魔杖",
}
for en, zh in equip_trans.items():
    if en in remaining_equip:
        conn.execute("UPDATE equipment SET name_zh=? WHERE name_en=?", (zh, en))
        print(f"  equipment: {en} -> {zh}")

# ── Weapon Property "Range" ──
cur = conn.execute("SELECT 1 FROM weapon_properties WHERE name_en='Range' AND (name_zh IS NULL OR name_zh='')")
if cur.fetchone():
    conn.execute("UPDATE weapon_properties SET name_zh=? WHERE name_en='Range'", ("射程",))
    print("  weapon_properties: Range -> 射程")

conn.commit()

print("\n=== Final === ")
for t in ["languages", "weapon_properties", "spells", "equipment"]:
    total = conn.execute(f"SELECT COUNT(*) FROM [{t}]").fetchone()[0]
    zh = conn.execute(f"SELECT COUNT(*) FROM [{t}] WHERE name_zh IS NOT NULL AND name_zh != ''").fetchone()[0]
    print(f"  {t}: {zh}/{total}")

conn.close()
