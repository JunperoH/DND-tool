#!/usr/bin/env python3
"""
extract_translations.py
从中文PHB HTML中自动提取翻译，匹配到数据库条目
生成 data/seeds/ 下的JSON种子文件，供人工校对/补充
"""

import json
import re
import sqlite3
from pathlib import Path
from html.parser import HTMLParser

BASE_DIR = Path(__file__).parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"
SEEDS_DIR = BASE_DIR / "data" / "seeds"
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5e.db"

SEEDS_DIR.mkdir(exist_ok=True)

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def name_to_index(name):
    """将英文名称转为index_key格式"""
    return re.sub(r'[^\w\s-]', '', name).strip().lower().replace(' ', '-')

# ============================================================
# 1. 基础定义表（硬编码映射）
# ============================================================

BASIC_TRANSLATIONS = {
    "ability_scores": {
        "str": {"name_zh": "力量", "description_zh": "力量量化了你的肌肉和身体强壮程度。"},
        "dex": {"name_zh": "敏捷", "description_zh": "敏捷量化了手眼协调性、灵活度、反射以及平衡性。"},
        "con": {"name_zh": "体质", "description_zh": "体质代表你的健康和耐力。"},
        "int": {"name_zh": "智力", "description_zh": "智力决定了你学习和推理的能力。"},
        "wis": {"name_zh": "感知", "description_zh": "感知代表你能否注意到周围环境的变化，以及你的直觉和洞察力。"},
        "cha": {"name_zh": "魅力", "description_zh": "魅力决定了你的个性魄力、说服力和领导力。"},
    },
    "skills": {
        "acrobatics": "杂技",
        "animal-handling": "驯兽",
        "arcana": "奥秘",
        "athletics": "运动",
        "deception": "欺瞒",
        "history": "历史",
        "insight": "洞悉",
        "intimidation": "威吓",
        "investigation": "调查",
        "medicine": "医药",
        "nature": "自然",
        "perception": "察觉",
        "performance": "表演",
        "persuasion": "说服",
        "religion": "宗教",
        "sleight-of-hand": "巧手",
        "stealth": "隐匿",
        "survival": "求生",
    },
    "damage_types": {
        "acid": "强酸",
        "bludgeoning": "钝击",
        "cold": "冷冻",
        "fire": "火焰",
        "force": "力场",
        "lightning": "闪电",
        "necrotic": "暗蚀",
        "piercing": "穿刺",
        "poison": "毒素",
        "psychic": "心灵",
        "radiant": "光耀",
        "slashing": "挥砍",
        "thunder": "雷鸣",
    },
    "magic_schools": {
        "abjuration": "防护",
        "conjuration": "咒法",
        "divination": "预言",
        "enchantment": "惑控",
        "evocation": "塑能",
        "illusion": "幻术",
        "necromancy": "死灵",
        "transmutation": "变化",
    },
    "weapon_properties": {
        "ammunition": "弹药",
        "finesse": "灵巧",
        "heavy": "重型",
        "light": "轻型",
        "loading": "装填",
        "range": "射程",
        "reach": "触及",
        "special": "特殊",
        "thrown": "投掷",
        "two-handed": "双手",
        "versatile": "多用",
    },
    "conditions": {
        "blinded": "目盲",
        "charmed": "魅惑",
        "deafened": "耳聋",
        "frightened": "恐慌",
        "grappled": "擒抱",
        "incapacitated": "失能",
        "invisible": "隐形",
        "paralyzed": "麻痹",
        "petrified": "石化",
        "poisoned": "中毒",
        "prone": "倒地",
        "restrained": "束缚",
        "stunned": "震慑",
        "unconscious": "昏迷",
    }
}

def export_basic_translations():
    """导出基础定义表翻译种子"""
    seeds = {}
    for table, mapping in BASIC_TRANSLATIONS.items():
        seeds[table] = []
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(f'SELECT * FROM "{table}"')
        for row in cursor.fetchall():
            item = dict(row)
            idx = item["id"]
            if idx in mapping:
                if isinstance(mapping[idx], dict):
                    item.update(mapping[idx])
                else:
                    item["name_zh"] = mapping[idx]
            seeds[table].append(item)
        conn.close()
    
    out_path = SEEDS_DIR / "basic_translations.json"
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(seeds, f, ensure_ascii=False, indent=2)
    print(f"[basic_translations] exported {len(seeds)} tables to {out_path}")
    return seeds

# ============================================================
# 2. 从HTML提取conditions（含描述）
# ============================================================

class ConditionExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.conditions = []
        self.current_name_zh = None
        self.current_name_en = None
        self.in_desc = False
        self.desc_parts = []
        self.current_tag = None
        
    def handle_starttag(self, tag, attrs):
        self.current_tag = tag
        if tag in ('h3', 'p') and any(a[0] == 'strong' or (a[0]=='color' and a[1]=='#800000') for a in attrs):
            pass
        
    def handle_endtag(self, tag):
        if tag in ('ul',) and self.current_name_en:
            # 收集完一个condition的描述
            desc = ' '.join(self.desc_parts).strip()
            if desc:
                self.conditions.append({
                    "index": name_to_index(self.current_name_en),
                    "name_en": self.current_name_en,
                    "name_zh": self.current_name_zh,
                    "description_zh": desc
                })
            self.current_name_en = None
            self.current_name_zh = None
            self.desc_parts = []
        self.current_tag = None
        
    def handle_data(self, data):
        data = data.strip()
        if not data:
            return
        if self.current_tag == 'h3' or (self.current_tag in ('strong','font','p') and 'size=4' in str(self.get_starttag_text())):
            # 尝试提取中英文混合的标题
            # 模式：中文English（首字母大写）
            match = re.match(r'^([\u4e00-\u9fa5]+)([A-Z][a-zA-Z\s]+)$', data)
            if match:
                self.current_name_zh = match.group(1)
                self.current_name_en = match.group(2).strip()
        elif self.current_tag in ('div', 'li') and self.current_name_en:
            self.desc_parts.append(data)

def strip_tags(text):
    """简单去除HTML标签"""
    return re.sub(r'<[^>]+>', '', text).strip()

def extract_conditions_from_html():
    html_path = RAW_DIR / "状态.html"
    if not html_path.exists():
        print("[conditions] 状态.html not found")
        return []
    
    with open(html_path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    conditions = []
    # 正则提取：<H3>...中文English...</H3> 或 <STRONG><FONT color=#800000 ...>...中文English...</FONT></STRONG>
    # 使用 re.S 允许跨行，(.*?) 允许内部有标签如 <BR>
    h3_pattern = re.compile(r'<H3>(.*?)</H3>', re.IGNORECASE | re.DOTALL)
    strong_pattern = re.compile(r'<STRONG>\s*<FONT[^>]*color=#800000[^>]*>(.*?)</FONT>\s*</STRONG>', re.IGNORECASE | re.DOTALL)
    
    for pattern in [h3_pattern, strong_pattern]:
        for m in pattern.finditer(content):
            text = strip_tags(m.group(1)).strip()
            if not text:
                continue
            # 分离中英文：中文在前，英文在后（英文首字母大写）
            match = re.match(r'^([\u4e00-\u9fa5]+)([A-Z][a-zA-Z\s]+)$', text)
            if match:
                name_zh = match.group(1)
                name_en = match.group(2).strip()
                idx = name_to_index(name_en)
                conditions.append({"index": idx, "name_en": name_en, "name_zh": name_zh})
    
    print(f"[conditions] extracted {len(conditions)} from HTML")
    return conditions

# ============================================================
# 3. 从HTML提取spells
# ============================================================

def extract_spells_from_html():
    spell_dir = RAW_DIR / "魔法" / "法术详述"
    if not spell_dir.exists():
        print("[spells] 法术详述 directory not found")
        return []
    
    spells = []
    for html_file in sorted(spell_dir.glob("*.html")):
        with open(html_file, 'r', encoding='utf-8') as f:
            content = f.read()
        
        # 匹配 <H4 id="...">中文｜English Name</H4>
        pattern = re.compile(r'<H4[^>]*>([^<|｜]+)[|｜]([^<]+)</H4>', re.IGNORECASE)
        for m in pattern.finditer(content):
            name_zh = m.group(1).strip()
            name_en = m.group(2).strip()
            idx = name_to_index(name_en)
            spells.append({"index": idx, "name_en": name_en, "name_zh": name_zh})
    
    print(f"[spells] extracted {len(spells)} from HTML")
    return spells

# ============================================================
# 4. 从HTML提取races
# ============================================================

def extract_races_from_html():
    race_dir = RAW_DIR / "种族"
    if not race_dir.exists():
        print("[races] 种族 directory not found")
        return [], []
    
    races = []
    traits = []
    
    for html_file in race_dir.glob("*.html"):
        with open(html_file, 'r', encoding='utf-8') as f:
            content = f.read()
        
        # 从文件名获取中文名（如 矮人.html -> 矮人）
        file_name_zh = html_file.stem
        
        # 提取h2内的所有文本节点
        h2_match = re.search(r'<h2[^>]*>(.*?)</h2>', content, re.IGNORECASE | re.DOTALL)
        if not h2_match:
            continue
        h2_texts = [t.strip() for t in re.findall(r'>([^<]+)<', h2_match.group(1)) if t.strip()]
        
        # 找英文种族名（首字母大写的英文单词，允许连字符如Half-Elf）
        name_en = None
        for t in h2_texts:
            if re.match(r'^[A-Z][a-zA-Z\s-]+$', t):
                name_en = t.strip()
                break
        
        if not name_en or name_en in ('Choosing a Race',):
            continue
        
        # 如果文件名是中文，用文件名；否则从h2文本中找中文
        if re.match(r'^[\u4e00-\u9fa5]+$', file_name_zh):
            name_zh = file_name_zh
        else:
            name_zh = next((t for t in h2_texts if re.match(r'^[\u4e00-\u9fa5]+$', t)), None)
        
        if name_zh and name_en:
            idx = name_to_index(name_en)
            races.append({"index": idx, "name_en": name_en, "name_zh": name_zh})
            
            # 提取特性：<b><i><span>中文</span></i></b><b><i><span...>English</span></i></b>
            trait_pattern = re.compile(
                r'<b><i>\s*<span[^>]*>([\u4e00-\u9fa5]+)</span>\s*</i></b>\s*<b><i>\s*<span[^>]*>([A-Z][a-zA-Z\s]+)</span>\s*</i></b>',
                re.IGNORECASE
            )
            for tm in trait_pattern.finditer(content):
                t_zh = tm.group(1).strip()
                t_en = tm.group(2).strip()
                t_idx = name_to_index(t_en)
                traits.append({"index": t_idx, "name_en": t_en, "name_zh": t_zh, "race_index": idx})
    
    print(f"[races] extracted {len(races)} races, {len(traits)} traits from HTML")
    return races, traits

# ============================================================
# 5. 合并生成种子文件
# ============================================================

def generate_seeds():
    print("=== Extracting Translations from PHB HTML ===")
    
    # 基础表
    basic = export_basic_translations()
    
    # Conditions
    conds = extract_conditions_from_html()
    
    # Spells
    spells = extract_spells_from_html()
    
    # Races
    races, traits = extract_races_from_html()
    
    # 合并到数据库匹配
    conn = get_db()
    
    # conditions
    cond_map = {c["index"]: c for c in conds}
    cursor = conn.cursor()
    cursor.execute("SELECT id, name_en FROM conditions")
    conditions_seed = []
    for row in cursor.fetchall():
        idx, name_en = row
        item = {"id": idx, "name_en": name_en, "name_zh": None, "description_zh": None}
        if idx in cond_map:
            item["name_zh"] = cond_map[idx]["name_zh"]
        conditions_seed.append(item)
    
    # spells
    spell_map = {s["index"]: s for s in spells}
    cursor.execute("SELECT id, name_en FROM spells")
    spells_seed = []
    for row in cursor.fetchall():
        idx, name_en = row
        item = {"id": idx, "name_en": name_en, "name_zh": None, "desc_zh": None}
        if idx in spell_map:
            item["name_zh"] = spell_map[idx]["name_zh"]
        spells_seed.append(item)
    
    # races
    race_map = {r["index"]: r for r in races}
    cursor.execute("SELECT id, name_en FROM races")
    races_seed = []
    for row in cursor.fetchall():
        idx, name_en = row
        item = {"id": idx, "name_en": name_en, "name_zh": None}
        if idx in race_map:
            item["name_zh"] = race_map[idx]["name_zh"]
        races_seed.append(item)
    
    conn.close()
    
    # 保存种子文件
    all_seeds = {
        "conditions": conditions_seed,
        "spells": spells_seed,
        "races": races_seed,
    }
    
    for table, data in all_seeds.items():
        out_path = SEEDS_DIR / f"{table}_translations.json"
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        matched = sum(1 for d in data if d.get("name_zh"))
        print(f"  [{table}] {matched}/{len(data)} matched → {out_path}")
    
    print("\n=== Summary ===")
    print(f"Total tables exported: basic({len(basic)}) + conditions({len(conditions_seed)}) + spells({len(spells_seed)}) + races({len(races_seed)})")
    print("Please review and fill missing translations in data/seeds/")

if __name__ == "__main__":
    generate_seeds()
