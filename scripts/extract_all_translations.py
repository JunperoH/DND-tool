#!/usr/bin/env python3
"""
extract_all_translations.py
批量提取职业特性、装备、背景、专长的中文翻译
"""

import json
import re
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"
SEEDS_DIR = BASE_DIR / "data" / "seeds"
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5e.db"

def name_to_index(name):
    return re.sub(r"[^\w\s-]", "", name).strip().lower().replace(" ", "-")

def get_db():
    return sqlite3.connect(DB_PATH)

# ============================================================
# 1. class_features：从职业HTML提取中英特性名
# ============================================================
def extract_class_features():
    """从每个职业HTML中提取特性名"""
    class_dir = RAW_DIR / "职业"
    feature_map = {}  # English -> Chinese
    
    for html_file in sorted(class_dir.glob("*.html")):
        content = html_file.read_text(encoding='utf-8')
        
        # 匹配模式：<b><span...><font face="黑体">中文</font></span></b>
        #   后面跟着 <b><span...COLOR: rgb(128,0,0)...>English</span></b>
        # 用两个正则分别提取中英文，然后配对
        
        # 提取所有中文名：<font face="黑体">中文</font> 在 h3 上下文中
        zh_names = []
        en_names = []
        
        # 中文：<b><span...><font face="黑体">中文</font></span></b>
        for m in re.finditer(r'<b><span[^>]*><font\s+face="黑体">([\u4e00-\u9fa5]{2,20})</font></span></b>', content):
            zh_names.append(m.group(1))
        
        # 英文：<b><span[^>]*COLOR: rgb(128,0,0)[^>]*>English</span></b>
        for m in re.finditer(r'<b><span[^>]*COLOR:\s*rgb\(128,\s*0,\s*0\)[^>]*>([A-Z][a-zA-Z\s/]+)</span></b>', content):
            en_names.append(m.group(1).strip())
        
        # 配对中英文
        # 通常中英文交替出现，但有些条目可能只有英文
        min_len = min(len(zh_names), len(en_names))
        for i in range(min_len):
            zh = zh_names[i]
            en = en_names[i]
            if en not in feature_map:
                feature_map[en] = zh
    
    return feature_map

def create_class_features_seed(feature_map):
    """从数据库读取class_features，匹配中文名"""
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id, name_en FROM class_features")
    rows = c.fetchall()
    conn.close()
    
    data = []
    matched = 0
    for idx, name_en in rows:
        zh = feature_map.get(name_en)
        data.append({"id": idx, "name_en": name_en, "name_zh": zh})
        if zh:
            matched += 1
    
    out_path = SEEDS_DIR / "class_features_translations.json"
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"[class_features] {matched}/{len(data)} matched -> {out_path}")
    return matched, len(data)

# ============================================================
# 2. equipment：从装备HTML提取中文名
# ============================================================
def extract_equipment():
    """从装备HTML提取中英文装备名"""
    equip_dir = RAW_DIR / "装备"
    # 从数据库获取所有英文装备名
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id, name_en FROM equipment")
    db_items = {row[1]: row[0] for row in c.fetchall()}
    conn.close()
    
    # 尝试从多个HTML文件中提取中文名
    equip_names = {}  # English -> Chinese
    
    # 策略1：从表格中提取
    for html_file in sorted(equip_dir.glob("*.html")):
        content = html_file.read_text(encoding='utf-8')
        
        # 策略A：找<b><span>中文+英文</span></b>模式
        # 中文装备名通常出现在表格或标题中
        # 找 >中文< 后跟 >English< 的模式
        
        # 尝试匹配：<b><span...>中文</span></b>后面跟<b><span...>English</span></b>
        zh_en_pairs = []
        
        # 先找中文名（在特定格式中）
        for m in re.finditer(r'<font[^>]*face="黑体"[^>]*>([\u4e00-\u9fa5]{2,20})</font>', content):
            zh = m.group(1).strip()
            # 附近找英文
            pos = m.end()
            nearby = content[pos:pos+500]
            en_m = re.search(r'>([A-Z][a-zA-Z\s,/]+)<', nearby)
            if en_m:
                en = en_m.group(1).strip()
                if en not in ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] and len(en) > 2:
                    zh_en_pairs.append((en, zh))
        
        for en, zh in zh_en_pairs:
            if en not in equip_names:
                equip_names[en] = zh
    
    # 策略2：根据已知的装备名做直接映射
    KNOWN_EQUIP_ZH = {
        "Club": "短棒",
        "Dagger": "匕首",
        "Greatclub": "巨棒",
        "Handaxe": "手斧",
        "Javelin": "标枪",
        "Light Hammer": "轻锤",
        "Mace": "硬头锤",
        "Quarterstaff": "长棍",
        "Sickle": "镰刀",
        "Spear": "矛",
        "Crossbow, Light": "轻弩",
        "Dart": "飞镖",
        "Shortbow": "短弓",
        "Sling": "投石索",
        "Battleaxe": "战斧",
        "Flail": "链枷",
        "Glaive": "巨镰",
        "Greataxe": "巨斧",
        "Greatsword": "巨剑",
        "Halberd": "长戟",
        "Lance": "骑枪",
        "Longsword": "长剑",
        "Maul": "巨锤",
        "Morningstar": "流星锤",
        "Pike": "长枪",
        "Rapier": "细剑",
        "Scimitar": "弯刀",
        "Shortsword": "短剑",
        "Trident": "三叉戟",
        "War Pick": "战镐",
        "Warhammer": "战锤",
        "Whip": "长鞭",
        "Blowgun": "吹箭",
        "Crossbow, Hand": "手弩",
        "Crossbow, Heavy": "重弩",
        "Longbow": "长弓",
        "Net": "捕网",
        "Padded Armor": "棉甲",
        "Leather Armor": "皮甲",
        "Studded Leather Armor": "镶嵌皮甲",
        "Hide Armor": "生皮甲",
        "Chain Shirt": "链甲衫",
        "Scale Mail": "鳞甲",
        "Breastplate": "胸甲",
        "Half Plate Armor": "半身板甲",
        "Ring Mail": "环甲",
        "Chain Mail": "锁子甲",
        "Splint Armor": "板条甲",
        "Plate Armor": "全身板甲",
        "Shield": "盾牌",
    }
    for en, zh in KNOWN_EQUIP_ZH.items():
        if en not in equip_names:
            equip_names[en] = zh
    
    return equip_names

def create_equipment_seed(equip_names):
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id, name_en FROM equipment")
    rows = c.fetchall()
    conn.close()
    
    data = []
    matched = 0
    for idx, name_en in rows:
        zh = equip_names.get(name_en)
        data.append({"id": idx, "name_en": name_en, "name_zh": zh})
        if zh:
            matched += 1
    
    out_path = SEEDS_DIR / "equipment_translations.json"
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"[equipment] {matched}/{len(data)} matched -> {out_path}")
    return matched, len(data)

# ============================================================
# 3. backgrounds & feats（少量，直接硬编码）
# ============================================================
def create_backgrounds_seed():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id, name_en FROM backgrounds")
    rows = c.fetchall()
    conn.close()
    
    mapping = {"acolyte": "侍僧"}
    data = []
    for idx, name_en in rows:
        data.append({"id": idx, "name_en": name_en, "name_zh": mapping.get(idx)})
    
    out_path = SEEDS_DIR / "backgrounds_translations.json"
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    matched = sum(1 for d in data if d["name_zh"])
    print(f"[backgrounds] {matched}/{len(data)} matched -> {out_path}")

def create_feats_seed():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id, name_en FROM feats")
    rows = c.fetchall()
    conn.close()
    
    mapping = {"grappler": "摔跤手"}
    data = []
    for idx, name_en in rows:
        data.append({"id": idx, "name_en": name_en, "name_zh": mapping.get(idx)})
    
    out_path = SEEDS_DIR / "feats_translations.json"
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    matched = sum(1 for d in data if d["name_zh"])
    print(f"[feats] {matched}/{len(data)} matched -> {out_path}")

# ============================================================
# Main
# ============================================================
def main():
    print("=== Extracting All Remaining Translations ===\n")
    
    # 1. Class features
    print("[1/4] class_features...")
    feature_map = extract_class_features()
    cf_matched, cf_total = create_class_features_seed(feature_map)
    
    # 2. Equipment
    print("\n[2/4] equipment...")
    equip_names = extract_equipment()
    eq_matched, eq_total = create_equipment_seed(equip_names)
    
    # 3. Backgrounds
    print("\n[3/4] backgrounds...")
    create_backgrounds_seed()
    
    # 4. Feats
    print("\n[4/4] feats...")
    create_feats_seed()
    
    print(f"\n=== Summary ===")
    print(f"class_features: {cf_matched}/{cf_total} (auto)")
    print(f"equipment: {eq_matched}/{eq_total} (auto)")
    print()
    print("Run 'python apply_translations.py' to apply to database.")

if __name__ == "__main__":
    main()
