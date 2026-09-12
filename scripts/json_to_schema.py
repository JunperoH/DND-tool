#!/usr/bin/env python3
"""
json_to_schema.py
将 5e-database JSON 导入 SQLite Schema
不填中文翻译（name_zh 等留空），建立英文骨架数据库
"""

import json
import sqlite3
import os
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent
EXTERNAL_DIR = BASE_DIR / "data" / "external"
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5e.db"

def load_json(filename):
    with open(EXTERNAL_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)

def text_from_desc(value):
    """Normalize API description fields to plain text."""
    if isinstance(value, list):
        return "\n\n".join(str(part) for part in value if part is not None)
    if value is None:
        return ""
    return str(value)

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    # Create tables from schema if DB is empty
    schema_path = BASE_DIR / "schema" / "dnd5e_schema.sql"
    if schema_path.exists():
        conn.executescript(schema_path.read_text(encoding="utf-8"))
    extension_path = BASE_DIR / "schema" / "phb2014_extensions.sql"
    if extension_path.exists():
        conn.executescript(extension_path.read_text(encoding="utf-8"))
    return conn

# ============================================================
# 1. 基础定义表
# ============================================================

def import_ability_scores(conn):
    data = load_json("5e-SRD-Ability-Scores.json")
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["name"],
            None,  # name_zh
            "\n\n".join(item.get("desc", [])),
            None   # description_zh
        ))
    conn.executemany(
        "INSERT INTO ability_scores (id, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[ability_scores] imported {len(rows)} rows")

def import_skills(conn):
    data = load_json("5e-SRD-Skills.json")
    rows = []
    for item in data:
        ability = item["ability_score"]["index"]
        rows.append((
            item["index"].replace("skill-", "") if item["index"].startswith("skill-") else item["index"],
            item["index"],
            item["name"],
            None,  # name_zh
            ability,
            "\n\n".join(item.get("desc", [])),
            None   # description_zh
        ))
    conn.executemany(
        "INSERT INTO skills (id, index_key, name_en, name_zh, ability_id, description_en, description_zh) VALUES (?,?,?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[skills] imported {len(rows)} rows")

def import_languages(conn):
    data = load_json("5e-SRD-Languages.json")
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["index"],
            item["name"],
            None,
            item.get("type"),
            item.get("script"),
            "\n\n".join(item.get("desc", [])),
            None
        ))
    conn.executemany(
        "INSERT INTO languages (id, index_key, name_en, name_zh, type, script, description_en, description_zh) VALUES (?,?,?,?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[languages] imported {len(rows)} rows")

def import_conditions(conn):
    data = load_json("5e-SRD-Conditions.json")
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["index"],
            item["name"],
            None,
            json.dumps(item.get("desc", []), ensure_ascii=False),
            None,
            None
        ))
    conn.executemany(
        "INSERT INTO conditions (id, index_key, name_en, name_zh, description_en, description_zh, icon) VALUES (?,?,?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[conditions] imported {len(rows)} rows")

def import_damage_types(conn):
    data = load_json("5e-SRD-Damage-Types.json")
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["index"],
            item["name"],
            None,
            "\n\n".join(item.get("desc", [])),
            None
        ))
    conn.executemany(
        "INSERT INTO damage_types (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[damage_types] imported {len(rows)} rows")

def import_magic_schools(conn):
    data = load_json("5e-SRD-Magic-Schools.json")
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["index"],
            item["name"],
            None,
            "\n\n".join(item.get("desc", [])),
            None
        ))
    conn.executemany(
        "INSERT INTO magic_schools (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[magic_schools] imported {len(rows)} rows")

def import_weapon_properties(conn):
    data = load_json("5e-SRD-Weapon-Properties.json")
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["index"],
            item["name"],
            None,
            "\n\n".join(item.get("desc", [])),
            None
        ))
    conn.executemany(
        "INSERT INTO weapon_properties (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[weapon_properties] imported {len(rows)} rows")

# ============================================================
# 2. 种族体系
# ============================================================

def import_races(conn):
    data = load_json("5e-SRD-Races.json")
    rows = []
    for item in data:
        ability_bonuses = [
            {"ability": ab["ability_score"]["index"], "bonus": ab["bonus"]}
            for ab in item.get("ability_bonuses", [])
        ]
        rows.append((
            item["index"],
            item["index"],
            "phb2014",
            item["name"],
            None,  # name_zh
            item["speed"],
            item["size"],
            item.get("size_description", ""),
            None,
            item.get("age", ""),
            None,
            item.get("alignment", ""),
            None,
            item.get("language_desc", ""),
            None,
            None,  # description_en
            None,  # description_zh
            json.dumps(ability_bonuses, ensure_ascii=False),
            json.dumps([l["index"] for l in item.get("languages", [])], ensure_ascii=False),
            json.dumps([t["index"] for t in item.get("traits", [])], ensure_ascii=False),
            json.dumps([s["index"] for s in item.get("subraces", [])], ensure_ascii=False),
            0,  # is_customizable
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO races (
            id, index_key, source, name_en, name_zh, speed, size,
            size_desc_en, size_desc_zh, age_desc_en, age_desc_zh,
            alignment_desc_en, alignment_desc_zh, language_desc_en, language_desc_zh,
            description_en, description_zh,
            ability_bonuses_json, languages_json, traits_json, subraces_json,
            is_customizable, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[races] imported {len(rows)} rows")

def import_subraces(conn):
    data = load_json("5e-SRD-Subraces.json")
    rows = []
    for item in data:
        ability_bonuses = [
            {"ability": ab["ability_score"]["index"], "bonus": ab["bonus"]}
            for ab in item.get("ability_bonuses", [])
        ]
        race_idx = item["race"]["index"] if "race" in item else None
        rows.append((
            item["index"],
            item["index"],
            race_idx,
            "phb2014",
            item["name"],
            None,
            text_from_desc(item.get("desc")),
            None,
            json.dumps(ability_bonuses, ensure_ascii=False),
            json.dumps([
                t["index"]
                for t in item.get("racial_traits", item.get("traits", []))
            ], ensure_ascii=False),
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO subraces (
            id, index_key, race_id, source, name_en, name_zh,
            description_en, description_zh, ability_bonuses_json, traits_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[subraces] imported {len(rows)} rows")

def import_race_traits(conn):
    data = load_json("5e-SRD-Traits.json")
    rows = []
    for item in data:
        # 关联到第一个race（通常一个特性只属于一个race）
        race_id = item["races"][0]["index"] if item.get("races") else None
        subrace_id = item["subraces"][0]["index"] if item.get("subraces") else None
        # proficiencies 暂不解析
        rows.append((
            item["index"],
            item["index"],
            "phb2014",
            item["name"],
            None,
            text_from_desc(item.get("desc")),
            None,
            race_id,
            subrace_id,
            0,  # level_req
            0,  # is_optional
            None,  # choice_json
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO race_traits (
            id, index_key, source, name_en, name_zh, description_en, description_zh,
            race_id, subrace_id, level_req, is_optional, choice_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[race_traits] imported {len(rows)} rows")

# ============================================================
# 3. 职业体系
# ============================================================

def import_classes(conn):
    data = load_json("5e-SRD-Classes.json")
    rows = []
    for item in data:
        # spellcasting
        spellcasting = item.get("spellcasting", {})
        spellcasting_ability = spellcasting.get("spellcasting_ability", {}).get("index") if spellcasting else None
        # 5e-database JSON 没有 spellcasting.type，需根据职业推断
        SPELLCASTING_TYPE_MAP = {
            "bard": "full",
            "cleric": "full",
            "druid": "full",
            "sorcerer": "full",
            "wizard": "full",
            "paladin": "half",
            "ranger": "half",
            "fighter": "none",   # 奥术骑士是子职业施法
            "rogue": "none",     # 诡术师是子职业施法
            "warlock": "pact",
            "barbarian": "none",
            "monk": "none",
        }
        spellcasting_type = SPELLCASTING_TYPE_MAP.get(item["index"], "none") if spellcasting else "none"
        
        # saving throws
        saving_throws = [st["index"] for st in item.get("saving_throws", [])]
        
        # proficiencies (armor/weapons)
        armor_prof = []
        weapon_prof = []
        tool_prof_desc = ""
        for p in item.get("proficiencies", []):
            idx = p["index"]
            if idx.startswith("armor-"):
                armor_prof.append(idx.replace("armor-", ""))
            elif idx.startswith("weapon-"):
                weapon_prof.append(idx.replace("weapon-", ""))
            elif idx.startswith("tool-"):
                tool_prof_desc = p["name"]
            # Handle 5e-database standard index patterns
            elif idx in ("all-armor", "all-armor-light", "all-armor-medium", "all-armor-heavy"):
                armor_prof.append(idx)
            elif idx == "shields":
                armor_prof.append("shields")
            elif idx in ("simple-weapons", "martial-weapons"):
                weapon_prof.append(idx)
            elif idx == "light-armor":
                armor_prof.append("light")
            elif idx == "medium-armor":
                armor_prof.append("medium")
            elif idx == "heavy-armor":
                armor_prof.append("heavy")
        
        # proficiency choices (skills)
        skill_count = 0
        skill_options = []
        for pc in item.get("proficiency_choices", []):
            if pc.get("type") == "proficiencies":
                opts = []
                for opt in pc.get("from", {}).get("options", []):
                    if opt.get("option_type") == "reference":
                        item_idx = opt["item"]["index"]
                        if item_idx.startswith("skill-"):
                            opts.append(item_idx.replace("skill-", ""))
                if opts:
                    skill_count = pc.get("choose", 0)
                    skill_options = opts
        
        # multiclass prerequisites
        mc = item.get("multi_classing", {})
        prereq = {}
        for p in mc.get("prerequisites", []):
            prereq[p["ability_score"]["index"]] = p["minimum_score"]
        
        # starting equipment
        fixed_equip = []
        for e in item.get("starting_equipment", []):
            fixed_equip.append({
                "equipment": e["equipment"]["index"],
                "quantity": e.get("quantity", 1)
            })
        
        def parse_equipment_option(option):
            """Preserve fixed, grouped, and category-based equipment choices."""
            option_type = option.get("option_type", "")
            if option_type == "counted_reference":
                return {
                    "equipment": option["of"]["index"],
                    "quantity": option.get("count", 1),
                }
            if option_type == "multiple":
                group = []
                for nested in option.get("items", []):
                    parsed = parse_equipment_option(nested)
                    if parsed:
                        group.append(parsed)
                return {"group": group} if group else None
            if option_type == "choice":
                nested_choice = option.get("choice", {})
                from_choice = nested_choice.get("from", {})
                if from_choice.get("option_set_type") == "equipment_category":
                    category = from_choice.get("equipment_category", {}).get("index")
                    if category:
                        return {
                            "category": category,
                            "quantity": nested_choice.get("choose", 1),
                        }
                if from_choice.get("option_set_type") == "options_array":
                    alternatives = []
                    for nested in from_choice.get("options", []):
                        parsed = parse_equipment_option(nested)
                        if parsed:
                            alternatives.append(parsed)
                    return {"alternatives": alternatives} if alternatives else None
            return None

        equip_options = []
        for opt in item.get("starting_equipment_options", []):
            choice = {
                "desc": opt.get("desc", ""),
                "choose": opt.get("choose", 1),
                "items": []
            }
            from_data = opt.get("from", {})
            opt_type = from_data.get("option_set_type", "")
            
            if opt_type == "options_array":
                for sub_opt in from_data.get("options", []):
                    parsed = parse_equipment_option(sub_opt)
                    if parsed:
                        choice["items"].append(parsed)
            elif opt_type == "equipment_category":
                choice["category"] = from_data.get("equipment_category", {}).get("index", "")
            
            equip_options.append(choice)
        
        starting_equip = {
            "fixed": fixed_equip,
            "options": equip_options
        } if (fixed_equip or equip_options) else None
        
        rows.append((
            item["index"],
            item["index"],
            "phb2014",
            item["name"],
            None,
            item["hit_die"],
            spellcasting_ability,
            spellcasting_type,
            None,  # description_en
            None,  # description_zh
            json.dumps(saving_throws, ensure_ascii=False),
            json.dumps(armor_prof, ensure_ascii=False),
            json.dumps(weapon_prof, ensure_ascii=False),
            tool_prof_desc,
            None,  # tool_prof_desc_zh
            skill_count,
            json.dumps(skill_options, ensure_ascii=False),
            json.dumps(prereq, ensure_ascii=False) if prereq else None,
            json.dumps(starting_equip, ensure_ascii=False) if starting_equip else None,
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO classes (
            id, index_key, source, name_en, name_zh, hit_die,
            spellcasting_ability_id, spellcasting_type,
            description_en, description_zh,
            saving_throws_json, armor_prof_json, weapon_prof_json,
            tool_prof_desc_en, tool_prof_desc_zh,
            skill_count, skill_options_json, multiclass_prereq_json,
            starting_equipment_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[classes] imported {len(rows)} rows")

def import_subclasses(conn):
    data = load_json("5e-SRD-Subclasses.json")
    feature_data = load_json("5e-SRD-Features.json")
    unlock_levels = {}
    for feature in feature_data:
        subclass_id = feature.get("subclass", {}).get("index")
        level = feature.get("level")
        if subclass_id and isinstance(level, int) and level > 0:
            unlock_levels[subclass_id] = min(
                unlock_levels.get(subclass_id, level),
                level,
            )
    rows = []
    for item in data:
        rows.append((
            item["index"],
            item["index"],
            item["class"]["index"],
            "phb2014",
            item["name"],
            None,
            text_from_desc(item.get("desc")),
            None,
            unlock_levels.get(item["index"], 3),
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO subclasses (
            id, index_key, class_id, source, name_en, name_zh,
            description_en, description_zh, unlock_level, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[subclasses] imported {len(rows)} rows")

def import_class_features(conn):
    data = load_json("5e-SRD-Features.json")
    rows = []
    for item in data:
        class_id = item["class"]["index"] if "class" in item else None
        subclass_id = item["subclass"]["index"] if "subclass" in item else None
        level = item.get("level", 0)
        # 尝试从prerequisites提取level
        if level == 0 and "prerequisites" in item:
            for prereq in item["prerequisites"]:
                if prereq.get("type") == "level" and "level" in prereq:
                    level = prereq["level"]
        
        # SRD ancestry rows are alternatives, never ten simultaneous passives.
        ancestry_option = subclass_id == "draconic" and item["index"].startswith("dragon-ancestor-")
        rows.append((
            item["index"],
            item["index"],
            class_id,
            subclass_id,
            "phb2014",
            item["name"],
            None,
            level,
            text_from_desc(item.get("desc")),
            None,
            None,  # choices_json
            int(ancestry_option),  # is_optional
            "subclass_option" if ancestry_option else "class" if subclass_id is None else "subclass",
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO class_features (
            id, index_key, class_id, subclass_id, source, name_en, name_zh,
            level, description_en, description_zh, choices_json, is_optional,
            feature_type, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[class_features] imported {len(rows)} rows")

# ============================================================
# 4. 法术
# ============================================================

def import_spells(conn):
    data = load_json("5e-SRD-Spells.json")
    spell_class_rows = []
    spell_subclass_rows = []
    rows = []
    for item in data:
        # damage
        damage = item.get("damage")
        damage_json = json.dumps(damage, ensure_ascii=False) if damage else None
        
        # heal
        heal = item.get("heal_at_slot_level")
        heal_json = json.dumps(heal, ensure_ascii=False) if heal else None
        
        # area_of_effect
        aoe = item.get("area_of_effect")
        aoe_json = json.dumps(aoe, ensure_ascii=False) if aoe else None
        
        # dc
        dc = item.get("dc")
        dc_json = json.dumps(dc, ensure_ascii=False) if dc else None
        
        rows.append((
            item["index"],
            item["index"],
            "phb2014",
            item["name"],
            None,
            item["level"],
            item.get("school", {}).get("index"),
            item["casting_time"],
            item["range"],
            json.dumps(item.get("components", []), ensure_ascii=False),
            item.get("material", ""),
            item["duration"],
            1 if item.get("concentration") else 0,
            1 if item.get("ritual") else 0,
            item.get("attack_type", ""),
            damage_json,
            heal_json,
            "\n\n".join(item.get("desc", [])),
            None,
            "\n\n".join(item.get("higher_level", [])),
            None,
            aoe_json,
            dc_json,
            item.get("url", "")
        ))
        
        for cls in item.get("classes", []):
            spell_class_rows.append((item["index"], cls["index"]))
        for sc in item.get("subclasses", []):
            spell_subclass_rows.append((item["index"], sc["index"]))
    
    conn.executemany(
        """INSERT INTO spells (
            id, index_key, source, name_en, name_zh, level, school_id,
            casting_time, range, components, material, duration,
            concentration, ritual, attack_type, damage_json, heal_at_slot_level_json,
            desc_en, desc_zh, higher_level_en, higher_level_zh,
            area_of_effect_json, dc_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.executemany(
        "INSERT OR IGNORE INTO spell_classes (spell_id, class_id) VALUES (?,?)",
        spell_class_rows
    )
    conn.executemany(
        "INSERT OR IGNORE INTO spell_subclasses (spell_id, subclass_id) VALUES (?,?)",
        spell_subclass_rows
    )
    conn.commit()
    print(f"[spells] imported {len(rows)} rows, {len(spell_class_rows)} class links, {len(spell_subclass_rows)} subclass links")

# ============================================================
# 5. 装备
# ============================================================

def cost_to_cp(quantity, unit):
    """将所有货币转为铜币 (cp)"""
    rates = {"cp": 1, "sp": 10, "ep": 50, "gp": 100, "pp": 1000}
    return int(quantity * rates.get(unit, 1))

def import_equipment(conn):
    data = load_json("5e-SRD-Equipment.json")
    rows = []
    for item in data:
        cat = item.get("equipment_category", {}).get("index", "")
        subcat = item.get("category_range", "") or item.get("armor_category", "") or item.get("tool_category", "")
        
        cost = item.get("cost", {})
        cost_cp = cost_to_cp(cost.get("quantity", 0), cost.get("unit", "cp"))
        
        # weapon
        damage_dice = None
        damage_type_id = None
        properties_json = None
        weapon_range_json = None
        if "damage" in item:
            damage_dice = item["damage"].get("damage_dice", "")
            damage_type_id = item["damage"].get("damage_type", {}).get("index")
        if "properties" in item:
            properties_json = json.dumps([p["index"] for p in item["properties"]], ensure_ascii=False)
        if "range" in item:
            weapon_range_json = json.dumps(item["range"], ensure_ascii=False)
        
        # armor
        armor_class = None
        dex_bonus_max = None
        stealth_dis = 0
        str_min = 0
        if "armor_class" in item:
            ac = item["armor_class"]
            armor_class = ac.get("base")
            dex_bonus = ac.get("dex_bonus")
            if dex_bonus is True:
                # Medium armor supplies max_bonus=2; light armor has no cap.
                dex_bonus_max = ac.get("max_bonus")
            elif dex_bonus is False:
                dex_bonus_max = 0
            stealth_dis = 1 if item.get("stealth_disadvantage") else 0
        str_min = item.get("str_minimum", 0)
        
        rows.append((
            item["index"],
            item["index"],
            "phb2014",
            item["name"],
            None,
            cat,
            subcat,
            cost_cp if cost_cp > 0 else None,
            item.get("weight"),
            "\n\n".join(item.get("desc", [])),
            None,
            damage_dice,
            damage_type_id,
            properties_json,
            weapon_range_json,
            armor_class,
            dex_bonus_max,
            stealth_dis,
            str_min,
            None,  # capacity_json
            item.get("tool_category", ""),
            None,  # speed_json
            item.get("vehicle_category", ""),
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO equipment (
            id, index_key, source, name_en, name_zh, category, subcategory,
            cost_cp, weight, description_en, description_zh,
            damage_dice, damage_type_id, properties_json, weapon_range_json,
            armor_class, dex_bonus_max, stealth_disadvantage, str_minimum,
            capacity_json, tool_category, speed_json, vehicle_category, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[equipment] imported {len(rows)} rows")

# ============================================================
# 6. 装备分类
# ============================================================

def import_equipment_categories(conn):
    data = load_json("5e-SRD-Equipment-Categories.json")
    rows = []
    for item in data:
        equip_list = [e["index"] for e in item.get("equipment", [])]
        rows.append((
            item["index"],
            item["index"],
            item["name"],
            None,  # name_zh
            json.dumps(equip_list, ensure_ascii=False)
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO equipment_categories (id, index_key, name_en, name_zh, equipment_json) VALUES (?,?,?,?,?)",
        rows
    )
    conn.commit()
    print(f"[equipment_categories] imported {len(rows)} rows")

# ============================================================
# 7. 背景与专长
# ============================================================

def import_backgrounds(conn):
    # Load original SRD backgrounds + Extended backgrounds (with Chinese translations)
    srd_data = load_json("5e-SRD-Backgrounds.json")
    ext_path = BASE_DIR / "data" / "external" / "5e-SRD-Backgrounds-Extended.json"
    ext_data = []
    if ext_path.exists():
        with open(ext_path, "r", encoding="utf-8") as f:
            ext_data = json.load(f)

    # Merge: Extended takes priority for duplicate indices
    merged = {}
    for item in srd_data:
        merged[item["index"]] = item
    for item in ext_data:
        merged[item["index"]] = item

    rows = []
    for item in merged.values():
        # starting proficiencies: separate skills and tools
        skill_prof = []
        tool_prof_ids = []
        for p in item.get("starting_proficiencies", []):
            idx = p["index"]
            if idx.startswith("skill-"):
                skill_prof.append(idx.replace("skill-", ""))
            elif idx.startswith("tool-"):
                tool_prof_ids.append(idx.replace("tool-", ""))

        # tool proficiencies description
        tool_prof_desc_en = ", ".join(tool_prof_ids) if tool_prof_ids else None
        tool_prof_desc_zh = item.get("tool_prof_extra_zh")

        # starting equipment
        equip = []
        for e in item.get("starting_equipment", []):
            equip.append({"equipment": e["equipment"]["index"], "quantity": e.get("quantity", 1)})
        for opts in item.get("starting_equipment_options", []):
            # 简化处理，只记录选项描述
            pass

        # feature (with Chinese translations)
        feature = item.get("feature", {})
        feature_name_en = feature.get("name", "")
        feature_name_zh = feature.get("name_zh")
        feature_desc_en = "\n\n".join(feature.get("desc", []))
        feature_desc_zh = feature.get("desc_zh")

        rows.append((
            item["index"],
            item["index"],
            "phb2014",
            item["name"],
            item.get("name_zh"),
            None,   # description_en
            None,   # description_zh
            json.dumps(skill_prof, ensure_ascii=False),
            tool_prof_desc_en,
            tool_prof_desc_zh,
            item.get("language_options", {}).get("choose", 0),
            json.dumps(equip, ensure_ascii=False),
            feature_name_en,
            feature_name_zh,
            feature_desc_en,
            feature_desc_zh,
            None, None, None, None,  # personality, ideals, bonds, flaws
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO backgrounds (
            id, index_key, source, name_en, name_zh, description_en, description_zh,
            skill_prof_json, tool_prof_desc_en, tool_prof_desc_zh, language_count,
            equipment_json, feature_name_en, feature_name_zh, feature_desc_en, feature_desc_zh,
            personality_traits_json, ideals_json, bonds_json, flaws_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[backgrounds] imported {len(rows)} rows")

def import_feats(conn):
    # Load original SRD feats + Extended feats (with Chinese translations)
    srd_data = load_json("5e-SRD-Feats.json")
    ext_path = BASE_DIR / "data" / "external" / "5e-SRD-Feats-Extended.json"
    ext_data = []
    if ext_path.exists():
        with open(ext_path, "r", encoding="utf-8") as f:
            ext_data = json.load(f)

    # Merge: Extended takes priority for duplicate indices
    merged = {}
    for item in srd_data:
        merged[item["index"]] = item
    for item in ext_data:
        merged[item["index"]] = item

    rows = []
    for item in merged.values():
        # Handle both SRD format (with prerequisites list) and Extended format (with prerequisite_en/zh strings)
        if isinstance(item.get("prerequisites"), list):
            prereq_parts = []
            for p in item.get("prerequisites", []):
                if isinstance(p, dict) and "ability_score" in p:
                    ab = p["ability_score"]["name"]
                    min_score = p.get("minimum_score", 0)
                    prereq_parts.append(f"{ab} {min_score}+")
                elif isinstance(p, str):
                    prereq_parts.append(p)
            prereq_en = "; ".join(prereq_parts) if prereq_parts else ""
        else:
            prereq_en = item.get("prerequisite_en", "")

        prereq_zh = item.get("prerequisite_zh", "")
        name_zh = item.get("name_zh")
        desc_zh = item.get("description_zh")

        # English description
        if isinstance(item.get("desc"), list):
            desc_en = "\n\n".join(item["desc"])
        else:
            desc_en = item.get("description_en", "")

        rows.append((
            item.get("index", item.get("id", "")),
            item.get("index", item.get("id", "")),
            "phb2014",
            item.get("name", item.get("name_en", "")),
            name_zh,
            prereq_en,
            prereq_zh,
            desc_en,
            desc_zh,
            None,  # ability_increase_json
            item.get("url", "")
        ))
    conn.executemany(
        """INSERT INTO feats (
            id, index_key, source, name_en, name_zh, prerequisite_en, prerequisite_zh,
            description_en, description_zh, ability_increase_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        rows
    )
    conn.commit()
    print(f"[feats] imported {len(rows)} rows")

# ============================================================
# 8. 法术位表（手动填充标准5e表）
# ============================================================

def import_spell_slots(conn):
    # 标准5e法术位表 (full, half, tertiary)
    full = [
        [2,0,0,0,0,0,0,0,0],      # Lv1
        [3,0,0,0,0,0,0,0,0],      # Lv2
        [4,2,0,0,0,0,0,0,0],      # Lv3
        [4,3,0,0,0,0,0,0,0],      # Lv4
        [4,3,2,0,0,0,0,0,0],      # Lv5
        [4,3,3,0,0,0,0,0,0],      # Lv6
        [4,3,3,1,0,0,0,0,0],      # Lv7
        [4,3,3,2,0,0,0,0,0],      # Lv8
        [4,3,3,3,1,0,0,0,0],      # Lv9
        [4,3,3,3,2,0,0,0,0],      # Lv10
        [4,3,3,3,2,1,0,0,0],      # Lv11
        [4,3,3,3,2,1,0,0,0],      # Lv12
        [4,3,3,3,2,1,1,0,0],      # Lv13
        [4,3,3,3,2,1,1,0,0],      # Lv14
        [4,3,3,3,2,1,1,1,0],      # Lv15
        [4,3,3,3,2,1,1,1,0],      # Lv16
        [4,3,3,3,2,1,1,1,1],      # Lv17
        [4,3,3,3,3,1,1,1,1],      # Lv18
        [4,3,3,3,3,2,1,1,1],      # Lv19
        [4,3,3,3,3,2,2,1,1],      # Lv20
    ]
    half = [
        [0,0,0,0,0,0,0,0,0],      # Lv1 (无)
        [2,0,0,0,0,0,0,0,0],      # Lv2
        [3,0,0,0,0,0,0,0,0],      # Lv3
        [3,0,0,0,0,0,0,0,0],      # Lv4
        [4,2,0,0,0,0,0,0,0],      # Lv5
        [4,2,0,0,0,0,0,0,0],      # Lv6
        [4,3,0,0,0,0,0,0,0],      # Lv7
        [4,3,0,0,0,0,0,0,0],      # Lv8
        [4,3,2,0,0,0,0,0,0],      # Lv9
        [4,3,2,0,0,0,0,0,0],      # Lv10
        [4,3,3,0,0,0,0,0,0],      # Lv11
        [4,3,3,0,0,0,0,0,0],      # Lv12
        [4,3,3,1,0,0,0,0,0],      # Lv13
        [4,3,3,1,0,0,0,0,0],      # Lv14
        [4,3,3,2,0,0,0,0,0],      # Lv15
        [4,3,3,2,0,0,0,0,0],      # Lv16
        [4,3,3,3,1,0,0,0,0],      # Lv17
        [4,3,3,3,1,0,0,0,0],      # Lv18
        [4,3,3,3,2,0,0,0,0],      # Lv19
        [4,3,3,3,2,0,0,0,0],      # Lv20
    ]
    tertiary = [
        [0,0,0,0,0,0,0,0,0],      # Lv1-2 (无)
        [0,0,0,0,0,0,0,0,0],
        [2,0,0,0,0,0,0,0,0],      # Lv3
        [3,0,0,0,0,0,0,0,0],      # Lv4
        [3,0,0,0,0,0,0,0,0],      # Lv5
        [3,0,0,0,0,0,0,0,0],      # Lv6
        [4,2,0,0,0,0,0,0,0],      # Lv7
        [4,2,0,0,0,0,0,0,0],      # Lv8
        [4,2,0,0,0,0,0,0,0],      # Lv9
        [4,3,0,0,0,0,0,0,0],      # Lv10
        [4,3,0,0,0,0,0,0,0],      # Lv11
        [4,3,0,0,0,0,0,0,0],      # Lv12
        [4,3,2,0,0,0,0,0,0],      # Lv13
        [4,3,2,0,0,0,0,0,0],      # Lv14
        [4,3,2,0,0,0,0,0,0],      # Lv15
        [4,3,3,0,0,0,0,0,0],      # Lv16
        [4,3,3,0,0,0,0,0,0],      # Lv17
        [4,3,3,0,0,0,0,0,0],      # Lv18
        [4,3,3,1,0,0,0,0,0],      # Lv19
        [4,3,3,1,0,0,0,0,0],      # Lv20
    ]
    rows = []
    for lvl, slots in enumerate(full, 1):
        rows.append(("full", lvl, json.dumps(slots, ensure_ascii=False)))
    for lvl, slots in enumerate(half, 1):
        rows.append(("half", lvl, json.dumps(slots, ensure_ascii=False)))
    for lvl, slots in enumerate(tertiary, 1):
        rows.append(("tertiary", lvl, json.dumps(slots, ensure_ascii=False)))
    conn.executemany(
        "INSERT INTO spell_slots (caster_type, level, slots_json) VALUES (?,?,?)",
        rows
    )
    conn.commit()
    print(f"[spell_slots] imported {len(rows)} rows")

# ============================================================
# Main
# ============================================================

def main():
    print("=== D&D 5e Database Import ===")
    print(f"Database: {DB_PATH}")
    
    conn = get_db()
    
    # 基础定义
    import_ability_scores(conn)
    import_skills(conn)
    import_languages(conn)
    import_conditions(conn)
    import_damage_types(conn)
    import_magic_schools(conn)
    import_weapon_properties(conn)
    
    # 种族
    import_races(conn)
    import_subraces(conn)
    import_race_traits(conn)
    
    # 职业
    import_classes(conn)
    import_subclasses(conn)
    import_class_features(conn)
    
    # 法术
    import_spells(conn)
    
    # 装备
    import_equipment(conn)
    import_equipment_categories(conn)
    
    # 背景与专长
    import_backgrounds(conn)
    import_feats(conn)
    
    # 法术位表
    import_spell_slots(conn)
    
    from import_wild_shape_forms import catalog, import_forms
    import_forms(conn, catalog())
    conn.commit()
    conn.close()
    print("\n=== Import Complete ===")

if __name__ == "__main__":
    main()
