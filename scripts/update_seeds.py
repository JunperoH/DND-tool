#!/usr/bin/env python3
"""
update_seeds.py
补充完整翻译种子：classes, subclasses, 缺失的spells, equipment (部分)
"""

import json
import re
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent
SEEDS_DIR = BASE_DIR / "data" / "seeds"
RAW_DIR = BASE_DIR / "data" / "raw"

# ============================================================
# 1. Classes 映射（英文→中文）
# ============================================================
CLASSES_ZH = {
    "barbarian": "野蛮人",
    "bard": "吟游诗人",
    "cleric": "牧师",
    "druid": "德鲁伊",
    "fighter": "战士",
    "monk": "武僧",
    "paladin": "圣武士",
    "ranger": "游侠",
    "rogue": "游荡者",
    "sorcerer": "术士",
    "warlock": "邪术师",
    "wizard": "法师",
}

# ============================================================
# 2. Subclasses 映射（英文→中文）
# ============================================================
SUBCLASSES_ZH = {
    "berserker": "蛮族之路",
    "lore": "逸闻学院",
    "life": "生命领域",
    "land": "大地结社",
    "champion": "冠军勇士",
    "open-hand": "散打宗",
    "devotion": "奉献誓言",
    "hunter": "猎人",
    "thief": "盗贼",
    "draconic": "龙族血统",
    "fiend": "邪魔",
    "evocation": "塑能学派",
}

# ============================================================
# 3. 缺失的 20 个法术映射（5e-database名 → CHM中文）
# ============================================================
MISSING_SPELLS_ZH = {
    "acid-arrow": "马友夫强酸箭",
    "antipathy-sympathy": "嫌恶/同情",
    "arcane-hand": "毕格比之手",
    "arcane-sword": "摩登肯之剑",
    "arcanists-magic-aura": "尼斯图魔法灵光",
    "black-tentacles": "艾伐黑触手",
    "blindness-deafness": "目盲/耳聋",
    "enlarge-reduce": "变大/缩小",
    "faithful-hound": "摩登肯忠犬",
    "floating-disk": "谭森浮碟",
    "freezing-sphere": "欧提路克冰封法球",
    "hideous-laughter": "塔莎狂笑术",
    "instant-summons": "卓姆吉瞬间召唤",
    "irresistible-dance": "奥图迷舞",
    "magnificent-mansion": "摩登肯豪宅",
    "private-sanctum": "摩登肯秘法密室",
    "resilient-sphere": "欧提路克灵动法球",
    "secret-chest": "李欧蒙秘藏箱",
    "telepathic-bond": "瑞瑞心灵连线",
    "tiny-hut": "李欧蒙小屋",
}

def update_seed_file(seed_name, new_entries, id_field="id", name_zh_field="name_zh"):
    """更新种子JSON文件，添加缺失的翻译"""
    path = SEEDS_DIR / seed_name
    if path.exists():
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)
    else:
        data = []
    
    updated = 0
    for entry in data:
        eid = entry.get(id_field)
        if eid in new_entries:
            entry[name_zh_field] = new_entries[eid]
            updated += 1
    
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"[{seed_name}] updated {updated} entries")

def create_classes_seed():
    """创建 classes 翻译种子"""
    import sqlite3
    conn = sqlite3.connect(BASE_DIR / "data" / "generated" / "dnd5e.db")
    cursor = conn.cursor()
    cursor.execute("SELECT id, name_en FROM classes")
    rows = cursor.fetchall()
    conn.close()
    
    data = []
    for idx, name_en in rows:
        item = {"id": idx, "name_en": name_en, "name_zh": CLASSES_ZH.get(idx)}
        data.append(item)
    
    with open(SEEDS_DIR / "classes_translations.json", 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    matched = sum(1 for d in data if d["name_zh"])
    print(f"[classes_translations] {matched}/{len(data)} matched")

def create_subclasses_seed():
    import sqlite3
    conn = sqlite3.connect(BASE_DIR / "data" / "generated" / "dnd5e.db")
    cursor = conn.cursor()
    cursor.execute("SELECT subclasses.id, subclasses.name_en, classes.name_en as class_name FROM subclasses JOIN classes ON subclasses.class_id = classes.id")
    rows = cursor.fetchall()
    conn.close()
    
    data = []
    for idx, name_en, class_name in rows:
        item = {"id": idx, "name_en": name_en, "name_zh": SUBCLASSES_ZH.get(idx), "class_name": class_name}
        data.append(item)
    
    with open(SEEDS_DIR / "subclasses_translations.json", 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    matched = sum(1 for d in data if d["name_zh"])
    print(f"[subclasses_translations] {matched}/{len(data)} matched")

def update_missing_spells():
    update_seed_file("spells_translations.json", MISSING_SPELLS_ZH, "id", "name_zh")

def create_equipment_seed():
    """从装备HTML提取中文名"""
    equip_dir = RAW_DIR / "装备"
    if not equip_dir.exists():
        print("[equipment] 装备 directory not found")
        return False
    
    import sqlite3
    conn = sqlite3.connect(BASE_DIR / "data" / "generated" / "dnd5e.db")
    cursor = conn.cursor()
    cursor.execute("SELECT id, name_en FROM equipment")
    db_items = cursor.fetchall()
    conn.close()
    
    db_map = {name_en.lower(): (idx, name_en) for idx, name_en in db_items}
    
    # 从武器/护甲/装备HTML提取中文名
    html_files = sorted(equip_dir.glob("*.html"))
    chm_equip = {}
    
    for hf in html_files:
        content = hf.read_text(encoding='utf-8')
        # 提取h3/h4标题中的中英文配对
        patterns = [
            r'<H3>(.*?)</H3>',
            r'<h4[^>]*>(.*?)</h4>',
        ]
        
    if not chm_equip:
        return False
    
    return True

def main():
    print("=== Updating Translation Seeds ===")
    
    # Classes
    create_classes_seed()
    
    # Subclasses
    create_subclasses_seed()
    
    # Missing spells
    update_missing_spells()
    
    print("\n=== Done ===")
    print("Run 'python apply_translations.py' to apply to database.")

if __name__ == "__main__":
    main()
