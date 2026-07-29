"""
Build dnd5r.db from 5e-database 2024 (primary) + dnd-data (spells).
"""

import json
import re
import sqlite3
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "external"
DB_DIR = BASE_DIR / "data" / "generated"
DB_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DB_DIR / "dnd5r.db"

SRD_DIR = DATA_DIR / "5e-database-2024"
DND_DATA_DIR = DATA_DIR / "dnd-data" / "package" / "data"

SOURCE = "phb2024"

def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

def get_index(obj):
    return obj.get("index", "") if obj else ""

def get_name(obj):
    return obj.get("name", "") if obj else ""

def json_dumps(obj):
    return json.dumps(obj, ensure_ascii=False) if obj is not None else None

def extract_refs(refs):
    return [r["index"] for r in refs] if refs else []

def connect():
    if DB_PATH.exists():
        DB_PATH.unlink()
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA encoding = 'UTF-8'")
    return conn

def create_tables(conn):
    schema = (BASE_DIR / "schema" / "dnd5e_schema.sql").read_text(encoding="utf-8")
    conn.executescript(schema)

# ── ability_scores: id, name_en, name_zh, description_en, description_zh ──
def build_ability_scores(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        desc = item.get("desc", [])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        rows.append((idx, get_name(item), None, desc, None))
    conn.executemany(
        "INSERT OR IGNORE INTO ability_scores (id, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?)",
        rows
    )

# ── skills: id, index_key, name_en, name_zh, ability_id, description_en, description_zh ──
def build_skills(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = idx
        if key.startswith("skill-"):
            key = key[6:]
        ability_id = get_index(item.get("ability_score"))
        rows.append((idx, key, get_name(item), None, ability_id,
                     item.get("description", ""), None))
    conn.executemany(
        "INSERT OR IGNORE INTO skills (id, index_key, name_en, name_zh, ability_id, description_en, description_zh) VALUES (?,?,?,?,?,?,?)",
        rows
    )

# ── languages: id, index_key, name_en, name_zh, type, script, description_en, description_zh ──
def build_languages(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        rows.append((idx, key, get_name(item), None,
                     item.get("type", ""), item.get("script", ""),
                     item.get("description", ""), None))
    conn.executemany(
        "INSERT OR IGNORE INTO languages (id, index_key, name_en, name_zh, type, script, description_en, description_zh) VALUES (?,?,?,?,?,?,?,?)",
        rows
    )

# ── conditions: id, index_key, name_en, name_zh, description_en, description_zh, icon ──
def build_conditions(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        desc = item.get("desc", [])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        rows.append((idx, key, get_name(item), None, desc, None, None))
    conn.executemany(
        "INSERT OR IGNORE INTO conditions (id, index_key, name_en, name_zh, description_en, description_zh, icon) VALUES (?,?,?,?,?,?,?)",
        rows
    )

# ── damage_types: id, index_key, name_en, name_zh, description_en, description_zh ──
def build_damage_types(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        rows.append((idx, key, get_name(item), None, item.get("description", ""), None))
    conn.executemany(
        "INSERT OR IGNORE INTO damage_types (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )

# ── magic_schools: id, index_key, name_en, name_zh, description_en, description_zh ──
def build_magic_schools(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        desc = item.get("desc", [])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        rows.append((idx, key, get_name(item), None, desc, None))
    conn.executemany(
        "INSERT OR IGNORE INTO magic_schools (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )

# ── weapon_properties: id, index_key, name_en, name_zh, description_en, description_zh ──
def build_weapon_properties(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        desc = item.get("desc", [])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        rows.append((idx, key, get_name(item), None, desc, None))
    conn.executemany(
        "INSERT OR IGNORE INTO weapon_properties (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )

# ── equipment_categories: id, index_key, name_en, name_zh, equipment_json ──
def build_equipment_categories(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        equip_list = extract_refs(item.get("equipment", []))
        rows.append((idx, key, get_name(item), None, json_dumps(equip_list)))
    conn.executemany(
        "INSERT OR IGNORE INTO equipment_categories (id, index_key, name_en, name_zh, equipment_json) VALUES (?,?,?,?,?)",
        rows
    )

# ── equipment: id, index_key, source, name_en, name_zh, category, subcategory,
#     cost_cp, weight, description_en, description_zh, damage_dice, damage_type_id,
#     properties_json, weapon_range_json, armor_class, dex_bonus_max,
#     stealth_disadvantage, str_minimum, capacity_json, tool_category, speed_json,
#     vehicle_category, url ──
def build_equipment(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        cost_cp = None
        if item.get("cost"):
            cost = item["cost"]
            qty = cost.get("quantity", 0)
            unit = cost.get("unit", "gp")
            multipliers = {"cp": 1, "sp": 10, "ep": 50, "gp": 100, "pp": 1000}
            cost_cp = qty * multipliers.get(unit, 100)
        category = item.get("equipment_category", {}).get("index", "")
        subcategory = ""
        if item.get("armor_category"):
            subcategory = item["armor_category"]
        elif item.get("weapon_category"):
            subcategory = item["weapon_category"]
        elif item.get("gear_category"):
            gc = item["gear_category"]
            subcategory = gc.get("index", "") if isinstance(gc, dict) else str(gc)
        elif item.get("vehicle_category"):
            subcategory = item["vehicle_category"]
        elif item.get("tool_category"):
            subcategory = item["tool_category"]
        damage_dice = None
        dmg_type_id = None
        if item.get("damage"):
            dmg = item["damage"]
            if dmg.get("damage_dice"):
                damage_dice = dmg["damage_dice"]
            if dmg.get("damage_type"):
                dmg_type_id = get_index(dmg["damage_type"])
        props = extract_refs(item.get("properties", []))
        weapon_range = None
        if item.get("range"):
            weapon_range = json_dumps(item["range"])
        armor_class = None
        dex_max = None
        stealth_disadv = 0
        str_min = 0
        if item.get("armor_class"):
            ac_info = item["armor_class"]
            if isinstance(ac_info, dict):
                armor_class = ac_info.get("base", 0)
                dex_max_val = ac_info.get("dex_bonus", 999)
                dex_max = dex_max_val if dex_max_val is not None and dex_max_val <= 10 else None
        if item.get("stealth_disadvantage"):
            stealth_disadv = 1 if item["stealth_disadvantage"] is True else 0
        if item.get("str_minimum"):
            str_min = item["str_minimum"]
        desc = item.get("description", [""])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        tool_cat = item.get("tool_category", "")
        speed = json_dumps(item.get("speed")) if item.get("speed") else None
        veh_cat = item.get("vehicle_category", "")
        # include weapon mastery as properties (single object or list)
        mastery = item.get("mastery")
        if mastery:
            if isinstance(mastery, list):
                props.extend(extract_refs(mastery))
            elif isinstance(mastery, dict):
                mi = get_index(mastery)
                if mi:
                    props.append(mi)
        rows.append((
            idx, key, SOURCE, get_name(item), None,
            category, subcategory, cost_cp, item.get("weight"),
            desc, None,
            damage_dice, dmg_type_id,
            json_dumps(props) if props else None,
            weapon_range,
            armor_class, dex_max, stealth_disadv, str_min,
            None, tool_cat, speed, veh_cat,
            item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO equipment (id,index_key,source,name_en,name_zh,category,subcategory,cost_cp,weight,description_en,description_zh,damage_dice,damage_type_id,properties_json,weapon_range_json,armor_class,dex_bonus_max,stealth_disadvantage,str_minimum,capacity_json,tool_category,speed_json,vehicle_category,url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        rows
    )

# ── Species → races + subraces ──
def build_species(conn, data):
    races_rows = []
    for item in data:
        idx = get_index(item)
        sz = item.get("size", "")
        if not sz and item.get("size_options"):
            sz = "Medium or Small"
        traits_list = extract_refs(item.get("traits", []))
        sub_list = extract_refs(item.get("subspecies", []))
        races_rows.append((
            idx, idx, SOURCE, get_name(item), None,
            item.get("speed", 30), sz,
            None, None, None, None, None, None, None, None,
            None, None,
            None, None,
            json_dumps(traits_list) if traits_list else None,
            json_dumps(sub_list) if sub_list else None,
            1, item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO races (id,index_key,source,name_en,name_zh,speed,size,size_desc_en,size_desc_zh,age_desc_en,age_desc_zh,alignment_desc_en,alignment_desc_zh,language_desc_en,language_desc_zh,description_en,description_zh,ability_bonuses_json,languages_json,traits_json,subraces_json,is_customizable,url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        races_rows
    )

    subspecies_data = load_json(SRD_DIR / "5e-SRD-Subspecies.json")
    subspecies_map = {get_index(s): s for s in subspecies_data}
    sr_rows = []
    for item in data:
        parent_id = get_index(item)
        for sub_ref in item.get("subspecies", []):
            sub_idx = get_index(sub_ref)
            sub_data = subspecies_map.get(sub_idx)
            if not sub_data:
                continue
            sr_traits = extract_refs(sub_data.get("traits", []))
            sr_rows.append((
                sub_idx, sub_idx, parent_id, SOURCE,
                sub_data.get("name", ""), None,
                None, None,
                None,
                json_dumps(sr_traits) if sr_traits else None,
                sub_data.get("url", "")
            ))
    conn.executemany(
        "INSERT OR IGNORE INTO subraces (id,index_key,race_id,source,name_en,name_zh,description_en,description_zh,ability_bonuses_json,traits_json,url) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        sr_rows
    )

# ── Traits → race_traits ──
def build_traits(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        desc = item.get("description", "") or item.get("desc", "")
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        # species is an array [{index, name, url}]
        species_list = item.get("species", [])
        race_id = get_index(species_list[0]) if isinstance(species_list, list) and species_list else get_index(item.get("race", {}))
        subrace_id = get_index(item.get("subrace", {}))
        choices = json_dumps(item.get("choice")) if item.get("choice") else None
        level_req = item.get("level", 0) or item.get("level_req", 0)
        rows.append((
            idx, key, SOURCE, get_name(item), None,
            desc, None,
            race_id or None, subrace_id or None,
            level_req, 0, choices,
            item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO race_traits (id,index_key,source,name_en,name_zh,description_en,description_zh,race_id,subrace_id,level_req,is_optional,choice_json,url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        rows
    )

# ── Classes ──
def build_classes(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        st_list = extract_refs(item.get("saving_throws", []))
        armor = []
        weapons = []
        for prof in item.get("proficiencies", []):
            pi = get_index(prof)
            if pi.startswith("saving-throw-"):
                pass
            elif "armor" in pi or "shield" in pi:
                armor.append(pi)
            else:
                weapons.append(pi)
        skill_count = 0
        skill_options = []
        for choice in item.get("proficiency_choices", []):
            if "skill-" in str(choice):
                options = choice.get("from", {}).get("options", [])
                opt_list = []
                for opt in options:
                    ref = opt.get("item", {})
                    pi = get_index(ref)
                    if pi and pi.startswith("skill-"):
                        opt_list.append(pi[6:])
                if opt_list:
                    skill_count = choice.get("choose", 0)
                    skill_options = opt_list
        sc_ability = None
        sc_type = "none"
        if item.get("spellcasting"):
            sc_ability = get_index(item["spellcasting"].get("spellcasting_ability", {}))
            if sc_ability:
                sc_type = "full"
        mc_prereqs = {}
        mc_data = item.get("multi_classing", {})
        for prereq in mc_data.get("prerequisites", []):
            ascore = get_index(prereq.get("ability_score", {}))
            ascore_short = ascore[:3] if len(ascore) >= 3 else ascore
            mc_prereqs[ascore_short] = prereq.get("minimum_score", 13)
        rows.append((
            idx, idx, SOURCE, get_name(item), None,
            item.get("hit_die", 8),
            sc_ability, sc_type,
            None, None,
            json_dumps(st_list) if st_list else None,
            json_dumps(armor) if armor else None,
            json_dumps(weapons) if weapons else None,
            None, None,
            skill_count,
            json_dumps(skill_options) if skill_options else None,
            json_dumps(mc_prereqs) if mc_prereqs else None,
            item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO classes (id,index_key,source,name_en,name_zh,hit_die,spellcasting_ability_id,spellcasting_type,description_en,description_zh,saving_throws_json,armor_prof_json,weapon_prof_json,tool_prof_desc_en,tool_prof_desc_zh,skill_count,skill_options_json,multiclass_prereq_json,url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        rows
    )

# ── Subclasses ──
def build_subclasses(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        class_id = get_index(item.get("class", {}))
        desc = item.get("desc", [])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        rows.append((
            idx, idx, class_id, SOURCE,
            get_name(item), None,
            desc, None,
            3, item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO subclasses (id,index_key,class_id,source,name_en,name_zh,description_en,description_zh,unlock_level,url) VALUES (?,?,?,?,?,?,?,?,?,?)",
        rows
    )

# ── Backgrounds ──
def build_backgrounds(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        skill_prof = []
        tool_profs = []
        for prof in item.get("proficiencies", []):
            pi = get_index(prof)
            if pi.startswith("skill-"):
                skill_prof.append(pi[6:])
            elif pi.startswith("tool-"):
                tool_profs.append(pi)
        tool_desc = "; ".join(tool_profs) if tool_profs else None
        equip_options = item.get("equipment_options", [])
        equip_json = json_dumps(equip_options) if equip_options else None
        feat_name = ""
        feat_info = item.get("feat", {})
        if feat_info:
            feat_name = f"Feat: {get_name(feat_info)}"
            note = feat_info.get("note", "")
            if note:
                feat_name += f" ({note})"
        rows.append((
            idx, idx, SOURCE, get_name(item), None,
            None, None,
            json_dumps(skill_prof) if skill_prof else None,
            tool_desc, None, 0,
            equip_json,
            feat_name, None, None, None,
            None, None, None, None,
            item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO backgrounds (id,index_key,source,name_en,name_zh,description_en,description_zh,skill_prof_json,tool_prof_desc_en,tool_prof_desc_zh,language_count,equipment_json,feature_name_en,feature_name_zh,feature_desc_en,feature_desc_zh,personality_traits_json,ideals_json,bonds_json,flaws_json,url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        rows
    )

# ── Feats ──
def build_feats(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        prereq_text = ""
        prereqs = item.get("prerequisites", {})
        parts = []
        if isinstance(prereqs, dict):
            if prereqs.get("minimum_level"):
                parts.append(f"Level {prereqs['minimum_level']}+")
            if prereqs.get("feature_named"):
                parts.append(f"Requires: {prereqs['feature_named']}")
        if item.get("prerequisite_options"):
            parts.append(item["prerequisite_options"].get("desc", ""))
        prereq_text = "; ".join(parts)
        desc = item.get("description", "")
        repeatable = item.get("repeatable", "")
        feat_type = item.get("type", "")
        meta_parts = []
        if feat_type:
            meta_parts.append(f"Type: {feat_type}")
        if repeatable:
            meta_parts.append(repeatable)
        if meta_parts:
            desc = "\n\n".join(meta_parts) + "\n\n" + desc if desc else "\n\n".join(meta_parts)
        rows.append((
            idx, idx, SOURCE, get_name(item), None,
            prereq_text, None, desc, None, None,
            item.get("url", "")
        ))
    conn.executemany(
        "INSERT OR IGNORE INTO feats (id,index_key,source,name_en,name_zh,prerequisite_en,prerequisite_zh,description_en,description_zh,ability_increase_json,url) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        rows
    )

# ── Spell Slots (standard 5e/5r table, same for both editions) ──
def build_spell_slots(conn):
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
        [0,0,0,0,0,0,0,0,0],      # Lv1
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
        [0,0,0,0,0,0,0,0,0],      # Lv1
        [0,0,0,0,0,0,0,0,0],      # Lv2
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
        "INSERT OR IGNORE INTO spell_slots (caster_type, level, slots_json) VALUES (?,?,?)",
        rows
    )

# ── Spells from dnd-data ──
# dnd-data spells.json: {name, description, properties: dict|list, publisher, book}
# PHB 2024: properties is a flat dict (no Classes, no data-datarecords)
# Free Basic Rules 2024: properties is a flat dict WITH Classes & data-datarecords
# Both: top-level 'description' field available

def _get_props(spell):
    """Get properties dict from a spell object (handles both dict and list formats)."""
    p = spell.get("properties", {})
    if isinstance(p, list):
        # alternating key-value list: [key, val, key, val, ...]
        result = {}
        for i in range(0, len(p) - 1, 2):
            if isinstance(p[i], str):
                result[p[i]] = p[i + 1]
        return result
    return p if isinstance(p, dict) else {}

def _extract_datarecords(props):
    """Extract structured Spell payload from data-datarecords."""
    records = props.get("data-datarecords", "")
    if not records:
        return {}
    try:
        parsed = json.loads(records) if isinstance(records, str) else records
        if isinstance(parsed, list):
            for record in parsed:
                ps = record.get("payload", "{}")
                payload = json.loads(ps) if isinstance(ps, str) else ps
                if payload.get("type") == "Spell":
                    return payload
    except (json.JSONDecodeError, TypeError):
        pass
    return {}

def build_spells_from_dnddata(conn):
    spells_data = load_json(DND_DATA_DIR / "spells.json")

    # Combine PHB 2024 + Free 2024 sources
    all_2024 = {}
    for s in spells_data:
        book = s.get("book", "")
        if book == "Player's Handbook (2024)" or book == "Free Basic Rules (2024)":
            name = s.get("name", "")
            if name:
                # Prefer Free Basic Rules (more complete data)
                if name not in all_2024 or book == "Free Basic Rules (2024)":
                    all_2024[name] = s
    phb_spells = list(all_2024.values())
    print(f"    -> {len(phb_spells)} unique PHB 2024 spells")

    # Class name mapping
    classes_data = load_json(SRD_DIR / "5e-SRD-Classes.json")
    class_map = {}
    for cls in classes_data:
        ci = get_index(cls)
        cn = get_name(cls)
        class_map[cn.lower()] = ci
        class_map[ci] = ci

    spell_rows = []
    class_links = []
    sub_links = []
    seen_indices = set()

    for spell in phb_spells:
        props = _get_props(spell)
        payload = _extract_datarecords(props)

        name = spell.get("name", "")
        if not name:
            continue
        idx = name.lower().replace("'", "").replace("/", "-").replace(" ", "-")
        if idx.startswith("-"):
            idx = idx[1:]
        if idx.endswith("-"):
            idx = idx[:-1]
        if idx in seen_indices:
            continue
        seen_indices.add(idx)

        # --- Data extraction ---
        level = payload.get("level", props.get("Level", 0))
        if not isinstance(level, (int, float)):
            level = 0
        school_id = (payload.get("school", "") or props.get("School", "") or "").lower()
        casting_time = payload.get("castingTime", "") or props.get("Casting Time", "")
        range_str = payload.get("range", "") or props.get("Range", "") or props.get("data-RangeAoe", "")

        # Components
        comp_str = props.get("Components", "")
        comp_list = []
        material = ""
        if "V" in comp_str: comp_list.append("V")
        if "S" in comp_str: comp_list.append("S")
        if "M" in comp_str:
            comp_list.append("M")
            m_comp = payload.get("components", {}).get("material", "")
            material = str(m_comp) if m_comp else ""

        # Duration
        duration = payload.get("duration", "") or props.get("Duration", "Instantaneous")
        concentration = 1 if ("concentration" in duration.lower() or payload.get("concentration")) else 0

        # Ritual
        ritual_str = props.get("filter-Ritual", "")
        ritual = 1 if (isinstance(ritual_str, str) and "yes" in ritual_str.lower()) or ritual_str is True else 0

        # Attack type
        attack_type = ""
        if props.get("Spell Attack"):
            at = str(props["Spell Attack"]).lower()
            if at != "none":
                attack_type = at

        # Description
        desc = spell.get("description", "") or payload.get("description", "")
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        higher_level = payload.get("upcastText", "") or props.get("data-Upcast", "")

        # Damage info
        damage_info = None
        dmg_parts = {}
        if payload.get("damage"):
            dmg_parts["damage"] = str(payload["damage"])
        if props.get("Damage"):
            dmg_parts["damage_dice"] = str(props["Damage"])
        if props.get("Damage Type"):
            dmg_parts["damage_type"] = {"index": str(props["Damage Type"]).lower()}
        if dmg_parts:
            damage_info = json_dumps(dmg_parts)

        # DC
        dc_info = None
        save_val = props.get("Save", "")
        payload_save = payload.get("save", {})
        if save_val or payload_save:
            dc = {
                "dc_type": {"index": (payload_save.get("saveAbility", "") or save_val).lower()},
                "dc_success": payload_save.get("onSucceed", "half")
            }
            dc_info = json_dumps(dc)

        # Area of effect
        aoe_json = None
        aoe = payload.get("aoe", {})
        if aoe:
            aoe_json = json_dumps(aoe)
        elif props.get("data-RangeAoe"):
            aoe_str = str(props["data-RangeAoe"])
            m = re.search(r'\((\d+)\s*ft[^)]*radius', aoe_str, re.IGNORECASE)
            if m:
                aoe_json = json_dumps({"shape": "Sphere", "size": f"{m.group(1)} foot radius"})

        # Classes
        classes_str = props.get("Classes", "")
        if isinstance(classes_str, str) and classes_str.strip():
            for cname in classes_str.split(","):
                cname = cname.strip().lower()
                if cname:
                    cid = class_map.get(cname, cname)
                    class_links.append((idx, cid))

        spell_rows.append((
            idx, idx, SOURCE, name, None,
            int(level), school_id,
            casting_time, range_str,
            json_dumps(comp_list) if comp_list else None,
            material, duration, concentration, ritual,
            attack_type,
            damage_info, None,
            desc, None, higher_level, None,
            aoe_json, dc_info,
            spell.get("url", "")
        ))

    conn.executemany(
        "INSERT OR IGNORE INTO spells (id,index_key,source,name_en,name_zh,level,school_id,casting_time,range,components,material,duration,concentration,ritual,attack_type,damage_json,heal_at_slot_level_json,desc_en,desc_zh,higher_level_en,higher_level_zh,area_of_effect_json,dc_json,url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        spell_rows
    )
    seen = set()
    link_rows = []
    for s, c in class_links:
        key = (s, c)
        if key not in seen:
            seen.add(key)
            if conn.execute("SELECT 1 FROM classes WHERE id=?", (c,)).fetchone():
                link_rows.append((s, c))
    conn.executemany("INSERT OR IGNORE INTO spell_classes (spell_id, class_id) VALUES (?,?)", link_rows)
    seen2 = set()
    sub_link_rows = [(s, c) for s, c in sub_links if not (s, c) in seen2 and (seen2.add((s, c)) or True)]
    conn.executemany("INSERT OR IGNORE INTO spell_subclasses (spell_id, subclass_id) VALUES (?,?)", sub_link_rows)
    return len(spell_rows)

# ── Weapon Mastery Properties (store in descriptions for now, as a simple reference) ──
def build_weapon_mastery(conn, data):
    rows = []
    for item in data:
        idx = get_index(item)
        key = item.get("index_key", idx)
        desc = item.get("description", [])
        if isinstance(desc, list):
            desc = "\n\n".join(desc)
        rows.append((idx, key, get_name(item), None, desc, None))
    conn.executemany(
        "INSERT OR IGNORE INTO weapon_properties (id, index_key, name_en, name_zh, description_en, description_zh) VALUES (?,?,?,?,?,?)",
        rows
    )

def main():
    print("Building dnd5r.db from 5e-database 2024 + dnd-data...")
    conn = connect()
    create_tables(conn)
    print("  ability_scores...")
    build_ability_scores(conn, load_json(SRD_DIR / "5e-SRD-Ability-Scores.json"))
    print("  skills...")
    build_skills(conn, load_json(SRD_DIR / "5e-SRD-Skills.json"))
    print("  languages...")
    build_languages(conn, load_json(SRD_DIR / "5e-SRD-Languages.json"))
    print("  conditions...")
    build_conditions(conn, load_json(SRD_DIR / "5e-SRD-Conditions.json"))
    print("  damage_types...")
    build_damage_types(conn, load_json(SRD_DIR / "5e-SRD-Damage-Types.json"))
    print("  magic_schools...")
    build_magic_schools(conn, load_json(SRD_DIR / "5e-SRD-Magic-Schools.json"))
    print("  weapon_properties...")
    build_weapon_properties(conn, load_json(SRD_DIR / "5e-SRD-Weapon-Properties.json"))
    print("  weapon_mastery...")
    build_weapon_mastery(conn, load_json(SRD_DIR / "5e-SRD-Weapon-Mastery-Properties.json"))
    print("  species (races + subraces)...")
    build_species(conn, load_json(SRD_DIR / "5e-SRD-Species.json"))
    print("  race_traits...")
    build_traits(conn, load_json(SRD_DIR / "5e-SRD-Traits.json"))
    print("  classes...")
    build_classes(conn, load_json(SRD_DIR / "5e-SRD-Classes.json"))
    print("  subclasses...")
    build_subclasses(conn, load_json(SRD_DIR / "5e-SRD-Subclasses.json"))
    print("  equipment_categories...")
    build_equipment_categories(conn, load_json(SRD_DIR / "5e-SRD-Equipment-Categories.json"))
    print("  equipment...")
    build_equipment(conn, load_json(SRD_DIR / "5e-SRD-Equipment.json"))
    print("  backgrounds...")
    build_backgrounds(conn, load_json(SRD_DIR / "5e-SRD-Backgrounds.json"))
    print("  feats...")
    build_feats(conn, load_json(SRD_DIR / "5e-SRD-Feats.json"))
    print("  spells (from dnd-data)...")
    spell_count = build_spells_from_dnddata(conn)
    print(f"    -> {spell_count} spells")
    print("  spell_slots...")
    build_spell_slots(conn)
    print("    -> 60 rows (3 types x 20 levels)")
    conn.commit()
    cur = conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    tables = [row[0] for row in cur.fetchall()]
    print(f"\n=== Build Complete ===")
    print(f"Database: {DB_PATH}")
    print(f"Tables: {len(tables)}")
    for table in tables:
        count = conn.execute(f"SELECT COUNT(*) FROM [{table}]").fetchone()[0]
        print(f"  {table}: {count}")
    conn.close()

if __name__ == "__main__":
    main()
