#!/usr/bin/env python3
"""
apply_translations.py
将 data/seeds/ 中的翻译种子应用到 SQLite 数据库
支持增量更新（只更新 name_zh 不为空的条目）
"""

import json
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent
SEEDS_DIR = BASE_DIR / "data" / "seeds"
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5e.db"

EXPANSION_FIELDS = {
    "classes": ["name_zh", "description_zh"],
    "subclasses": ["name_zh", "description_zh"],
    "class_features": ["name_zh", "description_zh"],
    "races": ["name_zh", "description_zh"],
    "subraces": ["name_zh", "description_zh"],
    "race_traits": ["name_zh", "description_zh"],
    "backgrounds": ["name_zh", "description_zh", "feature_name_zh", "feature_desc_zh"],
    "feats": ["name_zh", "description_zh", "prerequisite_zh"],
    "spells": ["name_zh", "desc_zh", "higher_level_zh"],
}

def get_db():
    conn = sqlite3.connect(DB_PATH)
    return conn

def normalize_text_value(value):
    """Convert list-based translation paragraphs to SQLite TEXT."""
    if isinstance(value, list):
        return "\n\n".join(str(part) for part in value if part is not None)
    if isinstance(value, dict):
        return json.dumps(value, ensure_ascii=False)
    return value

def apply_seed(table, seed_file, fields):
    """
    table: 数据库表名
    seed_file: JSON文件路径
    fields: 要更新的字段列表，如 ['name_zh', 'description_zh']
    """
    path = SEEDS_DIR / seed_file
    if not path.exists():
        print(f"  [{table}] seed file not found: {path}")
        return 0
    
    with open(path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    conn = get_db()
    cursor = conn.cursor()
    
    updated = 0
    skipped = 0
    for item in data:
        row_id = item.get("id")
        if not row_id:
            continue
        
        # 只更新有翻译值的字段
        updates = {}
        for field in fields:
            val = normalize_text_value(item.get(field))
            if val is not None and str(val).strip() != "":
                updates[field] = val
        
        if not updates:
            skipped += 1
            continue
        
        set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
        sql = f'UPDATE "{table}" SET {set_clause} WHERE id = ?'
        cursor.execute(sql, (*updates.values(), row_id))
        updated += 1
    
    conn.commit()
    conn.close()
    print(f"  [{table}] updated {updated}, skipped {skipped} (from {path.name})")
    return updated

def apply_basic_translations():
    """应用基础定义表翻译"""
    path = SEEDS_DIR / "basic_translations.json"
    if not path.exists():
        print("[basic] seed file not found")
        return
    
    with open(path, 'r', encoding='utf-8') as f:
        seeds = json.load(f)
    
    conn = get_db()
    cursor = conn.cursor()
    total_updated = 0
    
    for table, data in seeds.items():
        updated = 0
        for item in data:
            row_id = item.get("id")
            updates = {}
            for field in ["name_zh", "description_zh"]:
                val = item.get(field)
                if val is not None and str(val).strip() != "":
                    updates[field] = val
            if updates:
                set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
                sql = f'UPDATE "{table}" SET {set_clause} WHERE id = ?'
                cursor.execute(sql, (*updates.values(), row_id))
                updated += 1
        total_updated += updated
        print(f"  [{table}] updated {updated}")
    
    conn.commit()
    conn.close()
    print(f"[basic] total updated {total_updated}")


def apply_expansion_translations():
    """Apply the pinned HJSmile/classpack expansion seed atomically."""
    path = SEEDS_DIR / "expansion_translations.json"
    if not path.exists():
        print(f"[expansions] seed file not found: {path}")
        return
    payload = json.loads(path.read_text(encoding="utf-8"))
    tables = payload.get("tables", {})
    conn = get_db()
    updated = 0
    try:
        conn.execute("BEGIN IMMEDIATE")
        for table, fields in EXPANSION_FIELDS.items():
            for item in tables.get(table, []):
                values = {
                    field: normalize_text_value(item.get(field))
                    for field in fields
                    if item.get(field) is not None and str(item.get(field)).strip()
                }
                assignments = ", ".join(f'"{field}"=?' for field in values)
                cursor = conn.execute(
                    f'UPDATE "{table}" SET {assignments} WHERE id=?',
                    (*values.values(), item["id"]),
                )
                if cursor.rowcount != 1:
                    raise RuntimeError(f"missing {table} row: {item['id']}")
                updated += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    print(f"[expansions] atomically updated {updated} rows from {path.name}")

def main():
    print("=== Applying Translations to Database ===")
    
    # 基础定义表
    apply_basic_translations()
    
    # 其他表
    apply_seed("conditions", "conditions_translations.json", ["name_zh", "description_zh"])
    apply_seed("races", "races_translations.json", ["name_zh"])
    apply_seed("subraces", "subraces_translations.json", ["name_zh"])
    apply_seed(
        "race_traits",
        "race_traits_translations.json",
        ["name_zh", "description_zh"],
    )
    apply_seed("spells", "spells_translations.json", ["name_zh", "desc_zh"])
    apply_seed("classes", "classes_translations.json", ["name_zh"])
    apply_seed("subclasses", "subclasses_translations.json", ["name_zh"])
    apply_seed(
        "class_features",
        "class_features_translations.json",
        ["name_zh", "description_zh"],
    )
    apply_seed("equipment", "equipment_translations.json", ["name_zh"])
    apply_seed("backgrounds", "backgrounds_translations.json", ["name_zh", "feature_name_zh", "feature_desc_zh", "tool_prof_desc_zh"])
    apply_seed("feats", "feats_translations.json", ["name_zh", "description_zh", "prerequisite_zh"])
    apply_expansion_translations()
    
    print("\n=== Done ===")
    print("Run 'python validate_data.py' to verify.")

if __name__ == "__main__":
    main()
