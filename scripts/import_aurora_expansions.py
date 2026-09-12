#!/usr/bin/env python3
"""Import the supported 2014-era Aurora expansion packs into dnd5e.db.

The Aurora checkout is treated as a private, user-owned reference source.  The
generated rows retain source/provenance metadata and are not presented as SRD
content.  This importer intentionally limits itself to player-facing character
builder data (classes, subclasses, races, backgrounds, feats and spells).
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sqlite3
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import import_phb2014 as core


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = ROOT / "data" / "generated" / "dnd5e.db"
DEFAULT_AURORA = ROOT / "data" / "cache" / "verification-sources" / "aurora-fixed"
EXTENSION_SCHEMA = ROOT / "schema" / "phb2014_extensions.sql"
DEFAULT_REPORT = ROOT / "data" / "generated" / "expansion_import_report.json"


@dataclass(frozen=True)
class Pack:
    directory: str
    code: str
    document_id: str
    title: str
    title_zh: str
    year: int


PACKS = (
    Pack("xanathars-guide-to-everything", "xgte2017", "community-aurora-xgte", "Xanathar's Guide to Everything", "珊娜萨的万事指南", 2017),
    Pack("tashas-cauldron-of-everything", "tcoe2020", "community-aurora-tcoe", "Tasha's Cauldron of Everything", "塔莎的万事坩埚", 2020),
    Pack("mordenkainens-tome-of-foes", "mtof2018", "community-aurora-mtof", "Mordenkainen's Tome of Foes", "魔邓肯的众敌卷册", 2018),
    Pack("volos-guide-to-monsters", "vgm2016", "community-aurora-vgm", "Volo's Guide to Monsters", "瓦罗的怪物指南", 2016),
    Pack("monsters-of-the-multiverse", "motm2022", "community-aurora-motm", "Mordenkainen Presents: Monsters of the Multiverse", "魔邓肯巨献：多元宇宙的怪物", 2022),
    Pack("fizbans-treasury-of-dragons", "ftod2021", "community-aurora-ftod", "Fizban's Treasury of Dragons", "费资本的巨龙宝库", 2021),
    Pack("glory-of-the-giants", "gotg2023", "community-aurora-gotg", "Bigby Presents: Glory of the Giants", "毕格比巨献：巨人之荣耀", 2023),
)

# Aurora keeps several entries under their first-publication SCAG files while
# the target books physically reprint them. Import those fixed upstream files
# as members of the requested XGtE/MToF packs instead of silently treating the
# empty placeholders in those pack directories as complete content.
REPRINT_FILES = (
    ("xgte2017", "supplements/sword-coast-adventurers-guide/classes/archetype-mastermind.xml"),
    ("xgte2017", "supplements/sword-coast-adventurers-guide/classes/archetype-swashbuckler.xml"),
    ("xgte2017", "supplements/sword-coast-adventurers-guide/classes/sorcerer-stormsorcery.xml"),
    ("mtof2018", "supplements/sword-coast-adventurers-guide/races/race-duergar.xml"),
    ("mtof2018", "supplements/sword-coast-adventurers-guide/races/race-svirfneblin.xml"),
)

CLASS_SUPPORTS = {
    **core.CLASS_SUPPORTS,
    "Artificer Specialist": "artificer",
}
CLASS_UNLOCK_LEVEL = {**core.CLASS_UNLOCK_LEVEL, "artificer": 3}
SPELL_CLASS_NAMES = {**core.BASE_SPELL_CLASSES, "Artificer": "artificer"}

SUBCLASS_ZH = {
    "Aberrant Mind": "畸变心灵",
    "The Hexblade": "咒剑",
    "The Celestial": "天界",
    "Divine Soul": "神魂",
    "Shadow Magic": "暗影魔法",
    "Storm Sorcery": "风暴术法",
    "Clockwork Soul": "时序之魂",
    "The Fathomless": "无底深渊",
    "The Genie": "精魂",
    "Path of the Giant": "巨人道途",
    "Path of the Beast": "野兽道途",
    "Path of Wild Magic": "狂野魔法道途",
    "Path of the Ancestral Guardian": "先祖守护者道途",
    "Path of the Storm Herald": "风暴先驱道途",
    "Path of the Zealot": "狂信者道途",
    "College of Creation": "创造学院",
    "College of Eloquence": "雄辩学院",
    "College of Glamour": "魅力学院",
    "College of Swords": "剑舞学院",
    "College of Whispers": "低语学院",
    "Order Domain": "秩序领域",
    "Peace Domain": "和平领域",
    "Twilight Domain": "暮光领域",
    "Forge Domain": "锻造领域",
    "Grave Domain": "墓地领域",
    "Circle of Dreams": "梦境结社",
    "Circle of the Shepherd": "牧者结社",
    "Circle of Spores": "孢子结社",
    "Circle of Stars": "星辰结社",
    "Circle of Wildfire": "野火结社",
    "Psi Warrior": "灵能武士",
    "Rune Knight": "符文骑士",
    "Arcane Archer": "奥术射手",
    "Cavalier": "骑士",
    "Samurai": "武士",
    "Way of the Ascendant Dragon": "升龙之道",
    "Way of the Astral Self": "星界自我之道",
    "Way of Mercy": "慈悲之道",
    "Way of the Drunken Master": "醉拳宗",
    "Way of the Kensei": "剑圣宗",
    "Way of the Sun Soul": "日魂宗",
    "Oath of Glory": "荣耀之誓",
    "Oath of the Watchers": "守望者之誓",
    "Oath of Conquest": "征服之誓",
    "Oath of Redemption": "救赎之誓",
    "Fey Wanderer": "妖精漫游者",
    "Swarmkeeper": "集群守卫",
    "Gloom Stalker": "幽暗追猎者",
    "Horizon Walker": "地平线行者",
    "Monster Slayer": "怪物杀手",
    "Drakewarden": "龙兽守卫",
    "Phantom": "幻影",
    "Soulknife": "魂刃",
    "Inquisitive": "审讯者",
    "Mastermind": "幕后操纵者",
    "Scout": "斥候",
    "Swashbuckler": "剑客",
    "Bladesinging": "剑歌",
    "Order of Scribes": "抄写员教团",
    "War Magic": "战争魔法",
    "Alchemist": "炼金师",
    "Armorer": "装甲师",
    "Artillerist": "炮术师",
    "Battle Smith": "战斗铁匠",
}

RACE_ZH = {
    "Custom Lineage": "自定义血统", "Aarakocra": "阿拉寇卡", "Aasimar": "阿斯莫",
    "Bugbear": "熊地精", "Centaur": "半人马", "Changeling": "换生灵", "Deep Gnome": "地底侏儒",
    "Duergar": "灰矮人", "Eladrin": "雅灵", "Fairy": "妖精", "Firbolg": "菲尔伯格",
    "Genasi": "元素裔", "Gith": "吉斯人", "Githyanki": "吉斯洋基", "Githzerai": "吉斯泽莱",
    "Goblin": "地精", "Goliath": "歌利亚", "Harengon": "兔人", "Hobgoblin": "大地精",
    "Kenku": "肯库", "Kobold": "狗头人", "Lizardfolk": "蜥蜴人", "Minotaur": "牛头人",
    "Orc": "兽人", "Satyr": "萨特", "Sea Elf": "海精灵", "Shadar-Kai": "影灵",
    "Shifter": "变形者", "Tabaxi": "塔巴西", "Tortle": "龟人", "Triton": "海卫",
    "Yuan-ti": "蛇人", "Yuan-Ti Pureblood": "纯血蛇人",
    "Dragonborn (Chromatic)": "龙裔（色彩龙）", "Dragonborn (Gem)": "龙裔（宝石龙）",
    "Dragonborn (Metallic)": "龙裔（金属龙）", "Air Genasi": "风元素裔",
    "Earth Genasi": "土元素裔", "Fire Genasi": "火元素裔", "Water Genasi": "水元素裔",
    "Protector Aasimar": "守护者阿斯莫", "Scourge Aasimar": "天罚阿斯莫", "Fallen Aasimar": "堕落阿斯莫",
}

FEAT_ZH = {
    "Fey Touched": "妖精触碰", "Shadow Touched": "暗影触碰", "Telekinetic": "念动力者",
    "Telepathic": "心灵感应者", "Metamagic Adept": "超魔法宗师", "Eldritch Adept": "邪术宗师",
    "Skill Expert": "技能专家", "Chef": "厨师", "Crusher": "碾压者", "Piercer": "穿刺者",
    "Slasher": "挥砍者", "Strike of the Giants": "巨人打击", "Rune Shaper": "符文塑造者",
    "Svirfneblin Magic": "地底侏儒魔法",
}

CANONICAL_ENTITY_NAMES = {
    ("xgte2017", "Archetype", "Circle of the Dreams"): "Circle of Dreams",
    ("mtof2018", "Sub Race", "Svirfneblin"): "Deep Gnome",
    ("mtof2018", "Sub Race", "Tiefling (Baalzebub)"): "Tiefling (Baalzebul)",
}


def normalized(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", core.normalize_apostrophes(value).lower())


def canonical_entity_name(pack: Pack, element: ET.Element) -> str:
    name = element.get("name", "")
    return CANONICAL_ENTITY_NAMES.get((pack.code, element.get("type", ""), name), name)


def pack_path(aurora: Path, pack: Pack) -> Path:
    return aurora / "supplements" / pack.directory


def locator(aurora: Path, path: Path) -> str:
    return path.relative_to(aurora).as_posix()


def all_xml(pack_dir: Path) -> Iterable[Path]:
    return sorted(path for path in pack_dir.rglob("*.xml") if path.name != "source.xml")


def source_documents(conn: sqlite3.Connection, commit: str) -> None:
    conn.executemany(
        """
        INSERT INTO source_documents (
            id, title, edition, publisher, release_year, license_code,
            redistribution, repository_url, source_commit, notes
        ) VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
            title=excluded.title, release_year=excluded.release_year,
            source_commit=excluded.source_commit, notes=excluded.notes
        """,
        [(
            pack.document_id, f"AuroraLegacy {pack.title} XML", "5e 2014",
            "Community", pack.year, "No explicit content license",
            "private-reference-only", "https://github.com/AuroraLegacy/elements",
            commit,
            f"{pack.title_zh}；仅作为用户已拥有产品的本地参考，不属于 SRD 再分发内容。",
        ) for pack in PACKS],
    )


def ensure_expansion_languages(conn: sqlite3.Connection) -> None:
    conn.executemany(
        """INSERT OR IGNORE INTO languages
           (id,index_key,name_en,name_zh,type,script,description_en,description_zh)
           VALUES (?,?,?,?,?,?,?,?)""",
        [
            ("gith", "gith", "Gith", "吉斯语", "Exotic", "Tir'su", "The language of the gith peoples.", None),
            ("aquan", "aquan", "Aquan", "水族语", "Exotic", "Dwarvish", "A dialect of Primordial associated with water.", None),
            ("auran", "auran", "Auran", "风族语", "Exotic", "Dwarvish", "A dialect of Primordial associated with air.", None),
        ],
    )


def clear_previous(conn: sqlite3.Connection) -> None:
    doc_ids = [pack.document_id for pack in PACKS]
    codes = [pack.code for pack in PACKS]
    marks = ",".join("?" for _ in doc_ids)
    for table in ("entity_provenance", "feature_grants", "feature_choices", "rule_effects", "spell_lists"):
        conn.execute(f"DELETE FROM {table} WHERE source_document_id IN ({marks})", doc_ids)
    code_marks = ",".join("?" for _ in codes)
    for table in ("class_features", "subclasses", "race_traits", "subraces", "races", "feats", "backgrounds", "spells"):
        conn.execute(f"DELETE FROM {table} WHERE source IN ({code_marks})", codes)
    conn.execute("DELETE FROM classes WHERE source IN (%s)" % code_marks, codes)
    # Remove static options that pointed at expansion entities deleted above.
    conn.execute("""
        DELETE FROM feature_choice_options
        WHERE option_type='class_feature'
          AND option_id NOT IN (SELECT id FROM class_features)
    """)


def add_provenance(conn: sqlite3.Connection, entity_type: str, entity_id: str, pack: Pack, loc: str, commit: str) -> None:
    core.provenance(conn, entity_type, entity_id, "english_and_structure", pack.document_id, loc, commit, is_primary=1)


def expansion_select_is_duplicate(node: ET.Element) -> bool:
    if node.get("type") == "Ability Score Improvement" and "Custom Ability" in node.get("supports", ""):
        return True
    requirements = node.get("requirements", "")
    positive = re.sub(r"!\([^)]*\)|!ID_[A-Z0-9_]+", "", requirements)
    return "ID_WOTC_PHB24_" in positive


def process_rules(
    conn: sqlite3.Connection,
    owner_type: str,
    owner_id: str,
    rules: ET.Element | None,
    level: int,
    pack: Pack,
    loc: str,
) -> list[tuple[str, str, str, int]]:
    choices: list[tuple[str, str, str, int]] = []
    if rules is None:
        return choices
    select_index = 0
    for node in rules:
        node_level = int(node.get("level", level) or level)
        if node.tag == "stat":
            core.add_effect(conn, owner_type, owner_id, node, node_level, pack.document_id, loc)
        elif node.tag == "grant" and node.get("id"):
            core.add_grant(conn, owner_type, owner_id, node.get("type", "entity"), node.get("id", ""), node_level, dict(node.attrib), pack.document_id, loc)
        elif node.tag == "select" and not expansion_select_is_duplicate(node):
            choice_id, supports = core.add_choice(conn, owner_type, owner_id, node, node_level, select_index, pack.document_id, loc)
            choices.append((choice_id, node.get("type", "option"), supports, node_level))
            select_index += 1
    return choices


def upsert_feature(
    conn: sqlite3.Connection, feature_id: str, class_id: str, subclass_id: str | None,
    element: ET.Element, level: int, pack: Pack, loc: str, feature_type: str = "subclass",
    optional: int = 0,
) -> None:
    name = element.get("name", feature_id)
    conn.execute(
        """
        INSERT INTO class_features (
            id,index_key,class_id,subclass_id,source,name_en,name_zh,level,
            description_en,description_zh,choices_json,is_optional,feature_type,url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
            source=excluded.source, name_en=excluded.name_en, level=excluded.level,
            description_en=excluded.description_en, is_optional=excluded.is_optional,
            feature_type=excluded.feature_type, url=excluded.url
        """,
        (feature_id, core.slugify(name), class_id, subclass_id, pack.code, name, None,
         level, core.element_text(element.find("description")), None, None, optional,
         feature_type, f"community://aurora/{loc}#{element.get('id', feature_id)}"),
    )


def class_id_from_archetype(element: ET.Element) -> str | None:
    supports = core.clean(element.findtext("supports"))
    for token in (part.strip() for part in supports.split(",")):
        if token in CLASS_SUPPORTS:
            return CLASS_SUPPORTS[token]
    return None


def subclass_id(name: str) -> str:
    if name == "The Hexblade":
        return "hexblade"
    prefixes = (
        "Path of the ", "Path of ", "College of ", "Circle of the ", "Circle of ",
        "Way of the ", "Way of ", "Oath of the ", "Oath of ", "The ",
    )
    value = name
    for prefix in prefixes:
        if value.startswith(prefix):
            value = value[len(prefix):]
            break
    value = re.sub(r"\s+Domain$", "", value)
    return core.slugify(value)


def load_elements(aurora: Path) -> tuple[dict[str, ET.Element], dict[str, tuple[Pack, str]], list[tuple[Pack, Path, ET.Element]]]:
    by_id: dict[str, ET.Element] = {}
    origin: dict[str, tuple[Pack, str]] = {}
    roots: list[tuple[Pack, Path, ET.Element]] = []
    for pack in PACKS:
        for path in all_xml(pack_path(aurora, pack)):
            root = ET.parse(path).getroot()
            roots.append((pack, path, root))
            loc = locator(aurora, path)
            for element in root.findall("element"):
                raw_id = element.get("id")
                if raw_id:
                    by_id[raw_id] = element
                    origin[raw_id] = (pack, loc)
    packs_by_code = {pack.code: pack for pack in PACKS}
    for pack_code, relative_path in REPRINT_FILES:
        pack = packs_by_code[pack_code]
        path = aurora / relative_path
        root = ET.parse(path).getroot()
        roots.append((pack, path, root))
        loc = locator(aurora, path)
        for element in root.findall("element"):
            raw_id = element.get("id")
            if raw_id:
                by_id[raw_id] = element
                origin[raw_id] = (pack, loc)
    return by_id, origin, roots


def import_artificer(conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], commit: str) -> dict[str, str]:
    raw_to_feature: dict[str, str] = {}
    for pack, path, root in roots:
        for element in root.findall("element"):
            if element.get("type") != "Class" or element.get("name") != "Artificer":
                continue
            # Replace the absolute prefix with the stable Aurora locator.
            loc = "/".join(path.parts[path.parts.index("supplements"):])
            conn.execute(
                """
                INSERT INTO classes (
                    id,index_key,source,name_en,name_zh,hit_die,spellcasting_ability_id,
                    spellcasting_type,description_en,description_zh,saving_throws_json,
                    armor_prof_json,weapon_prof_json,tool_prof_desc_en,tool_prof_desc_zh,
                    skill_count,skill_options_json,multiclass_prereq_json,
                    starting_equipment_json,url
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET source=excluded.source,description_en=excluded.description_en
                """,
                ("artificer", "artificer", pack.code, "Artificer", "奇械师", 8, "int", "artificer",
                 core.element_text(element.find("description")), None, core.json_text(["con", "int"]),
                 core.json_text(["light", "medium", "shield"]), core.json_text(["simple"]),
                 "Thieves' tools, tinker's tools, one artisan's tool", "盗贼工具、修补匠工具及一种工匠工具",
                 2, core.json_text(["arcana", "history", "investigation", "medicine", "nature", "perception", "sleight-of-hand"]),
                 core.json_text({"int": 13}), core.json_text({"fixed": ["light-crossbow", "crossbow-bolt", "thieves-tools", "dungeoneers-pack"], "options": []}),
                 f"community://aurora/{loc}#{element.get('id')}"),
            )
            add_provenance(conn, "class", "artificer", pack, loc, commit)
            rules = element.find("rules")
            process_rules(conn, "class", "artificer", rules, 1, pack, loc)
            for grant in ([] if rules is None else rules.findall("grant")):
                if grant.get("type") != "Class Feature":
                    continue
                raw_id = grant.get("id", "")
                feature = next((e for e in root.findall("element") if e.get("id") == raw_id), None)
                if feature is None:
                    continue
                level = int(grant.get("level", "1") or 1)
                feature_id = f"artificer--{core.slugify(feature.get('name', raw_id))}--lvl{level}"
                raw_to_feature[raw_id] = feature_id
                upsert_feature(conn, feature_id, "artificer", None, feature, level, pack, loc, "class")
                process_rules(conn, "class_feature", feature_id, feature.find("rules"), level, pack, loc)
                add_provenance(conn, "class_feature", feature_id, pack, loc, commit)
    correct_artificer_infusion_schedule(conn)
    return raw_to_feature


def correct_artificer_infusion_schedule(conn: sqlite3.Connection) -> None:
    """Fix Aurora's level-16 select typo against its own class table (18).

    Keep the opaque choice ID so saved selections and option relations retain
    their identity. Eligibility and display use the corrected level/name fields.
    The cached upstream XML remains untouched for provenance and rebuild tests.
    """
    conn.execute(
        """UPDATE feature_choices SET level=18,
                  name_en='Artificer Infusion (Level 18)', name_zh='奇械师注法（18 级）'
           WHERE id='choice--class-feature--artificer-infuse-item-lvl2--16--5'
             AND owner_type='class_feature' AND owner_id='artificer--infuse-item--lvl2'
             AND source_document_id='community-aurora-tcoe'
             AND choice_type='Class Feature' AND choose_count=2 AND level IN (16,18)"""
    )


def import_spells(conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], commit: str) -> dict[str, str]:
    raw_to_spell: dict[str, str] = {}
    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        for spell in [e for e in root.findall("element") if e.get("type") == "Spell"]:
            name = core.normalize_apostrophes(spell.get("name", ""))
            spell_id = core.find_existing_spell_id(conn, name) or core.slugify(name)
            setters = {node.get("name", ""): core.clean(node.text) for node in spell.findall("./setters/set")}
            level = int(setters.get("level", "0") or 0)
            components, material = core.parse_components(setters)
            description, higher = core.split_higher_levels(spell.find("description"))
            attack_type = "ranged" if re.search(r"ranged spell attack", description, re.I) else "melee" if re.search(r"melee spell attack", description, re.I) else None
            existing = conn.execute("SELECT source,name_zh,desc_zh FROM spells WHERE id=?", (spell_id,)).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO spells (
                        id,index_key,source,name_en,name_zh,level,school_id,casting_time,range,
                        components,material,duration,concentration,ritual,attack_type,damage_json,
                        heal_at_slot_level_json,desc_en,desc_zh,higher_level_en,higher_level_zh,
                        area_of_effect_json,dc_json,url
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """,
                    (spell_id, spell_id, pack.code, name, None, level,
                     core.SCHOOL_IDS.get(setters.get("school", "").lower()), setters.get("time", "1 action"),
                     setters.get("range", "Self"), core.json_text(components), material,
                     setters.get("duration", "Instantaneous"), int(setters.get("isConcentration", "false").lower() == "true"),
                     int(setters.get("isRitual", "false").lower() == "true"), attack_type,
                     core.infer_damage(description, level, []), None, description, None, higher, None,
                     core.infer_area(description), core.infer_dc(description), f"community://aurora/{loc}#{spell.get('id')}"),
                )
            raw_id = spell.get("id", "")
            if raw_id:
                raw_to_spell[raw_id] = spell_id
            supports = [value.strip() for value in core.clean(spell.findtext("supports")).split(",") if value.strip()]
            for support in supports:
                class_id = SPELL_CLASS_NAMES.get(support)
                if not class_id or not conn.execute("SELECT 1 FROM classes WHERE id=?", (class_id,)).fetchone():
                    continue
                conn.execute("INSERT OR IGNORE INTO spell_classes(spell_id,class_id) VALUES (?,?)", (spell_id, class_id))
                conn.execute(
                    """INSERT OR REPLACE INTO spell_lists
                       (spell_id,owner_type,owner_id,access_type,always_prepared,source_document_id,source_locator)
                       VALUES (?,?,?,?,?,?,?)""",
                    (spell_id, "class", class_id, "class_list", 0, pack.document_id, loc),
                )
            add_provenance(conn, "spell", spell_id, pack, loc, commit)
    return raw_to_spell


def import_subclasses(
    conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], by_id: dict[str, ET.Element],
    commit: str,
) -> tuple[dict[str, str], dict[str, str], list[tuple[str, str, str, int]]]:
    raw_to_subclass: dict[str, str] = {}
    raw_to_feature: dict[str, str] = {}
    choices: list[tuple[str, str, str, int]] = []
    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        for archetype in [e for e in root.findall("element") if e.get("type") == "Archetype"]:
            class_id = class_id_from_archetype(archetype)
            if not class_id:
                continue
            name = canonical_entity_name(pack, archetype)
            sid = subclass_id(name)
            if conn.execute("SELECT 1 FROM subclasses WHERE id=?", (sid,)).fetchone():
                sid = f"{pack.code}-{sid}"
            unlock = CLASS_UNLOCK_LEVEL[class_id]
            conn.execute(
                """
                INSERT INTO subclasses(id,index_key,class_id,source,name_en,name_zh,description_en,description_zh,unlock_level,url)
                VALUES (?,?,?,?,?,?,?,?,?,?)
                """,
                (sid, sid, class_id, pack.code, name, SUBCLASS_ZH.get(name),
                 core.element_text(archetype.find("description")), None, unlock,
                 f"community://aurora/{loc}#{archetype.get('id')}"),
            )
            raw_to_subclass[archetype.get("id", "")] = sid
            add_provenance(conn, "subclass", sid, pack, loc, commit)
            rules = archetype.find("rules")
            choices.extend(process_rules(conn, "subclass", sid, rules, unlock, pack, loc))
            direct_ids = {g.get("id", "") for g in ([] if rules is None else rules.findall("grant")) if g.get("type") == "Archetype Feature"}
            for grant in ([] if rules is None else rules.findall("grant")):
                if grant.get("type") != "Archetype Feature":
                    continue
                raw_id = grant.get("id", "")
                feature = by_id.get(raw_id)
                if feature is None:
                    continue
                # A few Aurora archetypes encode their first feature as level 1
                # even though the owning class does not unlock its subclass
                # until level 3. Never surface a subclass feature before unlock.
                level = max(unlock, int(grant.get("level", unlock) or unlock))
                fid = f"{sid}--{core.slugify(feature.get('name', raw_id))}--lvl{level}"
                raw_to_feature[raw_id] = fid
                upsert_feature(conn, fid, class_id, sid, feature, level, pack, loc)
                core.add_grant(conn, "subclass", sid, "class_feature", fid, level, dict(grant.attrib), pack.document_id, loc)
                choices.extend(process_rules(conn, "class_feature", fid, feature.find("rules"), level, pack, loc))
                add_provenance(conn, "class_feature", fid, pack, loc, commit)
            # Non-direct archetype features are choices (maneuvers, runes, ancestries...).
            for option in [e for e in root.findall("element") if e.get("type") == "Archetype Feature" and e.get("id", "") not in direct_ids and core.clean(e.findtext("supports"))]:
                option_supports = {s.strip().lower() for s in core.clean(option.findtext("supports")).split(",") if s.strip()}
                matched = [c for c in choices if c[0].startswith(f"choice--") and {s.strip().lower() for s in c[2].split(",") if s.strip()}.issubset(option_supports)]
                if not matched:
                    continue
                level = min(c[3] for c in matched)
                fid = f"{sid}--option--{core.slugify(option.get('name', 'option'))}"
                raw_to_feature[option.get("id", "")] = fid
                upsert_feature(conn, fid, class_id, sid, option, level, pack, loc, "subclass_option", 1)
                process_rules(conn, "class_feature", fid, option.find("rules"), level, pack, loc)
                for choice_id, _, _, _ in matched:
                    conn.execute(
                        """INSERT OR REPLACE INTO feature_choice_options
                           (choice_id,option_type,option_id,name_en,name_zh,sort_order,metadata_json)
                           VALUES (?,?,?,?,?,?,?)""",
                        (choice_id, "class_feature", fid, option.get("name"), None, 0,
                         core.json_text({"source": pack.code, "supports": sorted(option_supports)})),
                    )
    return raw_to_subclass, raw_to_feature, choices


def ability_profile(pack: Pack, element: ET.Element) -> tuple[list[dict[str, Any]], int]:
    rules = element.find("rules")
    numeric = core.ability_bonuses_from_rules(rules)
    if numeric:
        return numeric, 0
    if element.get("name") == "Custom Lineage":
        return [{"ability": "str", "bonus": 2}], 1
    if pack.code in {"motm2022", "ftod2021"}:
        return [{"ability": "str", "bonus": 2}, {"ability": "dex", "bonus": 1}], 1
    return [], 0


def fixed_language_ids(conn: sqlite3.Connection, rules: ET.Element | None) -> list[str]:
    if rules is None:
        return []
    result: list[str] = []
    languages = conn.execute("SELECT id,name_en FROM languages").fetchall()
    for grant in rules.findall("grant"):
        if grant.get("type") != "Language":
            continue
        raw_id = grant.get("id", "")
        language_aliases = {
            "ID_MM_LANGUAGE_AQUAN": "aquan",
            "ID_MM_LANGUAGE_AURAN": "auran",
        }
        if raw_id in language_aliases:
            result.append(language_aliases[raw_id])
            continue
        suffix = normalized(raw_id.replace("ID_LANGUAGE_", ""))
        match = next((row[0] for row in languages if suffix in {normalized(row[0]), normalized(row[1])}), None)
        if match:
            result.append(match)
    return result


def existing_race_trait_id(conn: sqlite3.Connection, raw_id: str) -> str | None:
    """Resolve a PHB trait referenced by a reprinted expansion race."""
    prefix = "ID_RACIAL_TRAIT_"
    if not raw_id.startswith(prefix):
        return None
    expected_id = core.slugify(raw_id[len(prefix):])
    row = conn.execute("SELECT id FROM race_traits WHERE id=?", (expected_id,)).fetchone()
    if row:
        return row[0]
    expected_name = normalized(raw_id[len(prefix):])
    matches = [
        row[0]
        for row in conn.execute(
            """SELECT id,name_en FROM race_traits
               ORDER BY CASE source WHEN 'phb2014' THEN 0 ELSE 1 END, id"""
        )
        if normalized(row[1]) == expected_name
    ]
    return matches[0] if matches else None


def import_races(
    conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], by_id: dict[str, ET.Element], commit: str,
) -> dict[str, str]:
    raw_to_owner: dict[str, str] = {}
    race_name_map: dict[tuple[str, str], str] = {}
    owners: list[tuple[Pack, str, ET.Element]] = []
    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        owners.extend((pack, loc, e) for e in root.findall("element") if e.get("type") in {"Race", "Sub Race"})
    for pack, loc, element in [entry for entry in owners if entry[2].get("type") == "Race"]:
        name = canonical_entity_name(pack, element)
        rid = f"{pack.code}-{core.slugify(name)}"
        rules = element.find("rules")
        bonuses, customizable = ability_profile(pack, element)
        speed = 30
        for stat in ([] if rules is None else rules.findall("stat")):
            if stat.get("name") == "innate speed" and str(stat.get("value", "")).isdigit():
                speed = int(stat.get("value", "30"))
        size = "Small" if rules is not None and any("SIZE_SMALL" in g.get("id", "") for g in rules.findall("grant")) else "Medium"
        conn.execute(
            """
            INSERT INTO races (
                id,index_key,source,name_en,name_zh,speed,size,description_en,description_zh,
                ability_bonuses_json,languages_json,traits_json,subraces_json,is_customizable,url
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (rid, rid, pack.code, name, RACE_ZH.get(name), speed, size,
             core.element_text(element.find("description")), None, core.json_text(bonuses),
             core.json_text(fixed_language_ids(conn, rules)), "[]", "[]", customizable,
             f"community://aurora/{loc}#{element.get('id')}"),
        )
        raw_to_owner[element.get("id", "")] = rid
        race_name_map[(pack.code, normalized(name))] = rid
        if pack.code == "motm2022" and name == "Genasi":
            race_name_map[(pack.code, normalized("MOTM Genasi"))] = rid
        add_provenance(conn, "race", rid, pack, loc, commit)
    for pack, loc, element in [entry for entry in owners if entry[2].get("type") == "Sub Race"]:
        name = canonical_entity_name(pack, element)
        support = core.clean(element.findtext("supports"))
        parent = race_name_map.get((pack.code, normalized(support)))
        if parent is None:
            row = conn.execute("SELECT id FROM races WHERE lower(name_en)=lower(?) ORDER BY CASE source WHEN 'phb2014' THEN 0 ELSE 1 END LIMIT 1", (support,)).fetchone()
            parent = row[0] if row else None
        if parent is None:
            continue
        sid = f"{pack.code}-{core.slugify(name)}"
        rules = element.find("rules")
        bonuses, _ = ability_profile(pack, element)
        conn.execute(
            """INSERT INTO subraces
               (id,index_key,race_id,source,name_en,name_zh,description_en,description_zh,ability_bonuses_json,traits_json,url)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (sid, sid, parent, pack.code, name, RACE_ZH.get(name), core.element_text(element.find("description")),
             None, core.json_text(bonuses), "[]", f"community://aurora/{loc}#{element.get('id')}"),
        )
        raw_to_owner[element.get("id", "")] = sid
        add_provenance(conn, "subrace", sid, pack, loc, commit)
    # Traits and owner-level choices/grants.
    for pack, loc, element in owners:
        owner_id = raw_to_owner.get(element.get("id", ""))
        if not owner_id:
            continue
        owner_type = "race" if element.get("type") == "Race" else "subrace"
        rules = element.find("rules")
        trait_ids: list[str] = []
        for grant in ([] if rules is None else rules.findall("grant")):
            if grant.get("type") != "Racial Trait":
                continue
            raw_trait_id = grant.get("id", "")
            trait_element = by_id.get(raw_trait_id)
            if trait_element is None:
                inherited_trait_id = existing_race_trait_id(conn, raw_trait_id)
                if inherited_trait_id:
                    raw_to_owner[raw_trait_id] = inherited_trait_id
                    conn.execute(
                        """INSERT OR REPLACE INTO race_trait_links
                           (trait_id,race_id,subrace_id,inherited,display_order,source_document_id)
                           VALUES (?,?,?,?,?,?)""",
                        (
                            inherited_trait_id,
                            owner_id if owner_type == "race" else None,
                            owner_id if owner_type == "subrace" else None,
                            1,
                            len(trait_ids),
                            pack.document_id,
                        ),
                    )
                    trait_ids.append(inherited_trait_id)
                continue
            tid = f"{pack.code}-{core.slugify(trait_element.get('name', grant.get('id', 'trait')))}"
            raw_to_owner[trait_element.get("id", "")] = tid
            if not conn.execute("SELECT 1 FROM race_traits WHERE id=?", (tid,)).fetchone():
                conn.execute(
                    """INSERT INTO race_traits
                       (id,index_key,source,name_en,name_zh,description_en,description_zh,race_id,subrace_id,level_req,is_optional,choice_json,url)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (tid, tid, pack.code, trait_element.get("name", tid), None,
                     core.element_text(trait_element.find("description")), None,
                     owner_id if owner_type == "race" else None, owner_id if owner_type == "subrace" else None,
                     int(grant.get("level", "0") or 0), 0, None, f"community://aurora/{loc}#{trait_element.get('id')}"),
                )
                process_rules(conn, "race_trait", tid, trait_element.find("rules"), int(grant.get("level", "0") or 0), pack, loc)
                add_provenance(conn, "race_trait", tid, pack, loc, commit)
            conn.execute(
                """INSERT OR REPLACE INTO race_trait_links
                   (trait_id,race_id,subrace_id,inherited,display_order,source_document_id)
                   VALUES (?,?,?,?,?,?)""",
                (tid, owner_id if owner_type == "race" else None, owner_id if owner_type == "subrace" else None,
                 0, len(trait_ids), pack.document_id),
            )
            trait_ids.append(tid)
        process_rules(conn, owner_type, owner_id, rules, 0, pack, loc)
        table = "races" if owner_type == "race" else "subraces"
        conn.execute(f"UPDATE {table} SET traits_json=? WHERE id=?", (core.json_text(trait_ids), owner_id))

    pack_by_document = {pack.document_id: pack for pack in PACKS}
    while True:
        added = False
        pending = conn.execute(
            """SELECT DISTINCT granted_id,source_document_id,source_locator,owner_type,owner_id
               FROM feature_grants
               WHERE granted_type='Racial Trait'
                 AND source_document_id IN (%s)""" % ",".join("?" for _ in PACKS),
            [pack.document_id for pack in PACKS],
        ).fetchall()
        for raw_id, document_id, source_locator, grant_owner_type, grant_owner_id in pending:
            if raw_id in raw_to_owner:
                continue
            trait_element = by_id.get(raw_id)
            pack = pack_by_document.get(document_id)
            if trait_element is None or pack is None:
                continue
            tid = f"{pack.code}-{core.slugify(trait_element.get('name', raw_id))}"
            if not conn.execute("SELECT 1 FROM race_traits WHERE id=?", (tid,)).fetchone():
                race_id = grant_owner_id if grant_owner_type == "race" else None
                subrace_id = grant_owner_id if grant_owner_type == "subrace" else None
                if grant_owner_type == "race_trait":
                    parent_owner = conn.execute(
                        "SELECT race_id,subrace_id FROM race_traits WHERE id=?",
                        (grant_owner_id,),
                    ).fetchone()
                    if parent_owner:
                        race_id, subrace_id = parent_owner
                if race_id is None and subrace_id is None:
                    continue
                conn.execute(
                    """INSERT INTO race_traits
                       (id,index_key,source,name_en,name_zh,description_en,description_zh,
                        race_id,subrace_id,level_req,is_optional,choice_json,url)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (tid, tid, pack.code, trait_element.get("name", tid), None,
                     core.element_text(trait_element.find("description")), None,
                     race_id, subrace_id, 0, 1, None,
                     f"community://aurora/{source_locator or ''}#{raw_id}"),
                )
                process_rules(
                    conn, "race_trait", tid, trait_element.find("rules"), 0,
                    pack, source_locator or "", 
                )
                add_provenance(conn, "race_trait", tid, pack, source_locator or "", commit)
            raw_to_owner[raw_id] = tid
            added = True
        if not added:
            break
    for race_id, in conn.execute("SELECT id FROM races"):
        subrace_ids = [row[0] for row in conn.execute("SELECT id FROM subraces WHERE race_id=? ORDER BY source,name_en", (race_id,))]
        conn.execute("UPDATE races SET subraces_json=? WHERE id=?", (core.json_text(subrace_ids), race_id))
    return raw_to_owner


def normalize_expansion_grants(
    conn: sqlite3.Connection,
    raw_features: dict[str, str],
    raw_race_entities: dict[str, str],
    raw_spells: dict[str, str],
) -> None:
    def remap(granted_type: str, mapping: dict[str, str], normalized_type: str | None = None) -> None:
        for raw_id, stable_id in mapping.items():
            if not raw_id:
                continue
            if normalized_type is None:
                conn.execute(
                    "UPDATE OR IGNORE feature_grants SET granted_id=? WHERE granted_type=? AND granted_id=?",
                    (stable_id, granted_type, raw_id),
                )
            else:
                conn.execute(
                    """UPDATE OR IGNORE feature_grants
                       SET granted_type=?,granted_id=?
                       WHERE granted_type=? AND granted_id=?""",
                    (normalized_type, stable_id, granted_type, raw_id),
                )
                conn.execute(
                    "DELETE FROM feature_grants WHERE granted_type=? AND granted_id=?",
                    (granted_type, raw_id),
                )

    remap("Class Feature", raw_features, "class_feature")
    remap("Racial Trait", raw_race_entities)
    remap("Spell", raw_spells)
    # Some nested class-feature grants are already written with their stable ID
    # before the complete raw-ID map is available. Normalize those relations too.
    conn.execute(
        """UPDATE OR IGNORE feature_grants
           SET granted_type='class_feature'
           WHERE granted_type='Class Feature'
             AND granted_id IN (SELECT id FROM class_features)"""
    )
    conn.execute(
        """DELETE FROM feature_grants
           WHERE granted_type='Class Feature'
             AND granted_id IN (SELECT id FROM class_features)"""
    )
    for raw_id, in conn.execute(
        "SELECT DISTINCT granted_id FROM feature_grants WHERE granted_type='Spell'"
    ).fetchall():
        stable_id = resolve_spell_ref(conn, raw_id, raw_spells, {})
        if stable_id:
            conn.execute(
                "UPDATE OR IGNORE feature_grants SET granted_id=? WHERE granted_type='Spell' AND granted_id=?",
                (stable_id, raw_id),
            )
    for raw_id, stable_id in {
        "ID_LANGUAGE_GITH": "gith",
        "ID_MM_LANGUAGE_AQUAN": "aquan",
        "ID_MM_LANGUAGE_AURAN": "auran",
    }.items():
        conn.execute(
            "UPDATE OR IGNORE feature_grants SET granted_id=? WHERE granted_type='Language' AND granted_id=?",
            (stable_id, raw_id),
        )
    # Aurora uses these grant types as activation/capability markers. Their
    # playable choices and rules have already been materialized separately.
    conn.execute(
        """UPDATE feature_grants
           SET granted_type='Grants'
           WHERE source_document_id IN (%s)
             AND granted_type IN ('Feat Feature', 'Background Feature', 'Feat')"""
        % ",".join("?" for _ in PACKS),
        [pack.document_id for pack in PACKS],
    )
    conn.execute(
        """UPDATE feature_grants
           SET granted_type='Grants'
           WHERE source_document_id IN (%s)
             AND granted_type='Racial Trait'
             AND granted_id LIKE 'ID_INTERNAL_RACIAL_TRAIT_%%'"""
        % ",".join("?" for _ in PACKS),
        [pack.document_id for pack in PACKS],
    )
    conn.execute(
        """DELETE FROM feature_grants
           WHERE granted_type='Proficiency'
             AND source_document_id IN (%s)
             AND (
                 granted_id LIKE 'ID_PROFICIENCY_SAVINGTHROW_%%'
                 OR granted_id='ID_WOTC_DMG_PROFICIENCY_WEAPON_FIREARMS'
                 OR granted_id LIKE 'ID_WOTC_DMG_PROFICIENCY_WEAPON_%%'
             )""" % ",".join("?" for _ in PACKS),
        [pack.document_id for pack in PACKS],
    )


def import_feats(conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], commit: str) -> dict[str, str]:
    raw_to_feat: dict[str, str] = {}
    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        for feat in [e for e in root.findall("element") if e.get("type") == "Feat"]:
            name = canonical_entity_name(pack, feat)
            fid = core.slugify(name)
            if conn.execute("SELECT 1 FROM feats WHERE id=?", (fid,)).fetchone():
                fid = f"{pack.code}-{fid}"
            conn.execute(
                """INSERT INTO feats
                   (id,index_key,source,name_en,name_zh,prerequisite_en,prerequisite_zh,description_en,description_zh,ability_increase_json,url)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                (fid, fid, pack.code, name, FEAT_ZH.get(name),
                 "Deep Gnome" if pack.code == "mtof2018" and name == "Svirfneblin Magic" else core.clean(feat.findtext("prerequisite")), None,
                 core.element_text(feat.find("description")), None, None, f"community://aurora/{loc}#{feat.get('id')}"),
            )
            raw_to_feat[feat.get("id", "")] = fid
            process_rules(conn, "feat", fid, feat.find("rules"), 0, pack, loc)
            add_provenance(conn, "feat", fid, pack, loc, commit)
        # Materialize Feat Feature choices so ASI/source-specific subchoices are visible.
        options = [e for e in root.findall("element") if e.get("type") == "Feat Feature" and core.clean(e.findtext("supports"))]
        for choice in conn.execute("SELECT id,owner_id,option_filter_json FROM feature_choices WHERE source_document_id=? AND owner_type='feat'", (pack.document_id,)).fetchall():
            supports = json.loads(choice[2] or "{}").get("supports", "")
            support_tokens = {token.strip().lower() for token in re.split(r"[,|]", supports) if token.strip()}
            for order, option in enumerate(options):
                option_supports = {token.strip().lower() for token in core.clean(option.findtext("supports")).split(",") if token.strip()}
                explicit = option.get("id", "") in supports.split("|")
                if not explicit and support_tokens and not support_tokens.issubset(option_supports):
                    continue
                ability = core.ABILITY_NAMES.get(option.get("name", "").lower())
                option_type = "ability_score" if ability else "feat_feature"
                option_id = ability or f"{pack.code}-{core.slugify(option.get('name', 'option'))}"
                conn.execute(
                    """INSERT OR REPLACE INTO feature_choice_options
                       (choice_id,option_type,option_id,name_en,name_zh,sort_order,is_default,metadata_json)
                       VALUES (?,?,?,?,?,?,?,?)""",
                    (choice[0], option_type, option_id, option.get("name"), None, order, 0,
                     core.json_text({"source": pack.code, "requirements": option.get("requirements", "")})),
                )
                process_rules(conn, "feat_feature", option_id, option.find("rules"), 0, pack, loc)
    return raw_to_feat


def import_backgrounds(conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], by_id: dict[str, ET.Element], commit: str) -> None:
    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        for bg in [e for e in root.findall("element") if e.get("type") == "Background"]:
            name = bg.get("name", "")
            bid = f"{pack.code}-{core.slugify(name)}"
            rules = bg.find("rules")
            skills = []
            feature = None
            for grant in ([] if rules is None else rules.findall("grant")):
                raw_id = grant.get("id", "")
                if grant.get("type") == "Proficiency" and "_SKILL_" in raw_id:
                    skills.append(core.slugify(raw_id.split("_SKILL_", 1)[1]).replace("sleightofhand", "sleight-of-hand"))
                elif grant.get("type") == "Background Feature":
                    feature = by_id.get(raw_id)
            language_count = len([] if rules is None else [s for s in rules.findall("select") if s.get("type") == "Language"])
            conn.execute(
                """INSERT INTO backgrounds (
                    id,index_key,source,name_en,name_zh,description_en,description_zh,skill_prof_json,
                    tool_prof_desc_en,tool_prof_desc_zh,language_count,equipment_json,feature_name_en,
                    feature_name_zh,feature_desc_en,feature_desc_zh,personality_traits_json,ideals_json,bonds_json,flaws_json,url
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (bid, bid, pack.code, name, "巨人弃儿" if name == "Giant Foundling" else "符文雕刻者" if name == "Rune Carver" else None,
                 core.element_text(bg.find("description")), None, core.json_text(skills), "", None, language_count, "[]",
                 feature.get("name") if feature is not None else None, None,
                 core.element_text(feature.find("description")) if feature is not None else None, None,
                 "[]", "[]", "[]", "[]", f"community://aurora/{loc}#{bg.get('id')}"),
            )
            process_rules(conn, "background", bid, rules, 0, pack, loc)
            if feature is not None:
                process_rules(conn, "background", bid, feature.find("rules"), 0, pack, loc)
            add_provenance(conn, "background", bid, pack, loc, commit)


def materialize_swords_styles(conn: sqlite3.Connection) -> None:
    """The Swords select uses an OR of two raw core IDs, not a support group."""
    choice_id = "choice--class-feature--swords-fighting-style-lvl3--3--1"
    if not conn.execute("SELECT 1 FROM feature_choices WHERE id=?", (choice_id,)).fetchone():
        return
    conn.execute("UPDATE feature_choices SET name_zh=? WHERE id=?", ("战斗风格（剑舞学院）", choice_id))
    for order, option_id in enumerate(("fighter-fighting-style-dueling", "fighter-fighting-style-two-weapon-fighting")):
        row = conn.execute("SELECT name_en,name_zh FROM class_features WHERE id=?", (option_id,)).fetchone()
        if row:
            conn.execute("""INSERT OR REPLACE INTO feature_choice_options
                (choice_id,option_type,option_id,name_en,name_zh,sort_order,metadata_json)
                VALUES (?,?,?,?,?,?,?)""", (choice_id, "class_feature", option_id, row[0], row[1], order,
                core.json_text({"source": "installed", "group": "fighting-style", "min_level": 3})))


def import_class_options(
    conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], commit: str,
) -> dict[str, str]:
    raw_to_feature: dict[str, str] = {}
    pending_group_options: list[tuple[str, str, str, int, str, Pack, str]] = []
    class_names = {
        "barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin",
        "ranger", "rogue", "sorcerer", "warlock", "wizard", "artificer",
    }

    def requirement_class_level(text: str) -> tuple[str | None, int | None]:
        match = re.search(r"\[level(?::([a-z]+))?:(\d+)\]|\[level:(\d+)\]", text, re.I)
        if not match:
            return None, None
        return (match.group(1).lower() if match.group(1) else None,
                int(match.group(2) or match.group(3)))

    def positive_supports(value: str) -> set[str]:
        return {
            token.strip().lower()
            for token in value.split(",")
            if token.strip() and not token.strip().startswith("!")
        }

    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        filename = path.name
        optional_activations: dict[str, tuple[str | None, int, str]] = {}
        if filename == "optional-class-features.xml":
            for item in [e for e in root.findall("element") if e.get("type") == "Item"]:
                item_match = re.match(
                    r"(Barbarian|Bard|Cleric|Druid|Fighter|Monk|Paladin|Ranger|Rogue|Sorcerer|Warlock|Wizard)(?:,\s*LV(\d+))?",
                    item.get("name", ""), re.I,
                )
                item_class = item_match.group(1).lower() if item_match else None
                item_level = int(item_match.group(2)) if item_match and item_match.group(2) else 1
                for grant in item.findall("./rules/grant"):
                    if grant.get("type") != "Class Feature" or not grant.get("id"):
                        continue
                    requirements = grant.get("requirements", "")
                    req_class, req_level = requirement_class_level(requirements)
                    optional_activations[grant.get("id", "")] = (
                        req_class or item_class,
                        req_level or item_level,
                        requirements,
                    )
        for element in [e for e in root.findall("element") if e.get("type") == "Class Feature"]:
            supports = core.clean(element.findtext("supports"))
            is_invocation = "Eldritch Invocation" in supports
            is_optional_file = filename == "optional-class-features.xml"
            is_infusion = filename == "artificer-infusions.xml" and bool(supports)
            if not is_invocation and not is_optional_file and not is_infusion:
                continue
            raw_id = element.get("id", "")
            activation = optional_activations.get(raw_id)
            req = core.clean(element.findtext("requirements")) or element.get("requirements", "")
            req_class, req_level = requirement_class_level(req)
            class_id = "warlock" if is_invocation else "artificer" if is_infusion else None
            level = 2 if is_invocation or is_infusion else 1
            if activation:
                class_id = activation[0] or class_id
                level = activation[1]
                req = req or activation[2]
            if req_class:
                class_id = class_id or req_class
            if req_level:
                level = req_level
            raw_class = re.search(
                r"_CLASS_FEATURE_(BARBARIAN|BARD|CLERIC|DRUID|FIGHTER|MONK|PALADIN|RANGER|ROGUE|SORCERER|WARLOCK|WIZARD|ARTIFICER)_",
                raw_id,
            )
            if class_id is None and raw_class:
                class_id = raw_class.group(1).lower()
            if class_id is None and "_CLASS_FEATURE_FIGHTING_STYLE_" in raw_id:
                class_id = "fighter"
            if class_id is None:
                name_match = re.match(
                    r"(Barbarian|Bard|Cleric|Druid|Fighter|Monk|Paladin|Ranger|Rogue|Sorcerer|Warlock|Wizard)(?:\b|,)",
                    element.get("name", ""),
                )
                class_id = name_match.group(1).lower() if name_match else None
            if class_id is None:
                class_id = next(
                    (
                        token.strip().lower()
                        for token in supports.split(",")
                        if token.strip().lower() in class_names
                    ),
                    None,
                )
            if class_id is None or not conn.execute("SELECT 1 FROM classes WHERE id=?", (class_id,)).fetchone():
                continue
            suffix = raw_id.split("_CLASS_FEATURE_", 1)[-1] if raw_id else element.get("name", "feature")
            fid = f"{pack.code}--{core.slugify(suffix)}"
            raw_to_feature[raw_id] = fid
            is_direct_optional = activation is not None
            upsert_feature(
                conn, fid, class_id, None, element, level, pack, loc,
                "class_option", 1 if is_direct_optional else 0,
            )
            if is_invocation:
                conn.execute(
                    "UPDATE class_features SET name_en=? WHERE id=?",
                    (f"Eldritch Invocation: {element.get('name', '')}", fid),
                )
            elif "Fighting Style" in supports:
                conn.execute(
                    "UPDATE class_features SET name_en=? WHERE id=?",
                    (f"Fighting Style: {element.get('name', '')}", fid),
                )
            elif "Metamagic" in supports:
                conn.execute(
                    "UPDATE class_features SET name_en=? WHERE id=?",
                    (f"Metamagic: {element.get('name', '')}", fid),
                )
            elif is_infusion:
                conn.execute(
                    "UPDATE class_features SET name_en=? WHERE id=?",
                    (f"Artificer Infusion: {element.get('name', '')}", fid),
                )
            process_rules(conn, "class_feature", fid, element.find("rules"), level, pack, loc)
            add_provenance(conn, "class_feature", fid, pack, loc, commit)
            if supports:
                pending_group_options.append((fid, element.get("name", ""), supports, level, req, pack, loc))
            if is_direct_optional:
                choice_id = f"choice--optional--{fid}"
                conn.execute(
                    """INSERT OR REPLACE INTO feature_choices
                       (id,owner_type,owner_id,name_en,name_zh,choice_type,level,choose_count,replace_count,
                        option_filter_json,condition_json,source_document_id,source_locator)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (choice_id, "class_feature", fid, f"Optional: {element.get('name')}", None, "Class Feature", level,
                     1, 0, core.json_text({"optional_feature": True}), core.json_text({"optional": "true"}), pack.document_id, loc),
                )
                conn.execute(
                    """INSERT OR REPLACE INTO feature_choice_options
                       (choice_id,option_type,option_id,name_en,name_zh,sort_order,metadata_json)
                       VALUES (?,?,?,?,?,?,?)""",
                    (choice_id, "class_feature", fid, element.get("name"), None, 0, core.json_text({"source": pack.code, "min_level": level})),
                )

    choice_rows = conn.execute(
        "SELECT id,owner_id,level,option_filter_json FROM feature_choices WHERE choice_type='Class Feature'"
    ).fetchall()
    for fid, name, supports, level, req, pack, loc in pending_group_options:
        option_supports = positive_supports(supports)
        option_group = (
            "eldritch-invocation" if "eldritch invocation" in option_supports
            else "fighting-style" if "fighting style" in option_supports
            else "metamagic" if "metamagic" in option_supports
            else None
        )
        option_classes = option_supports.intersection(class_names)
        for choice_id, owner_id, choice_level, filter_json in choice_rows:
            try:
                filter_data = json.loads(filter_json or "{}")
            except json.JSONDecodeError:
                continue
            required_supports = positive_supports(str(filter_data.get("supports", "")))
            group_match = option_group is not None and filter_data.get("group") == option_group
            supports_match = bool(required_supports) and required_supports.issubset(option_supports)
            if not group_match and not supports_match:
                continue
            if group_match and option_classes:
                owner_row = conn.execute(
                    "SELECT class_id FROM class_features WHERE id=?",
                    (owner_id,),
                ).fetchone()
                owner_class = owner_row[0] if owner_row else None
                if owner_class and owner_class not in option_classes:
                    continue
            if choice_level < level:
                continue
            conn.execute(
                """INSERT OR REPLACE INTO feature_choice_options
                   (choice_id,option_type,option_id,name_en,name_zh,sort_order,metadata_json)
                   VALUES (?,?,?,?,?,?,?)""",
                (choice_id, "class_feature", fid, name, None, 0,
                 core.json_text({
                     "source": pack.code,
                     "min_level": level,
                     "requirements": req,
                     "supports": sorted(option_supports),
                 })),
            )

    group_defaults = {
        "fighting-style": ("Fighting Style:%", "fighter"),
        "metamagic": ("Metamagic:%", "sorcerer"),
        "eldritch-invocation": ("Eldritch Invocation:%", "warlock"),
    }
    for choice_id, owner_id, choice_level, filter_json in choice_rows:
        try:
            filter_data = json.loads(filter_json or "{}")
        except json.JSONDecodeError:
            continue
        required_supports = positive_supports(str(filter_data.get("supports", "")))
        group = filter_data.get("group")
        if group is None:
            group = (
                "fighting-style" if "fighting style" in required_supports
                else "metamagic" if "metamagic" in required_supports
                else "eldritch-invocation" if "eldritch invocation" in required_supports
                else None
            )
        if group not in group_defaults:
            continue
        name_pattern, default_class = group_defaults[group]
        target_class = next((token for token in required_supports if token in class_names), None)
        if target_class is None:
            owner_row = conn.execute(
                "SELECT class_id FROM class_features WHERE id=?",
                (owner_id,),
            ).fetchone()
            target_class = owner_row[0] if owner_row else default_class
        for option_id, name_en, name_zh, min_level in conn.execute(
            """SELECT id,name_en,name_zh,level FROM class_features
               WHERE class_id=? AND name_en LIKE ? AND level<=?
               ORDER BY name_en""",
            (target_class, name_pattern, choice_level),
        ):
            conn.execute(
                """INSERT OR IGNORE INTO feature_choice_options
                   (choice_id,option_type,option_id,name_en,name_zh,sort_order,metadata_json)
                   VALUES (?,?,?,?,?,?,?)""",
                (choice_id, "class_feature", option_id, name_en, name_zh, 0,
                 core.json_text({"source": "installed", "group": group, "min_level": min_level})),
            )

    materialize_swords_styles(conn)

    for raw_id, fid in raw_to_feature.items():
        if not raw_id:
            continue
        conn.execute(
            "UPDATE OR IGNORE feature_grants SET granted_id=? WHERE granted_type='Class Feature' AND granted_id=?",
            (fid, raw_id),
        )
        conn.execute(
            "DELETE FROM feature_grants WHERE granted_type='Class Feature' AND granted_id=?",
            (raw_id,),
        )
    return raw_to_feature


def resolve_spell_ref(conn: sqlite3.Connection, raw_id: str, raw_to_spell: dict[str, str], append_names: dict[str, str]) -> str | None:
    if raw_id in raw_to_spell:
        return raw_to_spell[raw_id]
    target = append_names.get(raw_id, "")
    if not target and "_SPELL_" in raw_id:
        target = raw_id.split("_SPELL_", 1)[1].replace("_", " ")
    key = normalized(target)
    matches = [row[0] for row in conn.execute("SELECT id,name_en,index_key FROM spells") if key and key in {normalized(row[0]), normalized(row[1]), normalized(row[2])}]
    return matches[0] if len(matches) == 1 else None


def import_artificer_phb_spell_list(
    conn: sqlite3.Connection, aurora: Path, raw_to_spell: dict[str, str],
) -> list[str]:
    """Backfill PHB spells whose current Aurora metadata includes Artificer."""
    path = aurora / "core" / "players-handbook" / "spells.xml"
    if not path.exists():
        return [f"缺少奇械师 PHB 法术表：{path}"]
    warnings: list[str] = []
    pack = next(pack for pack in PACKS if pack.code == "tcoe2020")
    loc = "core/players-handbook/spells.xml"
    root = ET.parse(path).getroot()
    for element in root.findall("element"):
        if element.get("type") != "Spell" or "Artificer" not in core.clean(element.findtext("supports")):
            continue
        raw_id = element.get("id", "")
        sid = resolve_spell_ref(conn, raw_id, raw_to_spell, {})
        if sid is None:
            warnings.append(f"无法解析奇械师 PHB 法术 {raw_id}")
            continue
        conn.execute("INSERT OR IGNORE INTO spell_classes(spell_id,class_id) VALUES (?,?)", (sid, "artificer"))
        conn.execute(
            """INSERT OR REPLACE INTO spell_lists
               (spell_id,owner_type,owner_id,access_type,always_prepared,source_document_id,source_locator)
               VALUES (?,?,?,?,?,?,?)""",
            (sid, "class", "artificer", "class_list", 0, pack.document_id, loc),
        )
    return warnings


def import_spell_extensions(
    conn: sqlite3.Connection, roots: list[tuple[Pack, Path, ET.Element]], raw_to_spell: dict[str, str],
    raw_to_subclass: dict[str, str], raw_to_feature: dict[str, str],
) -> list[str]:
    warnings: list[str] = []
    append_names: dict[str, str] = {}
    for _, _, root in roots:
        for node in root.findall("append"):
            raw_id = node.get("id", "")
            name = core.clean(node.findtext("supports"))
            if raw_id and name:
                append_names[raw_id] = name
    feature_owner: dict[str, tuple[str, str]] = {}
    for raw_id, fid in raw_to_feature.items():
        row = conn.execute("SELECT subclass_id,class_id FROM class_features WHERE id=?", (fid,)).fetchone()
        if row:
            feature_owner[raw_id] = ("subclass", row[0]) if row[0] else ("class", row[1])
    for pack, path, root in roots:
        loc = "/".join(path.parts[path.parts.index("supplements"):])
        for element in root.findall("element"):
            casting = element.find("spellcasting")
            if casting is None or casting.get("extend", "false").lower() != "true":
                continue
            owner = feature_owner.get(element.get("id", ""))
            if owner is None:
                class_id = SPELL_CLASS_NAMES.get(casting.get("name", ""))
                owner = ("class", class_id) if class_id else None
            if owner is None or owner[1] is None:
                continue
            for ref in casting.findall("extend"):
                raw_id = core.clean(ref.text)
                inherited_class = SPELL_CLASS_NAMES.get(raw_id)
                if inherited_class:
                    for spell_id, in conn.execute(
                        "SELECT spell_id FROM spell_classes WHERE class_id=?",
                        (inherited_class,),
                    ):
                        conn.execute(
                            """INSERT OR REPLACE INTO spell_lists
                               (spell_id,owner_type,owner_id,access_type,always_prepared,source_document_id,source_locator)
                               VALUES (?,?,?,?,?,?,?)""",
                            (spell_id, owner[0], owner[1], "expanded_list", 0, pack.document_id, loc),
                        )
                        if owner[0] == "subclass":
                            conn.execute(
                                "INSERT OR IGNORE INTO spell_subclasses(spell_id,subclass_id) VALUES (?,?)",
                                (spell_id, owner[1]),
                            )
                    continue
                sid = resolve_spell_ref(conn, raw_id, raw_to_spell, append_names)
                if sid is None:
                    warnings.append(f"无法解析扩展法术 {raw_id} ({loc})")
                    continue
                access = "expanded_list" if owner[0] == "subclass" else "class_list"
                conn.execute(
                    """INSERT OR REPLACE INTO spell_lists
                       (spell_id,owner_type,owner_id,access_type,always_prepared,source_document_id,source_locator)
                       VALUES (?,?,?,?,?,?,?)""",
                    (sid, owner[0], owner[1], access, 0, pack.document_id, loc),
                )
                if owner[0] == "subclass":
                    conn.execute("INSERT OR IGNORE INTO spell_subclasses(spell_id,subclass_id) VALUES (?,?)", (sid, owner[1]))
                else:
                    conn.execute("INSERT OR IGNORE INTO spell_classes(spell_id,class_id) VALUES (?,?)", (sid, owner[1]))
    return warnings


def validate(conn: sqlite3.Connection) -> tuple[dict[str, Any], list[str]]:
    counts: dict[str, Any] = {}
    for pack in PACKS:
        counts[pack.code] = {
            table: conn.execute(f"SELECT COUNT(*) FROM {table} WHERE source=?", (pack.code,)).fetchone()[0]
            for table in ("classes", "subclasses", "races", "subraces", "race_traits", "backgrounds", "feats", "spells", "class_features")
        }
    errors: list[str] = []
    minimum_counts = {
        "xgte2017": {"subclasses": 31, "feats": 15, "spells": 95},
        "tcoe2020": {"classes": 1, "subclasses": 30, "races": 1, "feats": 15, "spells": 21},
        "mtof2018": {"races": 1, "subraces": 16, "race_traits": 23, "feats": 1},
        "vgm2016": {"races": 13, "subraces": 3, "race_traits": 45},
        "motm2022": {"races": 30, "subraces": 4, "race_traits": 93},
        "ftod2021": {"subclasses": 2, "races": 3, "feats": 3, "spells": 7},
        "gotg2023": {"subclasses": 1, "backgrounds": 2, "feats": 8},
    }
    for source, expected_tables in minimum_counts.items():
        for table, expected in expected_tables.items():
            actual = counts[source][table]
            if actual < expected:
                errors.append(f"{source} 的 {table} 不完整：{actual}/{expected}")
    required = {
        "aberrant-mind": ("sorcerer", 6),
        "hexblade": ("warlock", 6),
        "mastermind": ("rogue", 5),
        "swashbuckler": ("rogue", 5),
        "storm-sorcery": ("sorcerer", 6),
    }
    for sid, (class_id, min_features) in required.items():
        row = conn.execute("SELECT class_id FROM subclasses WHERE id=?", (sid,)).fetchone()
        if not row or row[0] != class_id:
            errors.append(f"缺少关键子职业 {sid}")
            continue
        feature_count = conn.execute("SELECT COUNT(*) FROM class_features WHERE subclass_id=?", (sid,)).fetchone()[0]
        if feature_count < min_features:
            errors.append(f"{sid} 特性不完整：{feature_count}/{min_features}")
    for expected, query in (
        (7, "SELECT COUNT(*) FROM source_documents WHERE id LIKE 'community-aurora-%' AND id<>'community-aurora-phb2014'"),
        (1, "SELECT COUNT(*) FROM classes WHERE id='artificer'"),
    ):
        actual = conn.execute(query).fetchone()[0]
        if actual < expected:
            errors.append(f"覆盖校验失败：{query} -> {actual}，期望至少 {expected}")
    relationship_checks = (
        (
            10,
            "SELECT COUNT(*) FROM spell_lists WHERE owner_type='subclass' AND owner_id='hexblade'",
            "咒剑扩展法术",
        ),
        (
            11,
            """SELECT COUNT(*) FROM feature_choices
               WHERE owner_id IN (
                   SELECT id FROM class_features WHERE subclass_id='aberrant-mind'
               ) AND choice_type='Spell'""",
            "畸变心灵法术选择",
        ),
        (
            3,
            """SELECT COUNT(*) FROM feature_grants
               WHERE owner_id IN (
                   SELECT id FROM class_features
                   WHERE subclass_id='hexblade' AND name_en='Hex Warrior'
               ) AND granted_type='Proficiency'""",
            "咒剑战士熟练",
        ),
        (
            90,
            "SELECT COUNT(*) FROM spell_classes WHERE class_id='artificer'",
            "奇械师法术表",
        ),
        (
            30,
            """SELECT COUNT(DISTINCT option_id) FROM feature_choice_options
               WHERE choice_id IN (
                   SELECT id FROM feature_choices
                   WHERE owner_id IN (
                       SELECT id FROM class_features
                       WHERE class_id='artificer' AND name_en='Infuse Item'
                   )
               ) AND option_type='class_feature'""",
            "奇械师注法选项",
        ),
        (
            30,
            "SELECT COUNT(*) FROM feature_choices WHERE id LIKE 'choice--optional--tcoe2020--%'",
            "塔莎可选职业特性",
        ),
        (
            11,
            "SELECT COUNT(*) FROM feature_choice_options WHERE choice_id='choice--core--fighter-fighting-style--1'",
            "扩展战斗风格",
        ),
        (
            11,
            "SELECT COUNT(*) FROM feature_choice_options WHERE choice_id='choice--class-feature--additional-fighting-style--10--1'",
            "冠军额外战斗风格",
        ),
    )
    for expected, query, label in relationship_checks:
        actual = conn.execute(query).fetchone()[0]
        if actual < expected:
            errors.append(f"{label}不完整：{actual}/{expected}")
    infusion_schedule = conn.execute(
        """SELECT level,choose_count FROM feature_choices
           WHERE owner_id='artificer--infuse-item--lvl2'
             AND choice_type='Class Feature' AND name_en LIKE 'Artificer Infusion (Level %'
           ORDER BY level"""
    ).fetchall()
    if [tuple(row) for row in infusion_schedule] != [(2, 4), (6, 2), (10, 2), (14, 2), (18, 2)]:
        errors.append("奇械师已知注法学习等级／数量与职业表不一致")
    fk = conn.execute("PRAGMA foreign_key_check").fetchall()
    if fk:
        errors.append(f"外键错误：{len(fk)}")
    counts["totals"] = {
        table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in ("classes", "subclasses", "races", "subraces", "backgrounds", "feats", "spells", "class_features")
    }
    return counts, errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--aurora", type=Path, default=DEFAULT_AURORA)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--aurora-commit", default="unknown")
    parser.add_argument("--no-backup", action="store_true")
    args = parser.parse_args()
    missing = [str(pack_path(args.aurora, pack)) for pack in PACKS if not pack_path(args.aurora, pack).exists()]
    missing.extend(
        str(args.aurora / relative_path)
        for _, relative_path in REPRINT_FILES
        if not (args.aurora / relative_path).exists()
    )
    if missing or not args.db.exists():
        print("缺少输入：\n- " + "\n- ".join([*missing, *([] if args.db.exists() else [str(args.db)])]), file=sys.stderr)
        return 2
    backup = None
    if not args.no_backup:
        backup = args.db.with_name(f"{args.db.name}.backup-expansions-{datetime.now():%Y%m%d-%H%M%S}")
        shutil.copy2(args.db, backup)
    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    warnings: list[str] = []
    try:
        conn.executescript(EXTENSION_SCHEMA.read_text(encoding="utf-8"))
        conn.execute("BEGIN")
        source_documents(conn, args.aurora_commit)
        ensure_expansion_languages(conn)
        clear_previous(conn)
        by_id, _, roots = load_elements(args.aurora)
        raw_features = import_artificer(conn, roots, args.aurora_commit)
        raw_spells = import_spells(conn, roots, args.aurora_commit)
        warnings.extend(import_artificer_phb_spell_list(conn, args.aurora, raw_spells))
        raw_subclasses, subclass_features, _ = import_subclasses(conn, roots, by_id, args.aurora_commit)
        raw_features.update(subclass_features)
        raw_race_entities = import_races(conn, roots, by_id, args.aurora_commit)
        import_feats(conn, roots, args.aurora_commit)
        import_backgrounds(conn, roots, by_id, args.aurora_commit)
        raw_features.update(import_class_options(conn, roots, args.aurora_commit))
        normalize_expansion_grants(conn, raw_features, raw_race_entities, raw_spells)
        warnings.extend(import_spell_extensions(conn, roots, raw_spells, raw_subclasses, raw_features))
        counts, errors = validate(conn)
        report = {
            "status": "failed" if errors else "ok", "errors": errors,
            "warnings": warnings, "counts": counts,
            "sources": [{"code": p.code, "title": p.title, "title_zh": p.title_zh} for p in PACKS],
            "backup": str(backup) if backup else None,
        }
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        if errors:
            conn.rollback()
            print(json.dumps(report, ensure_ascii=False, indent=2))
            return 1
        conn.commit()
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
