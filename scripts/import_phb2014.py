#!/usr/bin/env python3
"""
将完整 PHB 2014 数据增量导入现有 dnd5e.db。

数据源只从命令行传入的临时目录读取：
  - AuroraLegacy/elements：实体、等级、授予、选择和规则节点
  - FightClub5eXML：PHB 页码、法术列表注记和文本交叉校验
  - data/raw：本地中文 PHB HTML

脚本不会把候选仓库复制进项目。重复执行是幂等的，并默认先备份数据库。
"""

from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import sqlite3
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB = BASE_DIR / "data" / "generated" / "dnd5e.db"
EXTENSION_SCHEMA = BASE_DIR / "schema" / "phb2014_extensions.sql"
RAW_DIR = BASE_DIR / "data" / "raw"

SOURCE_AURORA = "community-aurora-phb2014"
SOURCE_FIGHTCLUB = "community-fightclub-phb2014"
SOURCE_LOCAL_ZH = "private-phb2014-zh"
SOURCE_SRD = "wotc-srd51"

PHB_DOCUMENT_IDS = (SOURCE_AURORA, SOURCE_FIGHTCLUB, SOURCE_LOCAL_ZH, SOURCE_SRD)
PHB_DOCUMENT_SQL = "(" + ",".join(f"'{source}'" for source in PHB_DOCUMENT_IDS) + ")"
RULE_ENTITY_TABLES = {
    "class": "classes", "subclass": "subclasses", "class_feature": "class_features",
    "race": "races", "subrace": "subraces", "race_trait": "race_traits",
    "background": "backgrounds", "feat": "feats", "spell": "spells",
    "equipment": "equipment",
}


def non_phb_option_predicate(alias: str = "o") -> str:
    """Include expansion targets and installed-source backfills of PHB targets."""
    targets = " OR ".join(
        f"({alias}.option_type='{owner}' AND {alias}.option_id IN "
        f"(SELECT id FROM {table} WHERE source<>'phb2014'))"
        for owner, table in RULE_ENTITY_TABLES.items()
    )
    # import_aurora_expansions also resolves previously dynamic PHB choices.
    # These additions carry source=installed even when their target is PHB.
    installed = (
        f"json_extract(CASE WHEN json_valid({alias}.metadata_json) "
        f"THEN {alias}.metadata_json ELSE '{{}}' END, '$.source')='installed'"
    )
    return f"({targets} OR coalesce({installed}, 0))"


def non_phb_choice_options(conn: sqlite3.Connection) -> list[tuple[Any, ...]]:
    return [tuple(row) for row in conn.execute(
        "SELECT o.* FROM feature_choice_options o JOIN feature_choices c ON c.id=o.choice_id "
        f"WHERE c.source_document_id NOT IN {PHB_DOCUMENT_SQL} "
        f"OR {non_phb_option_predicate()}"
    )]


def restore_choice_options(conn: sqlite3.Connection, rows: list[tuple[Any, ...]]) -> None:
    if rows:
        conn.executemany(
            "INSERT OR REPLACE INTO feature_choice_options VALUES ("
            + ",".join("?" for _ in rows[0]) + ")", rows,
        )


def non_phb_snapshot(conn: sqlite3.Connection) -> dict[str, list[tuple[Any, ...]]]:
    """Capture expansion content, including extensions to PHB-owned choices/lists."""
    queries = {
        table: f"SELECT * FROM {table} WHERE source<>'phb2014'"
        for table in RULE_ENTITY_TABLES.values()
    }
    queries.update({
        table: f"SELECT * FROM {table} WHERE source_document_id NOT IN {PHB_DOCUMENT_SQL}"
        for table in ("entity_provenance", "feature_grants", "feature_choices",
                      "rule_effects", "spell_lists", "race_trait_links")
    })
    queries["source_documents"] = f"SELECT * FROM source_documents WHERE id NOT IN {PHB_DOCUMENT_SQL}"
    for table, owner, owner_table in (
        ("spell_classes", "class", "classes"),
        ("spell_subclasses", "subclass", "subclasses"),
    ):
        queries[table] = (
            f"SELECT r.* FROM {table} r WHERE "
            "r.spell_id IN (SELECT id FROM spells WHERE source<>'phb2014') OR "
            f"r.{owner}_id IN (SELECT id FROM {owner_table} WHERE source<>'phb2014') OR "
            "EXISTS (SELECT 1 FROM spell_lists l WHERE l.spell_id=r.spell_id "
            f"AND l.owner_type='{owner}' AND l.owner_id=r.{owner}_id "
            f"AND l.source_document_id NOT IN {PHB_DOCUMENT_SQL})"
        )
    snapshot = {table: [tuple(row) for row in conn.execute(query)] for table, query in queries.items()}
    snapshot["feature_choice_options"] = non_phb_choice_options(conn)
    return {table: sorted(rows, key=repr) for table, rows in snapshot.items()}

ABILITY_NAMES = {
    "strength": "str",
    "dexterity": "dex",
    "constitution": "con",
    "intelligence": "int",
    "wisdom": "wis",
    "charisma": "cha",
}

SCHOOL_IDS = {
    "abjuration": "abjuration",
    "conjuration": "conjuration",
    "divination": "divination",
    "enchantment": "enchantment",
    "evocation": "evocation",
    "illusion": "illusion",
    "necromancy": "necromancy",
    "transmutation": "transmutation",
}

CLASS_SUPPORTS = {
    "Primal Path": "barbarian",
    "Bard College": "bard",
    "Divine Domain": "cleric",
    "Druid Circle": "druid",
    "Martial Archetype": "fighter",
    "Monastic Tradition": "monk",
    "Sacred Oath": "paladin",
    "Ranger Archetype": "ranger",
    "Roguish Archetype": "rogue",
    "Sorcerous Origin": "sorcerer",
    "Otherworldly Patron": "warlock",
    "Arcane Tradition": "wizard",
}

CLASS_UNLOCK_LEVEL = {
    "barbarian": 3,
    "bard": 3,
    "cleric": 1,
    "druid": 2,
    "fighter": 3,
    "monk": 3,
    "paladin": 3,
    "ranger": 3,
    "rogue": 3,
    "sorcerer": 1,
    "warlock": 1,
    "wizard": 2,
}

# 英文名 -> (稳定ID, 职业ID, 本地中文HTML)
SUBCLASSES: dict[str, tuple[str, str, str]] = {
    "Path of the Berserker": ("berserker", "barbarian", "职业/野蛮人/狂战士道途.html"),
    "Path of the Totem Warrior": ("totem-warrior", "barbarian", "职业/野蛮人/图腾武者道途.html"),
    "College of Lore": ("lore", "bard", "职业/吟游诗人/逸闻学院.html"),
    "College of Valor": ("valor", "bard", "职业/吟游诗人/勇气学院.html"),
    "Knowledge Domain": ("knowledge", "cleric", "职业/牧师/知识领域.html"),
    "Life Domain": ("life", "cleric", "职业/牧师/生命领域.html"),
    "Light Domain": ("light", "cleric", "职业/牧师/光明领域.html"),
    "Nature Domain": ("nature", "cleric", "职业/牧师/自然领域.html"),
    "Tempest Domain": ("tempest", "cleric", "职业/牧师/风暴领域.html"),
    "Trickery Domain": ("trickery", "cleric", "职业/牧师/诡术领域.html"),
    "War Domain": ("war", "cleric", "职业/牧师/战争领域.html"),
    "Circle of the Land": ("land", "druid", "职业/德鲁伊/大地结社.html"),
    "Circle of the Moon": ("moon", "druid", "职业/德鲁伊/月亮结社.html"),
    "Battle Master": ("battle-master", "fighter", "职业/战士/战斗大师.html"),
    "Champion": ("champion", "fighter", "职业/战士/勇士.html"),
    "Eldritch Knight": ("eldritch-knight", "fighter", "职业/战士/奥法骑士.html"),
    "Way of the Four Elements": ("four-elements", "monk", "职业/武僧/四象宗.html"),
    "Way of the Open Hand": ("open-hand", "monk", "职业/武僧/散打宗.html"),
    "Way of Shadow": ("shadow", "monk", "职业/武僧/暗影宗.html"),
    "Oath of the Ancients": ("ancients", "paladin", "职业/圣武士/古贤之誓.html"),
    "Oath of Devotion": ("devotion", "paladin", "职业/圣武士/奉献之誓.html"),
    "Oath of Vengeance": ("vengeance", "paladin", "职业/圣武士/复仇之誓.html"),
    "Beast Master": ("beast-master", "ranger", "职业/游侠/驯兽师.html"),
    "Hunter": ("hunter", "ranger", "职业/游侠/猎人.html"),
    "Arcane Trickster": ("arcane-trickster", "rogue", "职业/游荡者/诡术师.html"),
    "Assassin": ("assassin", "rogue", "职业/游荡者/刺客.html"),
    "Thief": ("thief", "rogue", "职业/游荡者/盗贼.html"),
    "Draconic Bloodline": ("draconic", "sorcerer", "职业/术士/龙族血脉.html"),
    "Wild Magic": ("wild-magic", "sorcerer", "职业/术士/狂野魔法.html"),
    "The Archfey": ("archfey", "warlock", "职业/邪术师/至高妖精.html"),
    "The Fiend": ("fiend", "warlock", "职业/邪术师/邪魔.html"),
    "The Great Old One": ("great-old-one", "warlock", "职业/邪术师/旧日支配者.html"),
    "School of Abjuration": ("abjuration", "wizard", "职业/法师/防护学派.html"),
    "School of Conjuration": ("conjuration", "wizard", "职业/法师/咒法学派.html"),
    "School of Divination": ("divination", "wizard", "职业/法师/预言学派.html"),
    "School of Enchantment": ("enchantment", "wizard", "职业/法师/惑控学派.html"),
    "School of Evocation": ("evocation", "wizard", "职业/法师/塑能学派.html"),
    "School of Illusion": ("illusion", "wizard", "职业/法师/幻术学派.html"),
    "School of Necromancy": ("necromancy", "wizard", "职业/法师/死灵学派.html"),
    "School of Transmutation": ("transmutation", "wizard", "职业/法师/变化学派.html"),
}

RACES: dict[str, tuple[str, str]] = {
    "Dragonborn": ("dragonborn", "种族/龙裔.html"),
    "Dwarf": ("dwarf", "种族/矮人.html"),
    "Elf": ("elf", "种族/精灵.html"),
    "Gnome": ("gnome", "种族/侏儒.html"),
    "Half-Elf": ("half-elf", "种族/半精灵.html"),
    "Halfling": ("halfling", "种族/半身人.html"),
    "Half-Orc": ("half-orc", "种族/半兽人.html"),
    "Human": ("human", "种族/人类.html"),
    "Tiefling": ("tiefling", "种族/提夫林.html"),
}

# 英文名 -> (稳定ID, 父种族ID, 中文名)
SUBRACES: dict[str, tuple[str, str, str]] = {
    "Hill Dwarf": ("hill-dwarf", "dwarf", "丘陵矮人"),
    "Mountain Dwarf": ("mountain-dwarf", "dwarf", "山地矮人"),
    "High Elf": ("high-elf", "elf", "高等精灵"),
    "Wood Elf": ("wood-elf", "elf", "木精灵"),
    "Dark Elf": ("drow", "elf", "黑暗精灵（卓尔）"),
    "Forest Gnome": ("forest-gnome", "gnome", "森林侏儒"),
    "Rock Gnome": ("rock-gnome", "gnome", "岩侏儒"),
    "Lightfoot Halfling": ("lightfoot-halfling", "halfling", "轻足半身人"),
    "Stout Halfling": ("stout-halfling", "halfling", "敦实半身人"),
    "Human Variant": ("variant-human", "human", "变体人类"),
}

# 本地中文 HTML 的部分标题使用简称或与 Aurora 的词序不同。
SUBRACE_LOCAL_HEADINGS = {
    "Lightfoot Halfling": "Lightfoot",
    "Stout Halfling": "Stout",
    "Human Variant": "Variant Human Traits",
}

# Aurora 中少量标题有拼写差异，或与本地 PHB 标题的标点/单复数不同。
FEATURE_LOCAL_HEADINGS = {
    "Imposter": "Impostor",
    "Awakend Mind": "Awakened Mind",
    "Blessings of Knowledge": "Blessing of Knowledge",
    "Channel Divinity: Knowledge of the Ages": "Channel Divinity: Knowledge of The Ages",
    "Read Thoughts": "Channel Divinity: Read Thoughts",
    "Inured to Undead": "Inured to Undeath",
    "Channel Divinity: War God’s Blessing": "Channel Divinity: War God Blessing",
    "Channel Divinity: War God��s Blessing": "Channel Divinity: War God Blessing",
}

OPTION_LOCAL_NAMES = {
    "Black Dragon": "黑龙",
    "Blue Dragon": "蓝龙",
    "Brass Dragon": "黄铜龙",
    "Bronze Dragon": "青铜龙",
    "Copper Dragon": "赤铜龙",
    "Gold Dragon": "金龙",
    "Green Dragon": "绿龙",
    "Red Dragon": "红龙",
    "Silver Dragon": "银龙",
    "White Dragon": "白龙",
    "Arctic Circle": "极地结社",
    "Coast Circle": "海岸结社",
    "Desert Circle": "荒漠结社",
    "Forest Circle": "森林结社",
    "Grassland Circle": "草原结社",
    "Mountain Circle": "山地结社",
    "Swamp Circle": "沼泽结社",
    "Underdark Circle": "幽暗地域结社",
}

OPTION_LOCAL_HEADINGS = {
    **{
        f"{color.title()} Dragon": color
        for color in (
            "black", "blue", "brass", "bronze", "copper",
            "gold", "green", "red", "silver", "white",
        )
    },
    **{
        f"{terrain.title()} Circle": terrain.title()
        for terrain in (
            "arctic", "coast", "desert", "forest",
            "grassland", "mountain", "swamp", "underdark",
        )
    },
}

OPTION_LOCAL_BOUNDARIES = {
    **{
        f"{color.title()} Dragon": [
            other
            for other in (
                "black", "blue", "brass", "bronze", "copper",
                "gold", "green", "red", "silver", "white",
            )
            if other != color
        ]
        for color in (
            "black", "blue", "brass", "bronze", "copper",
            "gold", "green", "red", "silver", "white",
        )
    },
    **{
        f"{terrain.title()} Circle": [
            other.title()
            for other in (
                "arctic", "coast", "desert", "forest",
                "grassland", "mountain", "swamp", "underdark",
            )
            if other != terrain
        ]
        for terrain in (
            "arctic", "coast", "desert", "forest",
            "grassland", "mountain", "swamp", "underdark",
        )
    },
}

OPTION_ZH_OVERRIDES = {
    "Blessings of Knowledge (Arcana)": (
        "知识祝福（奥秘）",
        "选择奥秘作为熟练项；进行相关属性检定时可以加上双倍熟练加值。",
    ),
    "Blessings of Knowledge (History)": (
        "知识祝福（历史）",
        "选择历史作为熟练项；进行相关属性检定时可以加上双倍熟练加值。",
    ),
    "Blessings of Knowledge (Nature)": (
        "知识祝福（自然）",
        "选择自然作为熟练项；进行相关属性检定时可以加上双倍熟练加值。",
    ),
    "Blessings of Knowledge (Religion)": (
        "知识祝福（宗教）",
        "选择宗教作为熟练项；进行相关属性检定时可以加上双倍熟练加值。",
    ),
}

RACE_TRAIT_LOCAL_HEADINGS = {
    "Mask of the Wild": "Mask of Wild",
}

RACE_TRAIT_ZH_OVERRIDES = {
    "Dwarven Subrace": ("矮人亚种", "选择一个矮人亚种。"),
    "Elven Subrace": ("精灵亚种", "选择一个精灵亚种。"),
    "Gnome Subrace": ("侏儒亚种", "选择一个侏儒亚种。"),
    "Halfling Subrace": ("半身人亚种", "选择一个半身人亚种。"),
}

BASE_SPELL_CLASSES = {
    "Bard": "bard",
    "Cleric": "cleric",
    "Druid": "druid",
    "Paladin": "paladin",
    "Ranger": "ranger",
    "Sorcerer": "sorcerer",
    "Warlock": "warlock",
    "Wizard": "wizard",
}

SUBCLASS_SPELL_ANNOTATIONS = {
    ("Cleric", "Knowledge"): ("knowledge", "always_prepared"),
    ("Cleric", "Life"): ("life", "always_prepared"),
    ("Cleric", "Light"): ("light", "always_prepared"),
    ("Cleric", "Nature"): ("nature", "always_prepared"),
    ("Cleric", "Tempest"): ("tempest", "always_prepared"),
    ("Cleric", "Trickery"): ("trickery", "always_prepared"),
    ("Cleric", "War"): ("war", "always_prepared"),
    ("Paladin", "Ancients"): ("ancients", "always_prepared"),
    ("Paladin", "Devotion"): ("devotion", "always_prepared"),
    ("Paladin", "Vengeance"): ("vengeance", "always_prepared"),
    ("Warlock", "Archfey"): ("archfey", "expanded_list"),
    ("Warlock", "Fiend"): ("fiend", "expanded_list"),
    ("Warlock", "Great Old One"): ("great-old-one", "expanded_list"),
    ("Druid", "Land"): ("land", "always_prepared"),
}

EXPECTED_COUNTS = {
    "subclasses": 40,
    "spells": 361,
    "feats": 42,
    "phb_subraces": 10,  # 9 PHB亚种 + 变体人类
}


def clean(value: str | None) -> str:
    if not value:
        return ""
    value = html.unescape(value).replace("\xa0", " ")
    return re.sub(r"[ \t\r\f\v]+", " ", value).strip()


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value)
    value = normalize_apostrophes(value)
    value = re.sub(r"['’]s\b", "", value, flags=re.I)
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return value


def normalize_apostrophes(value: str) -> str:
    return (
        value
        .replace("��", "'")
        .replace("�", "'")
        .replace("\x92", "'")
        .replace("’", "'")
        .replace("‘", "'")
    )


def simple_name_key(value: str) -> str:
    value = normalize_apostrophes(value).lower()
    named_prefixes = (
        "arcanist", "bigby", "drawmij", "evard", "leomund", "melf",
        "mordenkainen", "nystul", "otiluke", "otto", "rary", "tasha",
        "tenser",
    )
    value = re.sub(
        rf"^(?:{'|'.join(named_prefixes)})['’]s\s+",
        "",
        value,
    )
    value = re.sub(r"[^a-z0-9]+", " ", value)
    key = " ".join(value.split())
    return {
        "hand": "arcane hand",
        "sword": "arcane sword",
    }.get(key, key)


def element_text(node: ET.Element | None) -> str:
    if node is None:
        return ""
    parts: list[str] = []
    children = list(node)
    if not children:
        return clean(" ".join(node.itertext()))
    for child in children:
        text = clean(" ".join(child.itertext()))
        if text:
            parts.append(text)
    return "\n\n".join(parts)


def html_to_text(path: Path) -> str:
    if not path.exists():
        return ""
    value = path.read_text(encoding="utf-8", errors="replace")
    value = re.sub(r"<script\b[\s\S]*?</script>", " ", value, flags=re.I)
    value = re.sub(r"<style\b[\s\S]*?</style>", " ", value, flags=re.I)
    value = re.sub(r"<(?:br|/p|/div|/li|/h[1-6])\b[^>]*>", "\n", value, flags=re.I)
    value = re.sub(r"<[^>]+>", " ", value)
    value = html.unescape(value).replace("\xa0", " ")
    lines = [clean(line) for line in value.splitlines()]
    return "\n".join(line for line in lines if line)


def name_pattern(name: str) -> re.Pattern[str]:
    normalized = normalize_apostrophes(name)
    parts: list[str] = []
    for char in normalized:
        if char == "'":
            parts.append(r"\s*['’‘��\x92]\s*")
        elif char.isspace():
            if not parts or parts[-1] != r"\s+":
                parts.append(r"\s+")
        else:
            parts.append(re.escape(char))
    return re.compile("".join(parts))


def find_name_span(text: str, name: str, start: int = 0) -> tuple[int, int]:
    match = name_pattern(name).search(text, start)
    return match.span() if match else (-1, -1)


def find_name(text: str, name: str, start: int = 0) -> int:
    return find_name_span(text, name, start)[0]


def extract_zh_name(text: str, english_name: str) -> str | None:
    position = find_name(text, english_name)
    if position < 0:
        return None
    prefix = text[max(0, position - 50):position]
    prefix_lines = [line.strip() for line in prefix.split("\n") if line.strip()]
    prefix = prefix_lines[-1] if prefix_lines else ""
    match = re.search(r"([\u3400-\u9fff][\u3400-\u9fff·（）()《》\s]{0,24})\s*$", prefix)
    if not match:
        return None
    candidate = clean(match.group(1))
    if len(candidate) > 18:
        candidate = candidate[-18:].strip()
    return candidate or None


def extract_section(
    text: str,
    english_name: str,
    boundaries: Iterable[str],
    search_start: int = 0,
) -> str:
    match_start, content_start = find_name_span(text, english_name, search_start)
    if match_start < 0:
        return ""
    end_positions = [
        find_name(text, other, content_start)
        for other in boundaries
        if other != english_name
    ]
    end_positions = [position for position in end_positions if position > content_start]
    end = min(end_positions) if end_positions else len(text)
    return clean(text[content_start:end].replace("\n", " "))


def feature_local_heading(name: str) -> str:
    return FEATURE_LOCAL_HEADINGS.get(name, name)


def option_zh_content(
    text: str,
    option_name: str,
    local_feature_boundaries: Iterable[str],
) -> tuple[str | None, str]:
    if option_name in OPTION_ZH_OVERRIDES:
        return OPTION_ZH_OVERRIDES[option_name]

    if option_name in OPTION_LOCAL_HEADINGS:
        heading = OPTION_LOCAL_HEADINGS[option_name]
        description = extract_section(
            text,
            heading,
            OPTION_LOCAL_BOUNDARIES[option_name],
        )
        return OPTION_LOCAL_NAMES[option_name], description

    totem_match = re.fullmatch(
        r"(Totem Spirit|Aspect of the Beast|Totemic Attunement) "
        r"\((Bear|Eagle|Wolf)\)",
        option_name,
    )
    if totem_match:
        parent, animal = totem_match.groups()
        _, parent_end = find_name_span(text, parent)
        parent_zh = {
            "Totem Spirit": "图腾之魂",
            "Aspect of the Beast": "兽之形",
            "Totemic Attunement": "图腾同调",
        }[parent]
        animal_zh = {"Bear": "熊", "Eagle": "雕", "Wolf": "狼"}[animal]
        description = extract_section(
            text,
            animal,
            ["Bear", "Eagle", "Wolf", *local_feature_boundaries],
            max(parent_end, 0),
        )
        return f"{parent_zh}（{animal_zh}）", description

    local_heading = feature_local_heading(option_name)
    return (
        extract_zh_name(text, local_heading),
        extract_section(text, local_heading, local_feature_boundaries),
    )


def is_non_phb_compatibility_select(node: ET.Element) -> bool:
    name = clean(node.get("name", ""))
    if name.lower().startswith(("custom ", "customized ")):
        return True
    if node.get("type") == "Race Variant" and name != "Human Variant":
        return True
    if (
        node.get("type") == "Sub Race"
        and node.get("supports", "") not in {"Dwarf", "Elf", "Gnome", "Halfling"}
    ):
        return True

    requirements = node.get("requirements", "")
    # 移除明确的否定条件；这些条件只是避免与新版/扩展规则同时生效，
    # 并不表示该 PHB 规则依赖相应扩展。
    positive_requirements = re.sub(r"!\([^)]*\)", "", requirements)
    positive_requirements = re.sub(r"!ID_[A-Z0-9_]+", "", positive_requirements)
    non_phb_markers = (
        "ID_WOTC_TCOE_",
        "ID_WOTC_PHB24_",
        "ID_WOTC_SCAG_",
        "ID_WOTC_UA",
        "ID_UA_",
    )
    return any(marker in positive_requirements for marker in non_phb_markers)


def source_page(text: str) -> int | None:
    match = re.search(r"Source:\s*Player['’]s Handbook\s+p\.\s*(\d+)", text, flags=re.I)
    return int(match.group(1)) if match else None


def strip_source_line(text: str) -> str:
    return clean(re.sub(r"\s*Source:\s*Player['’]s Handbook\s+p\.\s*\d+\s*$", "", text, flags=re.I))


def json_text(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def upsert_source_documents(
    conn: sqlite3.Connection,
    aurora_commit: str,
    fightclub_commit: str,
) -> None:
    rows = [
        (
            SOURCE_SRD,
            "System Reference Document 5.1",
            "5e 2014",
            "Wizards of the Coast",
            2016,
            "CC-BY-4.0",
            "public",
            "https://www.dndbeyond.com/srd",
            None,
            "公开基础数据层。",
        ),
        (
            SOURCE_AURORA,
            "AuroraLegacy Player’s Handbook XML",
            "5e 2014",
            "Community",
            None,
            "No explicit content license",
            "private-reference-only",
            "https://github.com/AuroraLegacy/elements",
            aurora_commit,
            "README说明内容供已经拥有相关产品的用户使用；不可视为WotC原文再分发授权。",
        ),
        (
            SOURCE_FIGHTCLUB,
            "FightClub5eXML Player’s Handbook collection",
            "5e 2014",
            "Community",
            None,
            "MIT software; official text rights unclear",
            "private-reference-only",
            "https://github.com/ogre-project/FightClub5eXML",
            fightclub_commit,
            "MIT仓库许可证不能自动覆盖PHB官方文本。",
        ),
        (
            SOURCE_LOCAL_ZH,
            "Local PHB 2014 Chinese HTML reference",
            "5e 2014",
            "Private reference",
            2014,
            "Private copy",
            "private-reference-only",
            None,
            None,
            "仅用于本地中文校对，不作为公开再分发来源。",
        ),
    ]
    conn.executemany(
        """
        INSERT INTO source_documents (
            id, title, edition, publisher, release_year, license_code,
            redistribution, repository_url, source_commit, notes
        ) VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
            title=excluded.title,
            edition=excluded.edition,
            publisher=excluded.publisher,
            release_year=excluded.release_year,
            license_code=excluded.license_code,
            redistribution=excluded.redistribution,
            repository_url=excluded.repository_url,
            source_commit=excluded.source_commit,
            notes=excluded.notes
        """,
        rows,
    )


def prepare_extension_migrations(conn: sqlite3.Connection) -> None:
    """Make legacy extension rows safe for the current uniqueness indexes."""
    has_links = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='race_trait_links'"
    ).fetchone()
    if not has_links:
        return
    conn.execute(
        """
        DELETE FROM race_trait_links
        WHERE rowid NOT IN (
            SELECT MIN(rowid)
            FROM race_trait_links
            GROUP BY trait_id, race_id, subrace_id
        )
        """
    )
    conn.commit()


def clear_generated_relations(conn: sqlite3.Connection) -> None:
    source_ids = (SOURCE_AURORA, SOURCE_FIGHTCLUB, SOURCE_LOCAL_ZH)
    placeholders = ",".join("?" for _ in source_ids)
    for table in (
        "entity_provenance",
        "feature_grants",
        "feature_choices",
        "rule_effects",
        "spell_lists",
    ):
        conn.execute(
            f"DELETE FROM {table} WHERE source_document_id IN ({placeholders})",
            source_ids,
        )
    # Rebuild PHB owner links only; expansion link provenance must survive.
    conn.execute(
        f"DELETE FROM race_trait_links WHERE (source_document_id IN {PHB_DOCUMENT_SQL} "
        "OR source_document_id IS NULL) AND ("
        "race_id IN (SELECT id FROM races WHERE source='phb2014') OR "
        "subrace_id IN (SELECT id FROM subraces WHERE source='phb2014'))"
    )
    # The legacy tables have no source column. Preserve expanded spell lists,
    # including expansion grants of a PHB spell to an existing PHB class.
    for table, owner, owner_table in (
        ("spell_classes", "class", "classes"),
        ("spell_subclasses", "subclass", "subclasses"),
    ):
        conn.execute(
            f"DELETE FROM {table} WHERE spell_id IN "
            "(SELECT id FROM spells WHERE source='phb2014') AND "
            f"{owner}_id IN (SELECT id FROM {owner_table} WHERE source='phb2014') AND "
            "NOT EXISTS (SELECT 1 FROM spell_lists l "
            f"WHERE l.spell_id={table}.spell_id AND l.owner_type='{owner}' "
            f"AND l.owner_id={table}.{owner}_id "
            f"AND l.source_document_id NOT IN {PHB_DOCUMENT_SQL})"
        )


def provenance(
    conn: sqlite3.Connection,
    entity_type: str,
    entity_id: str,
    field_name: str,
    source_document_id: str,
    locator: str,
    commit: str | None,
    confidence: str = "community",
    is_primary: int = 0,
) -> None:
    conn.execute(
        """
        INSERT OR REPLACE INTO entity_provenance (
            entity_type, entity_id, field_name, source_document_id,
            source_locator, source_commit, confidence, is_primary
        ) VALUES (?,?,?,?,?,?,?,?)
        """,
        (
            entity_type,
            entity_id,
            field_name,
            source_document_id,
            locator,
            commit,
            confidence,
            is_primary,
        ),
    )


def add_effect(
    conn: sqlite3.Connection,
    owner_type: str,
    owner_id: str,
    stat: ET.Element,
    level: int,
    source_document_id: str,
    locator: str,
) -> None:
    attributes = dict(stat.attrib)
    target = attributes.pop("name", None)
    value = attributes.pop("value", None)
    payload: dict[str, Any] = {"value": value, **attributes}
    condition = {}
    if "requirements" in payload:
        condition["requirements"] = payload.pop("requirements")
    conn.execute(
        """
        INSERT OR REPLACE INTO rule_effects (
            owner_type, owner_id, effect_type, target, operation,
            value_json, condition_json, level, source_document_id, source_locator
        ) VALUES (?,?,?,?,?,?,?,?,?,?)
        """,
        (
            owner_type,
            owner_id,
            "stat",
            target,
            "add",
            json_text(payload),
            json_text(condition) if condition else None,
            level,
            source_document_id,
            locator,
        ),
    )


def add_grant(
    conn: sqlite3.Connection,
    owner_type: str,
    owner_id: str,
    grant_type: str,
    grant_id: str,
    level: int,
    attributes: dict[str, str],
    source_document_id: str,
    locator: str,
) -> None:
    condition = {
        key: value
        for key, value in attributes.items()
        if key not in {"type", "id", "level"}
    }
    conn.execute(
        """
        INSERT OR REPLACE INTO feature_grants (
            owner_type, owner_id, granted_type, granted_id, level,
            optional, condition_json, source_document_id, source_locator
        ) VALUES (?,?,?,?,?,?,?,?,?)
        """,
        (
            owner_type,
            owner_id,
            grant_type,
            grant_id,
            level,
            1 if attributes.get("optional", "").lower() == "true" else 0,
            json_text(condition) if condition else None,
            source_document_id,
            locator,
        ),
    )


def add_choice(
    conn: sqlite3.Connection,
    owner_type: str,
    owner_id: str,
    select: ET.Element,
    level: int,
    index: int,
    source_document_id: str,
    locator: str,
) -> tuple[str, str]:
    attributes = dict(select.attrib)
    choice_name = attributes.get("name") or f"{owner_id} choice {index + 1}"
    choice_id = f"choice--{slugify(owner_type)}--{slugify(owner_id)}--{level}--{index + 1}"
    choose_count = int(attributes.get("number", "1") or 1)
    choice_type = attributes.get("type", "option")
    supports = attributes.get("supports", "")
    condition = {
        key: value
        for key, value in attributes.items()
        if key in {"requirements", "optional"}
    }
    option_filter = {
        key: value
        for key, value in attributes.items()
        if key not in {"name", "number", "level", "requirements", "optional"}
    }
    conn.execute(
        """
        INSERT OR REPLACE INTO feature_choices (
            id, owner_type, owner_id, name_en, choice_type, level,
            choose_count, replace_count, option_filter_json, condition_json,
            source_document_id, source_locator
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
        """,
        (
            choice_id,
            owner_type,
            owner_id,
            choice_name,
            choice_type,
            int(attributes.get("level", level) or level),
            choose_count,
            int(attributes.get("replace", "0") or 0),
            json_text(option_filter) if option_filter else None,
            json_text(condition) if condition else None,
            source_document_id,
            locator,
        ),
    )
    return choice_id, supports


def process_rules(
    conn: sqlite3.Connection,
    owner_type: str,
    owner_id: str,
    rules: ET.Element | None,
    level: int,
    source_document_id: str,
    locator: str,
) -> list[tuple[str, str, int]]:
    choices: list[tuple[str, str, int]] = []
    if rules is None:
        return choices
    select_index = 0
    for node in rules:
        node_level = int(node.get("level", level) or level)
        if node.tag == "stat":
            add_effect(
                conn,
                owner_type,
                owner_id,
                node,
                node_level,
                source_document_id,
                locator,
            )
        elif node.tag == "grant" and node.get("id"):
            add_grant(
                conn,
                owner_type,
                owner_id,
                node.get("type", "entity"),
                node.get("id", ""),
                node_level,
                dict(node.attrib),
                source_document_id,
                locator,
            )
        elif node.tag == "select":
            if is_non_phb_compatibility_select(node):
                continue
            choice_id, supports = add_choice(
                conn,
                owner_type,
                owner_id,
                node,
                node_level,
                select_index,
                source_document_id,
                locator,
            )
            choices.append((choice_id, supports, node_level))
            select_index += 1
    return choices


def load_aurora_elements(aurora_phb: Path) -> tuple[dict[str, ET.Element], dict[str, str]]:
    by_id: dict[str, ET.Element] = {}
    locators: dict[str, str] = {}
    xml_paths = (
        list((aurora_phb / "archetypes").glob("*.xml"))
        + list((aurora_phb / "races").glob("*.xml"))
        + [aurora_phb / "feats.xml", aurora_phb / "spells.xml"]
    )
    for path in xml_paths:
        root = ET.parse(path).getroot()
        locator = path.relative_to(aurora_phb.parent.parent).as_posix()
        for element in root.findall("element"):
            element_id = element.get("id")
            if element_id:
                by_id[element_id] = element
                locators[element_id] = locator
    return by_id, locators


def match_existing_feature(
    conn: sqlite3.Connection,
    subclass_id: str,
    name_en: str,
    level: int,
) -> str | None:
    row = conn.execute(
        """
        SELECT id FROM class_features
        WHERE subclass_id=? AND lower(name_en)=lower(?) AND level=?
        ORDER BY id LIMIT 1
        """,
        (subclass_id, name_en, level),
    ).fetchone()
    return row[0] if row else None


def upsert_class_feature(
    conn: sqlite3.Connection,
    feature_id: str,
    index_key: str,
    class_id: str,
    subclass_id: str,
    name_en: str,
    name_zh: str | None,
    level: int,
    description_en: str,
    description_zh: str,
    feature_type: str,
    locator: str,
) -> None:
    conn.execute(
        """
        INSERT INTO class_features (
            id, index_key, class_id, subclass_id, source, name_en, name_zh,
            level, description_en, description_zh, choices_json,
            is_optional, feature_type, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
            index_key=excluded.index_key,
            class_id=excluded.class_id,
            subclass_id=excluded.subclass_id,
            source='phb2014',
            name_en=excluded.name_en,
            name_zh=COALESCE(NULLIF(class_features.name_zh, ''), excluded.name_zh),
            level=excluded.level,
            description_en=excluded.description_en,
            description_zh=COALESCE(
                NULLIF(class_features.description_zh, ''),
                excluded.description_zh
            ),
            feature_type=excluded.feature_type,
            url=excluded.url
        """,
        (
            feature_id,
            index_key,
            class_id,
            subclass_id,
            "phb2014",
            name_en,
            name_zh,
            level,
            description_en,
            description_zh or None,
            None,
            1 if feature_type == "subclass_option" else 0,
            feature_type,
            f"community://aurora/{locator}#{feature_id}",
        ),
    )


def import_subclasses(
    conn: sqlite3.Connection,
    aurora_phb: Path,
    all_elements: dict[str, ET.Element],
    locators: dict[str, str],
    aurora_commit: str,
    warnings: list[str],
) -> dict[str, str]:
    xml_id_to_feature_id: dict[str, str] = {}
    imported = 0
    for xml_path in sorted((aurora_phb / "archetypes").glob("*.xml")):
        root = ET.parse(xml_path).getroot()
        locator = xml_path.relative_to(aurora_phb.parent.parent).as_posix()
        archetypes = [
            element
            for element in root.findall("element")
            if element.get("type") == "Archetype"
            and "Player" in element.get("source", "")
        ]
        for archetype in archetypes:
            name_en = archetype.get("name", "")
            if name_en not in SUBCLASSES:
                warnings.append(f"未识别子职业：{name_en} ({locator})")
                continue
            subclass_id, class_id, zh_relpath = SUBCLASSES[name_en]
            support_class = CLASS_SUPPORTS.get(clean(archetype.findtext("supports")))
            if support_class and support_class != class_id:
                warnings.append(
                    f"子职业父职业冲突：{name_en} {class_id}/{support_class}"
                )
            unlock_level = CLASS_UNLOCK_LEVEL[class_id]
            local_text = html_to_text(RAW_DIR / zh_relpath)
            zh_name = Path(zh_relpath).stem

            rules = archetype.find("rules")
            grants = [] if rules is None else [
                grant
                for grant in rules.findall("grant")
                if grant.get("type") == "Archetype Feature"
            ]
            direct_feature_names = [
                all_elements[grant.get("id", "")].get("name", "")
                for grant in grants
                if grant.get("id", "") in all_elements
            ]
            # 非直接授予的 PHB Archetype Feature 通常是战技、元素宗法术等可选项。
            # 这些标题也必须作为中文切片边界，避免最后一个直属特性吞入可选项正文。
            direct_ids = {grant.get("id", "") for grant in grants}
            option_elements = [
                element
                for element in root.findall("element")
                if element.get("type") == "Archetype Feature"
                and "Player" in element.get("source", "")
                and element.get("id", "") not in direct_ids
                and clean(element.findtext("supports"))
            ]
            all_local_names = direct_feature_names + [
                option.get("name", "") for option in option_elements
            ]
            all_local_headings = [
                feature_local_heading(local_name)
                for local_name in all_local_names
            ]
            description_zh = extract_section(
                local_text,
                name_en,
                all_local_headings,
            )
            conn.execute(
                """
                INSERT INTO subclasses (
                    id, index_key, class_id, source, name_en, name_zh,
                    description_en, description_zh, unlock_level, url
                ) VALUES (?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET
                    index_key=excluded.index_key,
                    class_id=excluded.class_id,
                    source='phb2014',
                    name_en=excluded.name_en,
                    name_zh=COALESCE(NULLIF(subclasses.name_zh, ''), excluded.name_zh),
                    description_en=excluded.description_en,
                    description_zh=COALESCE(
                        NULLIF(subclasses.description_zh, ''),
                        excluded.description_zh
                    ),
                    unlock_level=excluded.unlock_level,
                    url=excluded.url
                """,
                (
                    subclass_id,
                    subclass_id,
                    class_id,
                    "phb2014",
                    name_en,
                    zh_name,
                    element_text(archetype.find("description")),
                    description_zh or None,
                    unlock_level,
                    f"community://aurora/{locator}#{archetype.get('id')}",
                ),
            )
            provenance(
                conn,
                "subclass",
                subclass_id,
                "english_and_structure",
                SOURCE_AURORA,
                locator,
                aurora_commit,
                is_primary=1,
            )
            provenance(
                conn,
                "subclass",
                subclass_id,
                "name_zh,description_zh",
                SOURCE_LOCAL_ZH,
                zh_relpath,
                None,
                confidence="private-reference",
                is_primary=1,
            )

            archetype_choices = process_rules(
                conn,
                "subclass",
                subclass_id,
                rules,
                unlock_level,
                SOURCE_AURORA,
                locator,
            )
            choice_records: list[tuple[str, str, int]] = list(archetype_choices)

            for grant in grants:
                xml_feature_id = grant.get("id", "")
                feature = all_elements.get(xml_feature_id)
                if feature is None:
                    warnings.append(f"找不到子职业特性：{xml_feature_id}")
                    continue
                level = int(grant.get("level", unlock_level) or unlock_level)
                feature_name = feature.get("name", "")
                existing_id = match_existing_feature(
                    conn,
                    subclass_id,
                    feature_name,
                    level,
                )
                feature_id = existing_id or (
                    f"{subclass_id}--{slugify(feature_name)}--lvl{level}"
                )
                xml_id_to_feature_id[xml_feature_id] = feature_id
                local_feature_heading = feature_local_heading(feature_name)
                feature_zh_name = extract_zh_name(
                    local_text,
                    local_feature_heading,
                )
                feature_zh_desc = extract_section(
                    local_text,
                    local_feature_heading,
                    all_local_headings,
                )
                upsert_class_feature(
                    conn,
                    feature_id,
                    slugify(feature_name),
                    class_id,
                    subclass_id,
                    feature_name,
                    feature_zh_name,
                    level,
                    element_text(feature.find("description")),
                    feature_zh_desc,
                    "subclass",
                    locator,
                )
                add_grant(
                    conn,
                    "subclass",
                    subclass_id,
                    "class_feature",
                    feature_id,
                    level,
                    dict(grant.attrib),
                    SOURCE_AURORA,
                    locator,
                )
                choice_records.extend(
                    process_rules(
                        conn,
                        "class_feature",
                        feature_id,
                        feature.find("rules"),
                        level,
                        SOURCE_AURORA,
                        locator,
                    )
                )
                provenance(
                    conn,
                    "class_feature",
                    feature_id,
                    "english_and_structure",
                    SOURCE_AURORA,
                    locator,
                    aurora_commit,
                    is_primary=1,
                )
                if feature_zh_desc:
                    provenance(
                        conn,
                        "class_feature",
                        feature_id,
                        "name_zh,description_zh",
                        SOURCE_LOCAL_ZH,
                        zh_relpath,
                        None,
                        confidence="private-reference",
                        is_primary=1,
                    )

            for option in option_elements:
                option_support = {
                    token.strip().lower()
                    for token in clean(option.findtext("supports")).split(",")
                    if token.strip()
                }
                matched_choices = []
                for choice_id, support_text, choice_level in choice_records:
                    support_set = {
                        token.strip().lower()
                        for token in support_text.split(",")
                        if token.strip()
                    }
                    if support_set and support_set.issubset(option_support):
                        matched_choices.append((choice_id, choice_level))
                if not matched_choices:
                    continue
                option_name = option.get("name", "")
                option_level = min(level for _, level in matched_choices)
                option_id = f"{subclass_id}--option--{slugify(option_name)}"
                option_zh_name, option_zh_desc = option_zh_content(
                    local_text,
                    option_name,
                    all_local_headings,
                )
                if conn.execute(
                    "SELECT 1 FROM class_features WHERE id=?",
                    (option_id,),
                ).fetchone():
                    pass
                upsert_class_feature(
                    conn,
                    option_id,
                    slugify(option_name),
                    class_id,
                    subclass_id,
                    option_name,
                    option_zh_name,
                    option_level,
                    element_text(option.find("description")),
                    option_zh_desc,
                    "subclass_option",
                    locator,
                )
                xml_option_id = option.get("id", "")
                if xml_option_id:
                    xml_id_to_feature_id[xml_option_id] = option_id
                for order, (choice_id, _) in enumerate(matched_choices):
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO feature_choice_options (
                            choice_id, option_type, option_id, name_en,
                            name_zh, sort_order, metadata_json
                        ) VALUES (?,?,?,?,?,?,?)
                        """,
                        (
                            choice_id,
                            "class_feature",
                            option_id,
                            option_name,
                            option_zh_name,
                            order,
                            json_text({"supports": sorted(option_support)}),
                        ),
                    )
                process_rules(
                    conn,
                    "class_feature",
                    option_id,
                    option.find("rules"),
                    option_level,
                    SOURCE_AURORA,
                    locator,
                )
                provenance(
                    conn,
                    "class_feature",
                    option_id,
                    "english_and_structure",
                    SOURCE_AURORA,
                    locator,
                    aurora_commit,
                )
            imported += 1
    return xml_id_to_feature_id


def race_owner_id(name: str) -> tuple[str, str, str] | None:
    if name in SUBRACES:
        subrace_id, race_id, _ = SUBRACES[name]
        return "subrace", subrace_id, race_id
    if name in RACES:
        race_id, _ = RACES[name]
        return "race", race_id, race_id
    return None


def ability_bonuses_from_rules(rules: ET.Element | None) -> list[dict[str, Any]]:
    bonuses: list[dict[str, Any]] = []
    if rules is None:
        return bonuses
    for stat in rules.findall("stat"):
        ability = ABILITY_NAMES.get(stat.get("name", "").lower())
        value = stat.get("value")
        if ability and value and re.fullmatch(r"-?\d+", value):
            bonuses.append({"ability": ability, "bonus": int(value)})
    return bonuses


def ensure_race_trait(
    conn: sqlite3.Connection,
    trait_id: str,
    element: ET.Element | None,
    owner_type: str,
    owner_id: str,
    local_text: str,
    local_boundaries: Iterable[str],
    locator: str,
    aurora_commit: str,
) -> None:
    if element is not None:
        name_en = element.get("name", trait_id.replace("-", " ").title())
        description_en = element_text(element.find("description"))
        rules = element.find("rules")
    else:
        existing = conn.execute(
            "SELECT name_en, description_en FROM race_traits WHERE id=?",
            (trait_id,),
        ).fetchone()
        name_en = existing[0] if existing else trait_id.replace("-", " ").title()
        description_en = existing[1] if existing else ""
        rules = None
    if name_en in RACE_TRAIT_ZH_OVERRIDES:
        name_zh, description_zh = RACE_TRAIT_ZH_OVERRIDES[name_en]
    else:
        local_heading = RACE_TRAIT_LOCAL_HEADINGS.get(name_en, name_en)
        name_zh = extract_zh_name(local_text, local_heading)
        description_zh = extract_section(
            local_text,
            local_heading,
            local_boundaries,
        )
    race_id = owner_id if owner_type == "race" else None
    subrace_id = owner_id if owner_type == "subrace" else None
    conn.execute(
        """
        INSERT INTO race_traits (
            id, index_key, source, name_en, name_zh,
            description_en, description_zh, race_id, subrace_id,
            level_req, is_optional, choice_json, url
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
            source='phb2014',
            name_en=excluded.name_en,
            name_zh=COALESCE(NULLIF(race_traits.name_zh, ''), excluded.name_zh),
            description_en=COALESCE(
                NULLIF(excluded.description_en, ''),
                race_traits.description_en
            ),
            description_zh=COALESCE(
                NULLIF(race_traits.description_zh, ''),
                excluded.description_zh
            )
        """,
        (
            trait_id,
            trait_id,
            "phb2014",
            name_en,
            name_zh,
            description_en,
            description_zh or None,
            race_id,
            subrace_id,
            0,
            0,
            None,
            f"community://aurora/{locator}#{trait_id}",
        ),
    )
    if rules is not None:
        process_rules(
            conn,
            "race_trait",
            trait_id,
            rules,
            0,
            SOURCE_AURORA,
            locator,
        )
    provenance(
        conn,
        "race_trait",
        trait_id,
        "english_and_structure",
        SOURCE_AURORA,
        locator,
        aurora_commit,
    )


def import_races(
    conn: sqlite3.Connection,
    aurora_phb: Path,
    all_elements: dict[str, ET.Element],
    aurora_commit: str,
    warnings: list[str],
) -> None:
    for xml_path in sorted((aurora_phb / "races").glob("*.xml")):
        root = ET.parse(xml_path).getroot()
        locator = xml_path.relative_to(aurora_phb.parent.parent).as_posix()
        owner_elements = [
            element
            for element in root.findall("element")
            if element.get("type") in {"Race", "Sub Race", "Race Variant"}
            and "Player" in element.get("source", "")
        ]
        for element in owner_elements:
            name_en = element.get("name", "")
            owner = race_owner_id(name_en)
            if owner is None:
                warnings.append(f"未识别种族/亚种：{name_en} ({locator})")
                continue
            owner_type, owner_id, race_id = owner
            _, zh_relpath = RACES[next(
                race_name
                for race_name, value in RACES.items()
                if value[0] == race_id
            )]
            local_text = html_to_text(RAW_DIR / zh_relpath)
            rules = element.find("rules")
            bonuses = ability_bonuses_from_rules(rules)
            description_en = element_text(element.find("description"))
            name_zh = (
                SUBRACES[name_en][2]
                if name_en in SUBRACES
                else Path(zh_relpath).stem
            )
            local_heading = SUBRACE_LOCAL_HEADINGS.get(name_en, name_en)
            local_boundaries = [
                SUBRACE_LOCAL_HEADINGS.get(other_name, other_name)
                for other_name, (_, other_race_id, _) in SUBRACES.items()
                if other_race_id == race_id and other_name != name_en
            ]
            description_zh = extract_section(
                local_text,
                local_heading,
                local_boundaries,
            )

            if owner_type == "subrace":
                conn.execute(
                    """
                    INSERT INTO subraces (
                        id, index_key, race_id, source, name_en, name_zh,
                        description_en, description_zh,
                        ability_bonuses_json, traits_json, url
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(id) DO UPDATE SET
                        race_id=excluded.race_id,
                        source='phb2014',
                        name_en=excluded.name_en,
                        name_zh=COALESCE(
                            NULLIF(subraces.name_zh, ''),
                            excluded.name_zh
                        ),
                        description_en=excluded.description_en,
                        description_zh=COALESCE(
                            NULLIF(subraces.description_zh, ''),
                            excluded.description_zh
                        ),
                        ability_bonuses_json=excluded.ability_bonuses_json,
                        url=excluded.url
                    """,
                    (
                        owner_id,
                        owner_id,
                        race_id,
                        "phb2014",
                        name_en,
                        name_zh,
                        description_en,
                        description_zh or None,
                        json_text(bonuses),
                        "[]",
                        f"community://aurora/{locator}#{element.get('id')}",
                    ),
                )

            trait_ids: list[str] = []
            if rules is not None:
                local_trait_boundaries = []
                local_trait_boundaries.extend(
                    SUBRACE_LOCAL_HEADINGS.get(subrace_name, subrace_name)
                    for subrace_name, (_, parent_race_id, _) in SUBRACES.items()
                    if parent_race_id == race_id
                )
                for candidate in rules.findall("grant"):
                    candidate_type = candidate.get("type", "")
                    candidate_id = candidate.get("id", "")
                    candidate_element = all_elements.get(candidate_id)
                    if candidate_type == "Racial Trait" and candidate_element is not None:
                        candidate_name = candidate_element.get("name", "")
                        local_trait_boundaries.append(
                            RACE_TRAIT_LOCAL_HEADINGS.get(candidate_name, candidate_name)
                        )
                    elif candidate_type == "Vision" and "DARKVISION" in candidate_id:
                        local_trait_boundaries.append("Darkvision")
                for grant in rules.findall("grant"):
                    grant_type = grant.get("type", "")
                    raw_id = grant.get("id", "")
                    trait_id = None
                    trait_element = all_elements.get(raw_id)
                    if grant_type == "Racial Trait" and raw_id:
                        if trait_element is not None:
                            trait_id = slugify(trait_element.get("name", raw_id))
                        else:
                            trait_id = slugify(raw_id.replace("ID_RACIAL_TRAIT_", ""))
                    elif grant_type == "Vision" and "DARKVISION" in raw_id:
                        trait_id = "darkvision"
                    if not trait_id:
                        continue
                    # 优先复用现有同名特性ID。
                    if trait_element is not None:
                        existing = conn.execute(
                            "SELECT id FROM race_traits WHERE lower(name_en)=lower(?) LIMIT 1",
                            (trait_element.get("name", ""),),
                        ).fetchone()
                        if existing:
                            trait_id = existing[0]
                    ensure_race_trait(
                        conn,
                        trait_id,
                        trait_element,
                        owner_type,
                        owner_id,
                        local_text,
                        local_trait_boundaries,
                        locator,
                        aurora_commit,
                    )
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO race_trait_links (
                            trait_id, race_id, subrace_id, inherited,
                            display_order, source_document_id
                        ) VALUES (?,?,?,?,?,?)
                        """,
                        (
                            trait_id,
                            owner_id if owner_type == "race" else None,
                            owner_id if owner_type == "subrace" else None,
                            0,
                            len(trait_ids),
                            SOURCE_AURORA,
                        ),
                    )
                    trait_ids.append(trait_id)

            process_rules(
                conn,
                owner_type,
                owner_id,
                rules,
                0,
                SOURCE_AURORA,
                locator,
            )
            if owner_type == "subrace":
                conn.execute(
                    "UPDATE subraces SET traits_json=? WHERE id=?",
                    (json_text(trait_ids), owner_id),
                )
            else:
                conn.execute(
                    """
                    UPDATE races
                    SET traits_json=?,
                        ability_bonuses_json=CASE
                            WHEN ? <> '[]' THEN ?
                            ELSE ability_bonuses_json
                        END
                    WHERE id=?
                    """,
                    (
                        json_text(trait_ids),
                        json_text(bonuses),
                        json_text(bonuses),
                        owner_id,
                    ),
                )
            provenance(
                conn,
                owner_type,
                owner_id,
                "english_and_structure",
                SOURCE_AURORA,
                locator,
                aurora_commit,
                is_primary=1,
            )
            if local_text:
                provenance(
                    conn,
                    owner_type,
                    owner_id,
                    "name_zh,description_zh",
                    SOURCE_LOCAL_ZH,
                    zh_relpath,
                    None,
                    confidence="private-reference",
                    is_primary=1,
                )

    # 由实际行重建每个种族的亚种列表，包含变体人类。
    for race_id, in conn.execute("SELECT id FROM races"):
        subrace_ids = [
            row[0]
            for row in conn.execute(
                "SELECT id FROM subraces WHERE race_id=? ORDER BY id",
                (race_id,),
            )
        ]
        conn.execute(
            "UPDATE races SET subraces_json=? WHERE id=?",
            (json_text(subrace_ids), race_id),
        )

    # 将静态亚种清单展开为可直接消费的选择项。
    race_trait_choice_owners = {
        "dwarven-subrace": "dwarf",
        "elven-subrace": "elf",
        "gnome-subrace": "gnome",
        "halfling-subrace": "halfling",
    }
    for choice_id, owner_type, owner_id in conn.execute(
        f"""
        SELECT id, owner_type, owner_id
        FROM feature_choices
        WHERE owner_type IN ('race', 'race_trait')
          AND choice_type IN ('Sub Race', 'Race Variant')
          AND source_document_id IN {PHB_DOCUMENT_SQL}
        """
    ):
        choice_race_id = (
            owner_id
            if owner_type == "race"
            else race_trait_choice_owners.get(owner_id)
        )
        if not choice_race_id:
            continue
        for order, row in enumerate(conn.execute(
            """
            SELECT id, name_en, name_zh
            FROM subraces
            WHERE race_id=? AND source='phb2014'
            ORDER BY id
            """,
            (choice_race_id,),
        )):
            conn.execute(
                """
                INSERT OR REPLACE INTO feature_choice_options (
                    choice_id, option_type, option_id, name_en,
                    name_zh, sort_order, metadata_json
                ) VALUES (?,?,?,?,?,?,?)
                """,
                (
                    choice_id,
                    "subrace",
                    row["id"],
                    row["name_en"],
                    row["name_zh"],
                    order,
                    json_text({"race_id": choice_race_id}),
                ),
            )


def fightclub_map(path: Path, tag: str) -> dict[str, ET.Element]:
    root = ET.parse(path).getroot()
    result: dict[str, ET.Element] = {}
    for node in root.findall(tag):
        name = clean(node.findtext("name"))
        if name:
            result[name] = node
    return result


def split_higher_levels(description: ET.Element | None) -> tuple[str, str]:
    if description is None:
        return "", ""
    paragraphs = [
        clean(" ".join(child.itertext()))
        for child in list(description)
        if clean(" ".join(child.itertext()))
    ]
    higher: list[str] = []
    body: list[str] = []
    for paragraph in paragraphs:
        if re.match(r"At Higher Levels\.", paragraph, flags=re.I):
            higher.append(re.sub(r"^At Higher Levels\.\s*", "", paragraph, flags=re.I))
        else:
            body.append(paragraph)
    return "\n\n".join(body), "\n\n".join(higher)


def spell_local_sections(
    spell_elements: list[ET.Element],
) -> dict[str, tuple[str | None, str, str]]:
    by_level: dict[int, list[str]] = defaultdict(list)
    for spell in spell_elements:
        setters = {
            setter.get("name", ""): clean(setter.text)
            for setter in spell.findall("./setters/set")
        }
        level = int(setters.get("level", "0") or 0)
        by_level[level].append(spell.get("name", ""))

    result: dict[str, tuple[str | None, str, str]] = {}
    for level, names in by_level.items():
        filename = "戏法.html" if level == 0 else f"{level}环.html"
        text = html_to_text(RAW_DIR / "魔法" / "法术详述" / filename)
        positions: list[tuple[int, str, int]] = []
        for name in names:
            position = find_name(text, name)
            if position >= 0:
                positions.append((position, name, len(name)))
        positions.sort()
        for index, (position, name, name_length) in enumerate(positions):
            end = positions[index + 1][0] if index + 1 < len(positions) else len(text)
            prefix = text[max(0, position - 40):position]
            zh_match = re.search(
                r"([\u3400-\u9fff·（）()]+)\s*[｜|]\s*$",
                prefix,
            )
            name_zh = zh_match.group(1) if zh_match else extract_zh_name(text, name)
            section = clean(text[position + name_length:end].replace("\n", " "))
            higher_zh = ""
            if "升环施法" in section:
                section, higher_zh = section.split("升环施法", 1)
                higher_zh = clean("升环施法" + higher_zh)
            result[name] = (name_zh, clean(section), higher_zh)
    return result


def find_existing_spell_id(
    conn: sqlite3.Connection,
    name_en: str,
) -> str | None:
    exact = conn.execute(
        "SELECT id FROM spells WHERE lower(name_en)=lower(?)",
        (name_en,),
    ).fetchone()
    if exact:
        return exact[0]
    key = simple_name_key(name_en)
    candidates = conn.execute("SELECT id, name_en FROM spells").fetchall()
    matches = [
        row[0]
        for row in candidates
        if simple_name_key(row[1]) == key
    ]
    return matches[0] if len(matches) == 1 else None


def parse_components(setters: dict[str, str]) -> tuple[list[str], str]:
    components = []
    if setters.get("hasVerbalComponent", "false").lower() == "true":
        components.append("V")
    if setters.get("hasSomaticComponent", "false").lower() == "true":
        components.append("S")
    if setters.get("hasMaterialComponent", "false").lower() == "true":
        components.append("M")
    return components, setters.get("materialComponent", "")


def infer_area(description: str) -> str | None:
    patterns = [
        (r"(\d+)-foot-radius sphere", "sphere"),
        (r"(\d+)-foot cone", "cone"),
        (r"(\d+)-foot cube", "cube"),
        (r"(\d+)-foot line", "line"),
        (r"(\d+)-foot-radius cylinder", "cylinder"),
    ]
    for pattern, area_type in patterns:
        match = re.search(pattern, description, flags=re.I)
        if match:
            return json_text({"type": area_type, "size": int(match.group(1))})
    return None


def infer_dc(description: str) -> str | None:
    match = re.search(
        r"(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw",
        description,
        flags=re.I,
    )
    if not match:
        return None
    ability = ABILITY_NAMES[match.group(1).lower()]
    success = "half" if re.search(r"half as much damage", description, flags=re.I) else "none"
    return json_text({"dc_type": {"index": ability}, "dc_success": success})


def infer_damage(
    description: str,
    level: int,
    rolls: list[str],
) -> str | None:
    damage_match = re.search(
        r"\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|"
        r"poison|psychic|radiant|slashing|thunder)\s+damage\b",
        description,
        flags=re.I,
    )
    if not rolls and not damage_match:
        return None
    result: dict[str, Any] = {}
    if damage_match:
        result["damage_type"] = {"index": damage_match.group(1).lower()}
    if rolls:
        if level > 0 and len(rolls) == 10 - level:
            result["damage_at_slot_level"] = {
                str(slot): roll
                for slot, roll in zip(range(level, 10), rolls)
            }
        else:
            result["rolls"] = rolls
    return json_text(result)


def import_spells(
    conn: sqlite3.Connection,
    aurora_phb: Path,
    fightclub_phb: Path,
    aurora_commit: str,
    fightclub_commit: str,
    warnings: list[str],
) -> None:
    aurora_root = ET.parse(aurora_phb / "spells.xml").getroot()
    spell_elements = [
        element
        for element in aurora_root.findall("element")
        if element.get("type") == "Spell"
        and "Player" in element.get("source", "")
    ]
    local_sections = spell_local_sections(spell_elements)
    fightclub_spells = fightclub_map(fightclub_phb / "spells-phb.xml", "spell")
    fightclub_by_key = {
        simple_name_key(name): node
        for name, node in fightclub_spells.items()
    }
    locator = "players-handbook/spells.xml"

    for spell in spell_elements:
        name_en = spell.get("name", "")
        spell_id = find_existing_spell_id(conn, name_en) or slugify(name_en)
        setters = {
            setter.get("name", ""): clean(setter.text)
            for setter in spell.findall("./setters/set")
        }
        level = int(setters.get("level", "0") or 0)
        components, material = parse_components(setters)
        description_en, higher_en = split_higher_levels(spell.find("description"))
        fightclub = fightclub_by_key.get(simple_name_key(name_en))
        fightclub_text = clean(fightclub.findtext("text")) if fightclub is not None else ""
        page = source_page(fightclub_text)
        rolls = (
            [clean(node.text) for node in fightclub.findall("roll") if clean(node.text)]
            if fightclub is not None
            else []
        )
        local_name_zh, local_desc_zh, local_higher_zh = local_sections.get(
            name_en,
            (None, "", ""),
        )
        existing = conn.execute(
            """
            SELECT name_zh, desc_zh, higher_level_zh,
                   damage_json, area_of_effect_json, dc_json
            FROM spells WHERE id=?
            """,
            (spell_id,),
        ).fetchone()
        current_name_zh = existing[0] if existing else None
        current_desc_zh = existing[1] if existing else None
        current_higher_zh = existing[2] if existing else None
        current_damage = existing[3] if existing else None
        current_area = existing[4] if existing else None
        current_dc = existing[5] if existing else None
        attack_type = None
        if re.search(r"ranged spell attack", description_en, flags=re.I):
            attack_type = "ranged"
        elif re.search(r"melee spell attack", description_en, flags=re.I):
            attack_type = "melee"

        conn.execute(
            """
            INSERT INTO spells (
                id, index_key, source, name_en, name_zh, level, school_id,
                casting_time, range, components, material, duration,
                concentration, ritual, attack_type, damage_json,
                heal_at_slot_level_json, desc_en, desc_zh,
                higher_level_en, higher_level_zh, area_of_effect_json,
                dc_json, url
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET
                source='phb2014',
                name_en=excluded.name_en,
                name_zh=COALESCE(NULLIF(spells.name_zh, ''), excluded.name_zh),
                level=excluded.level,
                school_id=excluded.school_id,
                casting_time=excluded.casting_time,
                range=excluded.range,
                components=excluded.components,
                material=excluded.material,
                duration=excluded.duration,
                concentration=excluded.concentration,
                ritual=excluded.ritual,
                attack_type=COALESCE(excluded.attack_type, spells.attack_type),
                damage_json=COALESCE(spells.damage_json, excluded.damage_json),
                desc_en=excluded.desc_en,
                desc_zh=COALESCE(NULLIF(spells.desc_zh, ''), excluded.desc_zh),
                higher_level_en=excluded.higher_level_en,
                higher_level_zh=COALESCE(
                    NULLIF(spells.higher_level_zh, ''),
                    excluded.higher_level_zh
                ),
                area_of_effect_json=COALESCE(
                    spells.area_of_effect_json,
                    excluded.area_of_effect_json
                ),
                dc_json=COALESCE(spells.dc_json, excluded.dc_json),
                url=excluded.url
            """,
            (
                spell_id,
                spell_id,
                "phb2014",
                name_en,
                current_name_zh or local_name_zh,
                level,
                SCHOOL_IDS.get(setters.get("school", "").lower()),
                setters.get("time", ""),
                setters.get("range", ""),
                json_text(components),
                material,
                setters.get("duration", ""),
                1 if setters.get("isConcentration", "false").lower() == "true" else 0,
                1 if setters.get("isRitual", "false").lower() == "true" else 0,
                attack_type,
                current_damage or infer_damage(description_en, level, rolls),
                None,
                description_en,
                current_desc_zh or local_desc_zh or None,
                higher_en,
                current_higher_zh or local_higher_zh or None,
                current_area or infer_area(description_en),
                current_dc or infer_dc(description_en),
                f"community://aurora/{locator}#{spell.get('id')}",
            ),
        )
        supports = [
            token.strip()
            for token in clean(spell.findtext("supports")).split(",")
            if token.strip()
        ]
        for support in supports:
            class_id = BASE_SPELL_CLASSES.get(support)
            if not class_id:
                continue
            conn.execute(
                """
                INSERT OR REPLACE INTO spell_lists (
                    spell_id, owner_type, owner_id, access_type,
                    always_prepared, source_document_id, source_locator
                ) VALUES (?,?,?,?,?,?,?)
                """,
                (
                    spell_id,
                    "class",
                    class_id,
                    "class_list",
                    0,
                    SOURCE_AURORA,
                    locator,
                ),
            )
            conn.execute(
                "INSERT OR IGNORE INTO spell_classes (spell_id, class_id) VALUES (?,?)",
                (spell_id, class_id),
            )

        if fightclub is not None:
            class_text = clean(fightclub.findtext("classes"))
            for entry in [part.strip() for part in class_text.split(",") if part.strip()]:
                match = re.fullmatch(r"([^()]+)\s*\(([^)]+)\)", entry)
                if not match:
                    continue
                base_name = match.group(1).strip()
                annotation = match.group(2).strip()
                # Lore的魔法奥秘不是固定子职业法术表。
                if (base_name, annotation) == ("Bard", "Lore"):
                    continue
                mapped = SUBCLASS_SPELL_ANNOTATIONS.get((base_name, annotation))
                if not mapped:
                    continue
                subclass_id, access_type = mapped
                conn.execute(
                    """
                    INSERT OR REPLACE INTO spell_lists (
                        spell_id, owner_type, owner_id, access_type,
                        always_prepared, source_document_id, source_locator
                    ) VALUES (?,?,?,?,?,?,?)
                    """,
                    (
                        spell_id,
                        "subclass",
                        subclass_id,
                        access_type,
                        1 if access_type == "always_prepared" else 0,
                        SOURCE_FIGHTCLUB,
                        "Sources/PlayersHandbook/spells-phb.xml",
                    ),
                )
                conn.execute(
                    """
                    INSERT OR IGNORE INTO spell_subclasses (spell_id, subclass_id)
                    VALUES (?,?)
                    """,
                    (spell_id, subclass_id),
                )
            if page:
                provenance(
                    conn,
                    "spell",
                    spell_id,
                    "page",
                    SOURCE_FIGHTCLUB,
                    f"Sources/PlayersHandbook/spells-phb.xml#p{page}",
                    fightclub_commit,
                )
        else:
            warnings.append(f"Fight Club缺少法术：{name_en}")

        provenance(
            conn,
            "spell",
            spell_id,
            "english_and_structure",
            SOURCE_AURORA,
            locator,
            aurora_commit,
            is_primary=1,
        )
        if local_name_zh or local_desc_zh:
            filename = "戏法.html" if level == 0 else f"{level}环.html"
            provenance(
                conn,
                "spell",
                spell_id,
                "name_zh,desc_zh,higher_level_zh",
                SOURCE_LOCAL_ZH,
                f"魔法/法术详述/{filename}",
                None,
                confidence="private-reference",
                is_primary=1,
            )


def import_feats(
    conn: sqlite3.Connection,
    aurora_phb: Path,
    fightclub_phb: Path,
    aurora_commit: str,
    fightclub_commit: str,
    warnings: list[str],
) -> None:
    fightclub_feats = fightclub_map(fightclub_phb / "feats-phb.xml", "feat")
    aurora_root = ET.parse(aurora_phb / "feats.xml").getroot()
    aurora_by_name: dict[str, list[ET.Element]] = defaultdict(list)
    for element in aurora_root.findall("element"):
        if element.get("type") == "Feat" and "Player" in element.get("source", ""):
            aurora_by_name[element.get("name", "")].append(element)

    for name_en, fightclub in fightclub_feats.items():
        feat_id = slugify(name_en)
        text = clean(fightclub.findtext("text"))
        page = source_page(text)
        description_en = strip_source_line(text)
        prerequisite_en = clean(fightclub.findtext("prerequisite"))
        conn.execute(
            """
            INSERT INTO feats (
                id, index_key, source, name_en, name_zh,
                prerequisite_en, prerequisite_zh,
                description_en, description_zh,
                ability_increase_json, url
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET
                source='phb2014',
                name_en=excluded.name_en,
                prerequisite_en=excluded.prerequisite_en,
                description_en=excluded.description_en,
                url=excluded.url
            """,
            (
                feat_id,
                feat_id,
                "phb2014",
                name_en,
                None,
                prerequisite_en,
                None,
                description_en,
                None,
                None,
                f"community://fightclub/feats-phb.xml#{feat_id}",
            ),
        )
        provenance(
            conn,
            "feat",
            feat_id,
            "english_text,page",
            SOURCE_FIGHTCLUB,
            (
                f"Sources/PlayersHandbook/feats-phb.xml#p{page}"
                if page
                else "Sources/PlayersHandbook/feats-phb.xml"
            ),
            fightclub_commit,
            is_primary=1,
        )

        aurora_elements = aurora_by_name.get(name_en, [])
        if not aurora_elements:
            warnings.append(f"Aurora缺少专长：{name_en}")
            continue
        if name_en == "Elemental Adept" and len(aurora_elements) > 1:
            choice_id = f"choice--feat--{feat_id}--damage-type"
            conn.execute(
                """
                INSERT OR REPLACE INTO feature_choices (
                    id, owner_type, owner_id, name_en, choice_type,
                    level, choose_count, replace_count, option_filter_json,
                    source_document_id, source_locator
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    choice_id,
                    "feat",
                    feat_id,
                    "Elemental Adept damage type",
                    "damage_type",
                    0,
                    1,
                    0,
                    json_text({"from": ["acid", "cold", "fire", "lightning", "thunder"]}),
                    SOURCE_AURORA,
                    "players-handbook/feats.xml",
                ),
            )
            for order, damage_type in enumerate(
                ["acid", "cold", "fire", "lightning", "thunder"]
            ):
                conn.execute(
                    """
                    INSERT OR REPLACE INTO feature_choice_options (
                        choice_id, option_type, option_id, name_en,
                        sort_order, metadata_json
                    ) VALUES (?,?,?,?,?,?)
                    """,
                    (
                        choice_id,
                        "damage_type",
                        damage_type,
                        damage_type.title(),
                        order,
                        json_text({"damage_type": damage_type}),
                    ),
                )
        for element in aurora_elements:
            process_rules(
                conn,
                "feat",
                feat_id,
                element.find("rules"),
                0,
                SOURCE_AURORA,
                "players-handbook/feats.xml",
            )
        if name_en == "Elemental Adept":
            conn.execute(
                """
                DELETE FROM feature_choices
                WHERE owner_type='feat' AND owner_id=?
                  AND id<>?
                """,
                (feat_id, f"choice--feat--{feat_id}--damage-type"),
            )
        elif name_en == "Martial Adept":
            martial_choice = conn.execute(
                """
                SELECT id FROM feature_choices
                WHERE owner_type='feat' AND owner_id=?
                  AND name_en='Martial Adept'
                ORDER BY id LIMIT 1
                """,
                (feat_id,),
            ).fetchone()
            if martial_choice:
                maneuvers = conn.execute(
                    """
                    SELECT id, name_en, name_zh
                    FROM class_features
                    WHERE subclass_id='battle-master'
                      AND feature_type='subclass_option'
                      AND source='phb2014'
                    ORDER BY name_en
                    """
                ).fetchall()
                for order, maneuver in enumerate(maneuvers):
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO feature_choice_options (
                            choice_id, option_type, option_id, name_en,
                            name_zh, sort_order, metadata_json
                        ) VALUES (?,?,?,?,?,?,?)
                        """,
                        (
                            martial_choice["id"],
                            "class_feature",
                            maneuver["id"],
                            maneuver["name_en"],
                            maneuver["name_zh"],
                            order,
                            json_text({"subclass_id": "battle-master"}),
                        ),
                    )
        provenance(
            conn,
            "feat",
            feat_id,
            "structure",
            SOURCE_AURORA,
            "players-handbook/feats.xml",
            aurora_commit,
        )


def backfill_existing_race_trait_links(conn: sqlite3.Connection) -> None:
    for race_id, traits_json in conn.execute(
        "SELECT id, traits_json FROM races WHERE source='phb2014'"
    ):
        try:
            trait_ids = json.loads(traits_json or "[]")
        except json.JSONDecodeError:
            trait_ids = []
        for order, trait_id in enumerate(trait_ids):
            trait_exists = conn.execute(
                "SELECT 1 FROM race_traits WHERE id=?",
                (trait_id,),
            ).fetchone()
            link_exists = conn.execute(
                """
                SELECT 1 FROM race_trait_links
                WHERE trait_id=? AND race_id=? AND subrace_id IS NULL
                """,
                (trait_id, race_id),
            ).fetchone()
            if trait_exists and not link_exists:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO race_trait_links (
                        trait_id, race_id, subrace_id, inherited,
                        display_order, source_document_id
                    ) VALUES (?,?,?,?,?,?)
                    """,
                    (trait_id, race_id, None, 0, order, SOURCE_SRD),
                )
    for subrace_id, traits_json in conn.execute(
        "SELECT id, traits_json FROM subraces WHERE source='phb2014'"
    ):
        try:
            trait_ids = json.loads(traits_json or "[]")
        except json.JSONDecodeError:
            trait_ids = []
        for order, trait_id in enumerate(trait_ids):
            trait_exists = conn.execute(
                "SELECT 1 FROM race_traits WHERE id=?",
                (trait_id,),
            ).fetchone()
            link_exists = conn.execute(
                """
                SELECT 1 FROM race_trait_links
                WHERE trait_id=? AND race_id IS NULL AND subrace_id=?
                """,
                (trait_id, subrace_id),
            ).fetchone()
            if trait_exists and not link_exists:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO race_trait_links (
                        trait_id, race_id, subrace_id, inherited,
                        display_order, source_document_id
                    ) VALUES (?,?,?,?,?,?)
                    """,
                    (trait_id, None, subrace_id, 0, order, SOURCE_SRD),
                )


def backfill_core_class_feature_choices(conn: sqlite3.Connection) -> dict[str, int]:
    """Add structured choices for core class options that originated in SRD rows.

    The PHB community import already models subclass choices, but the original
    SRD importer represented fighting styles, Metamagic, invocations, and Pact
    Boons as sibling class_feature rows.  Keeping the backfill here makes the
    generated database self-describing without relying on UI name parsing.
    """

    choice_prefix = "choice--core--"
    conn.execute(
        f"DELETE FROM feature_choices WHERE id LIKE ? AND source_document_id IN {PHB_DOCUMENT_SQL}",
        (f"{choice_prefix}%",),
    )

    def add_choice(
        choice_id: str,
        owner_id: str,
        name_en: str,
        name_zh: str,
        level: int,
        choose_count: int,
        option_rows: Iterable[sqlite3.Row],
        group: str,
    ) -> None:
        owner = conn.execute(
            "SELECT id FROM class_features WHERE id=?",
            (owner_id,),
        ).fetchone()
        if not owner:
            raise ValueError(f"核心选择缺少父特性：{owner_id}")

        conn.execute(
            """
            INSERT INTO feature_choices (
                id, owner_type, owner_id, name_en, name_zh, choice_type,
                level, choose_count, replace_count, option_filter_json,
                condition_json, source_document_id, source_locator
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                choice_id,
                "class_feature",
                owner_id,
                name_en,
                name_zh,
                "Class Feature",
                level,
                choose_count,
                0,
                json_text({"group": group, "derived": True}),
                None,
                SOURCE_SRD,
                f"derived:core-class-choice/{group}/{level}",
            ),
        )

        rows = list(option_rows)
        if not rows:
            raise ValueError(f"核心选择没有候选项：{choice_id}")
        for order, row in enumerate(rows):
            conn.execute(
                """
                INSERT INTO feature_choice_options (
                    choice_id, option_type, option_id, name_en, name_zh,
                    sort_order, is_default, metadata_json
                ) VALUES (?,?,?,?,?,?,?,?)
                """,
                (
                    choice_id,
                    "class_feature",
                    row["id"],
                    row["name_en"],
                    row["name_zh"],
                    order,
                    0,
                    json_text(
                        {
                            "group": group,
                            "min_level": int(row["level"]),
                            "derived": True,
                        }
                    ),
                ),
            )

    for class_id, parent_id, level, name_zh in [
        ("fighter", "fighter-fighting-style", 1, "战斗风格"),
        ("paladin", "paladin-fighting-style", 2, "战斗风格"),
        ("ranger", "ranger-fighting-style", 2, "战斗风格"),
    ]:
        add_choice(
            f"{choice_prefix}{class_id}-fighting-style--{level}",
            parent_id,
            "Fighting Style",
            name_zh,
            level,
            1,
            conn.execute(
                """
                SELECT id, name_en, name_zh, level
                FROM class_features
                WHERE class_id=? AND name_en LIKE 'Fighting Style:%' AND source='phb2014'
                ORDER BY name_en
                """,
                (class_id,),
            ).fetchall(),
            "fighting-style",
        )

    metamagic_options = conn.execute(
        """
        SELECT id, name_en, name_zh, level
        FROM class_features
        WHERE class_id='sorcerer' AND name_en LIKE 'Metamagic:%' AND source='phb2014'
        ORDER BY name_en
        """
    ).fetchall()
    for parent_id, level, choose_count in [
        ("metamagic-1", 3, 2),
        ("metamagic-2", 10, 1),
        ("metamagic-3", 17, 1),
    ]:
        add_choice(
            f"{choice_prefix}metamagic--{level}",
            parent_id,
            f"Metamagic (Level {level})",
            "超魔法",
            level,
            choose_count,
            metamagic_options,
            "metamagic",
        )

    for level, choose_count in [
        (2, 2),
        (5, 1),
        (7, 1),
        (9, 1),
        (12, 1),
        (15, 1),
        (18, 1),
    ]:
        invocation_options = conn.execute(
            """
            SELECT id, name_en, name_zh, level
            FROM class_features
            WHERE class_id='warlock'
              AND source='phb2014'
              AND name_en LIKE 'Eldritch Invocation:%'
              AND level <= ?
            ORDER BY level, name_en
            """,
            (level,),
        ).fetchall()
        add_choice(
            f"{choice_prefix}eldritch-invocations--{level}",
            "eldritch-invocations",
            f"Eldritch Invocation (Level {level})",
            "魔能祈唤",
            level,
            choose_count,
            invocation_options,
            "eldritch-invocation",
        )

    add_choice(
        f"{choice_prefix}pact-boon--3",
        "pact-boon",
        "Pact Boon",
        "魔契恩泽",
        3,
        1,
        conn.execute(
            """
            SELECT id, name_en, name_zh, level
            FROM class_features
            WHERE class_id='warlock' AND name_en LIKE 'Pact of the%' AND source='phb2014'
            ORDER BY name_en
            """
        ).fetchall(),
        "pact-boon",
    )

    return {
        "choices": conn.execute(
            "SELECT COUNT(*) FROM feature_choices WHERE id LIKE ?",
            (f"{choice_prefix}%",),
        ).fetchone()[0],
        "options": conn.execute(
            """
            SELECT COUNT(*)
            FROM feature_choice_options o
            JOIN feature_choices c ON c.id=o.choice_id
            WHERE c.id LIKE ?
            """,
            (f"{choice_prefix}%",),
        ).fetchone()[0],
    }


def backfill_core_rule_effects(conn: sqlite3.Connection) -> dict[str, int]:
    """Add deterministic effects for SRD option rows with textual mechanics.

    The upstream SRD exposes fighting-style options as sibling features but
    does not encode their numeric effects. Keep these relations in the
    generated database so every consumer uses the same rule interpreter.
    """

    locator_prefix = "derived:core-rule-effect/"
    conn.execute(
        "DELETE FROM rule_effects WHERE source_document_id=? AND source_locator LIKE ?",
        (SOURCE_SRD, f"{locator_prefix}%"),
    )
    effect_rows = [
        ("fighter-fighting-style-defense", 1),
        ("fighting-style-defense", 2),
        ("ranger-fighting-style-defense", 2),
    ]
    inserted = 0
    for owner_id, level in effect_rows:
        if not conn.execute(
            "SELECT 1 FROM class_features WHERE id=?",
            (owner_id,),
        ).fetchone():
            raise ValueError(f"核心规则效果缺少特性：{owner_id}")
        conn.execute(
            """
            INSERT INTO rule_effects (
                owner_type, owner_id, effect_type, target, operation,
                value_json, condition_json, level, priority,
                source_document_id, source_locator
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                "class_feature",
                owner_id,
                "stat",
                "ac:misc",
                "add",
                json_text({"value": 1, "equipped": "[armor:any]"}),
                None,
                level,
                10,
                SOURCE_SRD,
                f"{locator_prefix}{owner_id}",
            ),
        )
        inserted += 1
    return {"effects": inserted}


def backfill_character_creation_choices(
    conn: sqlite3.Connection,
) -> dict[str, int]:
    """Add stable choices used directly by the character-creation wizard."""

    choice_prefix = "choice--creation--"
    conn.execute(
        f"DELETE FROM feature_choices WHERE id LIKE ? AND source_document_id IN {PHB_DOCUMENT_SQL}",
        (f"{choice_prefix}%",),
    )

    def add_choice(
        choice_id: str,
        owner_type: str,
        owner_id: str,
        name_en: str,
        name_zh: str,
        choice_type: str,
        choose_count: int,
        *,
        option_filter: dict[str, Any] | None = None,
        condition: dict[str, Any] | None = None,
        options: Iterable[sqlite3.Row] = (),
        option_type: str = "skill",
        group: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO feature_choices (
                id, owner_type, owner_id, name_en, name_zh, choice_type,
                level, choose_count, replace_count, option_filter_json,
                condition_json, source_document_id, source_locator
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                choice_id,
                owner_type,
                owner_id,
                name_en,
                name_zh,
                choice_type,
                0,
                choose_count,
                0,
                json_text(option_filter) if option_filter else None,
                json_text(condition) if condition else None,
                SOURCE_SRD,
                f"derived:character-creation/{group}/{owner_id}",
            ),
        )
        for order, row in enumerate(options):
            metadata: dict[str, Any] = {
                "group": group,
                "derived": True,
            }
            if option_type == "skill":
                metadata["ability_id"] = row["ability_id"]
            elif option_type == "equipment":
                metadata.update(
                    {
                        "category": "tools",
                        "tool_category": row["tool_category"],
                    }
                )
            conn.execute(
                """
                INSERT INTO feature_choice_options (
                    choice_id, option_type, option_id, name_en, name_zh,
                    sort_order, is_default, metadata_json
                ) VALUES (?,?,?,?,?,?,?,?)
                """,
                (
                    choice_id,
                    option_type,
                    row["id"],
                    row["name_en"],
                    row["name_zh"],
                    order,
                    0,
                    json_text(metadata),
                ),
            )

    multiclass_skill_counts = {"bard": 1, "ranger": 1, "rogue": 1}
    for cls in conn.execute(
        """
        SELECT id, name_en, name_zh, skill_count, skill_options_json
        FROM classes WHERE source='phb2014' ORDER BY id
        """
    ).fetchall():
        skill_ids = json.loads(cls["skill_options_json"] or "[]")
        placeholders = ",".join("?" for _ in skill_ids)
        skill_rows = conn.execute(
            f"""
            SELECT id, name_en, name_zh, ability_id
            FROM skills
            WHERE id IN ({placeholders})
            ORDER BY name_en
            """,
            skill_ids,
        ).fetchall()
        add_choice(
            f"{choice_prefix}class--{cls['id']}--skills",
            "class",
            cls["id"],
            f"{cls['name_en']} Skill Proficiencies",
            f"{cls['name_zh']}技能熟练",
            "Proficiency",
            int(cls["skill_count"]),
            condition={
                "multiclass_choose_count": multiclass_skill_counts.get(
                    cls["id"], 0
                )
            },
            options=skill_rows,
            option_type="skill",
            group="class-skills",
        )

    for class_id, choose_count, categories, name_zh in [
        ("bard", 3, ["Musical Instrument"], "乐器熟练"),
        (
            "monk",
            1,
            ["Artisan's Tools", "Musical Instrument"],
            "工具或乐器熟练",
        ),
    ]:
        placeholders = ",".join("?" for _ in categories)
        tool_rows = conn.execute(
            f"""
            SELECT id, name_en, name_zh, tool_category
            FROM equipment
            WHERE category='tools'
              AND tool_category IN ({placeholders})
            ORDER BY tool_category, name_en
            """,
            categories,
        ).fetchall()
        add_choice(
            f"{choice_prefix}class--{class_id}--tools",
            "class",
            class_id,
            "Tool Proficiencies",
            name_zh,
            "Proficiency",
            choose_count,
            condition={"multiclass_choose_count": 0},
            options=tool_rows,
            option_type="equipment",
            group="class-tools",
        )

    for background in conn.execute(
        """
        SELECT id, name_en, name_zh, language_count
        FROM backgrounds
        WHERE language_count > 0 AND source='phb2014'
          AND NOT EXISTS (
            SELECT 1 FROM entity_provenance p
            WHERE p.entity_type='background' AND p.entity_id=backgrounds.id
              AND p.source_document_id='official-basic-rules-2014'
          )
        ORDER BY id
        """
    ).fetchall():
        add_choice(
            f"{choice_prefix}background--{background['id']}--languages",
            "background",
            background["id"],
            f"{background['name_en']} Languages",
            f"{background['name_zh']}额外语言",
            "Language",
            int(background["language_count"]),
            option_filter={"supports": "Standard||Exotic", "type": "Language"},
            group="background-languages",
        )

    background_tool_choices = {
        "criminal": ("Gaming Sets", "赌具熟练"),
        "entertainer": ("Musical Instrument", "乐器熟练"),
        "folk-hero": ("Artisan's Tools", "工匠工具熟练"),
        "guild-artisan": ("Artisan's Tools", "工匠工具熟练"),
        "noble": ("Gaming Sets", "赌具熟练"),
        "outlander": ("Musical Instrument", "乐器熟练"),
        "soldier": ("Gaming Sets", "赌具熟练"),
    }
    for background_id, (supports, name_zh) in background_tool_choices.items():
        add_choice(
            f"{choice_prefix}background--{background_id}--tools",
            "background",
            background_id,
            "Tool Proficiency",
            name_zh,
            "Proficiency",
            1,
            option_filter={"supports": supports, "type": "Proficiency"},
            group="background-tools",
        )

    return {
        "choices": conn.execute(
            "SELECT COUNT(*) FROM feature_choices WHERE id LIKE ?",
            (f"{choice_prefix}%",),
        ).fetchone()[0],
        "options": conn.execute(
            """
            SELECT COUNT(*)
            FROM feature_choice_options o
            JOIN feature_choices c ON c.id=o.choice_id
            WHERE c.id LIKE ?
            """,
            (f"{choice_prefix}%",),
        ).fetchone()[0],
    }


def validate(conn: sqlite3.Connection) -> tuple[dict[str, Any], list[str]]:
    errors: list[str] = []
    counts = {
        "subclasses": conn.execute(
            "SELECT COUNT(*) FROM subclasses WHERE source='phb2014'"
        ).fetchone()[0],
        "spells": conn.execute(
            "SELECT COUNT(*) FROM spells WHERE source='phb2014'"
        ).fetchone()[0],
        "feats": conn.execute(
            "SELECT COUNT(*) FROM feats WHERE source='phb2014'"
        ).fetchone()[0],
        "phb_subraces": conn.execute(
            """
            SELECT COUNT(*) FROM subraces
            WHERE id IN (
                'hill-dwarf','mountain-dwarf','high-elf','wood-elf','drow',
                'forest-gnome','rock-gnome','lightfoot-halfling',
                'stout-halfling','variant-human'
            )
            """
        ).fetchone()[0],
        "class_features": conn.execute(
            "SELECT COUNT(*) FROM class_features WHERE source='phb2014'"
        ).fetchone()[0],
        "feature_choices": conn.execute(
            f"SELECT COUNT(*) FROM feature_choices WHERE source_document_id IN {PHB_DOCUMENT_SQL}"
        ).fetchone()[0],
        "choice_options": conn.execute(
            "SELECT COUNT(*) FROM feature_choice_options o JOIN feature_choices c ON c.id=o.choice_id "
            f"WHERE c.source_document_id IN {PHB_DOCUMENT_SQL} AND NOT {non_phb_option_predicate()}"
        ).fetchone()[0],
        "feature_grants": conn.execute(
            f"SELECT COUNT(*) FROM feature_grants WHERE source_document_id IN {PHB_DOCUMENT_SQL}"
        ).fetchone()[0],
        "rule_effects": conn.execute(
            f"SELECT COUNT(*) FROM rule_effects WHERE source_document_id IN {PHB_DOCUMENT_SQL}"
        ).fetchone()[0],
        "race_trait_links": conn.execute(
            f"SELECT COUNT(*) FROM race_trait_links WHERE source_document_id IN {PHB_DOCUMENT_SQL}"
        ).fetchone()[0],
        "spell_lists": conn.execute(
            f"SELECT COUNT(*) FROM spell_lists WHERE source_document_id IN {PHB_DOCUMENT_SQL}"
        ).fetchone()[0],
        "provenance": conn.execute(
            f"SELECT COUNT(*) FROM entity_provenance WHERE source_document_id IN {PHB_DOCUMENT_SQL}"
        ).fetchone()[0],
    }
    for key, expected in EXPECTED_COUNTS.items():
        if counts[key] != expected:
            errors.append(f"{key}: 期望 {expected}，实际 {counts[key]}")

    core_choice_counts = conn.execute(
        f"""
        SELECT COUNT(DISTINCT c.id), COUNT(o.option_id)
        FROM feature_choices c
        LEFT JOIN feature_choice_options o ON o.choice_id=c.id AND NOT {non_phb_option_predicate()}
        WHERE c.id LIKE 'choice--core--%'
          AND c.source_document_id IN {PHB_DOCUMENT_SQL}
        """
    ).fetchone()
    if tuple(core_choice_counts) != (14, 219):
        errors.append(
            "核心职业选择不完整："
            f"{core_choice_counts[0]} 个选择 / {core_choice_counts[1]} 个候选"
        )

    creation_choice_counts = conn.execute(
        f"""
        SELECT COUNT(DISTINCT c.id), COUNT(o.option_id)
        FROM feature_choices c
        LEFT JOIN feature_choice_options o ON o.choice_id=c.id AND NOT {non_phb_option_predicate()}
        WHERE c.id LIKE 'choice--creation--%'
          AND c.source_document_id IN {PHB_DOCUMENT_SQL}
        """
    ).fetchone()
    if tuple(creation_choice_counts) != (27, 132):
        errors.append(
            "建卡熟练项选择不完整："
            f"{creation_choice_counts[0]} 个选择 / "
            f"{creation_choice_counts[1]} 个静态候选"
        )

    no_features = conn.execute(
        """
        SELECT s.id, s.name_en
        FROM subclasses s
        LEFT JOIN class_features f ON f.subclass_id=s.id AND f.source='phb2014'
        WHERE s.source='phb2014'
        GROUP BY s.id
        HAVING COUNT(f.id)=0
        ORDER BY s.id
        """
    ).fetchall()
    if no_features:
        errors.append(
            "没有特性的子职业：" + ", ".join(row[0] for row in no_features)
        )

    missing_feature_zh = conn.execute(
        """
        SELECT COUNT(*) FROM class_features
        WHERE source='phb2014'
          AND (
            NULLIF(TRIM(name_zh), '') IS NULL
            OR NULLIF(TRIM(description_zh), '') IS NULL
          )
        """
    ).fetchone()[0]
    missing_subrace_zh = conn.execute(
        """
        SELECT COUNT(*) FROM subraces
        WHERE id IN (
            'hill-dwarf','mountain-dwarf','high-elf','wood-elf','drow',
            'forest-gnome','rock-gnome','lightfoot-halfling',
            'stout-halfling','variant-human'
        )
          AND NULLIF(TRIM(description_zh), '') IS NULL
        """
    ).fetchone()[0]
    missing_race_trait_zh = conn.execute(
        """
        SELECT COUNT(*) FROM race_traits
        WHERE source='phb2014'
          AND (
            NULLIF(TRIM(name_zh), '') IS NULL
            OR NULLIF(TRIM(description_zh), '') IS NULL
          )
        """
    ).fetchone()[0]
    if missing_feature_zh:
        errors.append(f"PHB职业特性中文不完整：{missing_feature_zh}")
    if missing_subrace_zh:
        errors.append(f"PHB亚种中文描述不完整：{missing_subrace_zh}")
    if missing_race_trait_zh:
        errors.append(f"PHB种族特性中文不完整：{missing_race_trait_zh}")

    duplicate_subclass_features = conn.execute(
        """
        SELECT COUNT(*) FROM (
            SELECT subclass_id, level, LOWER(name_en)
            FROM class_features
            WHERE source='phb2014' AND subclass_id IS NOT NULL
            GROUP BY subclass_id, level, LOWER(name_en)
            HAVING COUNT(*) > 1
        )
        """
    ).fetchone()[0]
    duplicate_effects = conn.execute(
        """
        SELECT COUNT(*) FROM (
            SELECT owner_type, owner_id, effect_type, target,
                   value_json, level
            FROM rule_effects
            GROUP BY owner_type, owner_id, effect_type, target,
                     value_json, level
            HAVING COUNT(*) > 1
        )
        """
    ).fetchone()[0]
    if duplicate_subclass_features:
        errors.append(f"重复子职业特性：{duplicate_subclass_features}")
    if duplicate_effects:
        errors.append(f"重复规则效果：{duplicate_effects}")

    duplicate_race_trait_links = conn.execute(
        """
        SELECT COUNT(*) FROM (
            SELECT trait_id, race_id, subrace_id
            FROM race_trait_links
            GROUP BY trait_id, race_id, subrace_id
            HAVING COUNT(*) > 1
        )
        """
    ).fetchone()[0]
    if duplicate_race_trait_links:
        errors.append(f"重复种族特性关联：{duplicate_race_trait_links}")

    empty_subrace_choices = conn.execute(
        f"""
        SELECT COUNT(*) FROM feature_choices c
        LEFT JOIN feature_choice_options o ON o.choice_id=c.id AND NOT {non_phb_option_predicate()}
        WHERE c.choice_type IN ('Sub Race', 'Race Variant')
          AND c.source_document_id IN {PHB_DOCUMENT_SQL}
        GROUP BY c.id
        HAVING COUNT(o.option_id)=0
        """
    ).fetchall()
    if empty_subrace_choices:
        errors.append(f"未展开的亚种选择：{len(empty_subrace_choices)}")

    samples = {
        "battle_master": {
            "exists": bool(conn.execute(
                "SELECT 1 FROM subclasses WHERE id='battle-master'"
            ).fetchone()),
            "maneuvers": conn.execute(
                """
                SELECT COUNT(*) FROM class_features
                WHERE subclass_id='battle-master'
                  AND feature_type='subclass_option'
                  AND source='phb2014'
                """
            ).fetchone()[0],
        },
        "elf": {
            "subraces": [
                row[0]
                for row in conn.execute(
                    "SELECT id FROM subraces WHERE race_id='elf' AND source='phb2014' ORDER BY id"
                )
            ],
        },
        "fireball": {
            "higher_level_zh": bool(conn.execute(
                "SELECT NULLIF(higher_level_zh,'') FROM spells WHERE id='fireball'"
            ).fetchone()[0]),
            "subclass_lists": [
                row[0]
                for row in conn.execute(
                    f"""
                    SELECT owner_id FROM spell_lists
                    WHERE spell_id='fireball' AND owner_type='subclass'
                      AND source_document_id IN {PHB_DOCUMENT_SQL}
                    ORDER BY owner_id
                    """
                )
            ],
        },
        "alert": {
            "english": bool(conn.execute(
                "SELECT NULLIF(description_en,'') FROM feats WHERE id='alert'"
            ).fetchone()[0]),
            "effects": conn.execute(
                """
                SELECT COUNT(*) FROM rule_effects
                WHERE owner_type='feat' AND owner_id='alert'
                """
            ).fetchone()[0],
        },
        "translations": {
            "class_features_zh": counts["class_features"] - missing_feature_zh,
            "subraces_zh": counts["phb_subraces"] - missing_subrace_zh,
            "race_traits_missing_zh": missing_race_trait_zh,
        },
        "choices": {
            "martial_adept_options": conn.execute(
                f"""
                SELECT COUNT(*) FROM feature_choice_options o
                JOIN feature_choices c ON c.id=o.choice_id
                WHERE c.owner_type='feat' AND c.owner_id='martial-adept'
                  AND c.source_document_id IN {PHB_DOCUMENT_SQL}
                  AND NOT {non_phb_option_predicate()}
                """
            ).fetchone()[0],
            "elemental_adept_options": conn.execute(
                f"""
                SELECT COUNT(*) FROM feature_choice_options o
                JOIN feature_choices c ON c.id=o.choice_id
                WHERE c.owner_type='feat' AND c.owner_id='elemental-adept'
                  AND c.source_document_id IN {PHB_DOCUMENT_SQL}
                  AND NOT {non_phb_option_predicate()}
                """
            ).fetchone()[0],
        },
    }
    if samples["battle_master"]["maneuvers"] != 16:
        errors.append(
            "战斗大师战技数量错误："
            f"{samples['battle_master']['maneuvers']} / 16"
        )
    expected_elf = ["drow", "high-elf", "wood-elf"]
    if samples["elf"]["subraces"] != expected_elf:
        errors.append(
            "精灵亚种错误：" + json.dumps(samples["elf"]["subraces"], ensure_ascii=False)
        )
    if not samples["alert"]["english"] or samples["alert"]["effects"] < 1:
        errors.append("警觉专长英文或规则效果不完整")
    if samples["choices"]["martial_adept_options"] != 16:
        errors.append(
            "武术专家战技选项错误："
            f"{samples['choices']['martial_adept_options']} / 16"
        )
    if samples["choices"]["elemental_adept_options"] != 5:
        errors.append(
            "元素亲和伤害类型选项错误："
            f"{samples['choices']['elemental_adept_options']} / 5"
        )

    foreign_key_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
    if foreign_key_errors:
        errors.append(f"外键错误：{len(foreign_key_errors)}")
    return {"counts": counts, "samples": samples}, errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--aurora", type=Path, required=True)
    parser.add_argument("--fightclub", type=Path, required=True)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--aurora-commit", default="unknown")
    parser.add_argument("--fightclub-commit", default="unknown")
    parser.add_argument("--no-backup", action="store_true")
    parser.add_argument(
        "--report",
        type=Path,
        default=BASE_DIR / "data" / "generated" / "phb2014_import_report.json",
    )
    args = parser.parse_args()

    aurora_phb = args.aurora / "core" / "players-handbook"
    fightclub_phb = args.fightclub / "Sources" / "PlayersHandbook"
    required = [
        aurora_phb / "spells.xml",
        aurora_phb / "feats.xml",
        fightclub_phb / "spells-phb.xml",
        fightclub_phb / "feats-phb.xml",
        EXTENSION_SCHEMA,
        args.db,
    ]
    missing = [str(path) for path in required if not path.exists()]
    if missing:
        print("缺少输入文件：", *missing, sep="\n- ", file=sys.stderr)
        return 2

    backup_path = None
    if not args.no_backup:
        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup_path = args.db.with_name(f"{args.db.name}.backup-phb2014-{timestamp}")
        shutil.copy2(args.db, backup_path)

    warnings: list[str] = []
    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        prepare_extension_migrations(conn)
        conn.executescript(EXTENSION_SCHEMA.read_text(encoding="utf-8"))
        conn.execute("BEGIN")
        preserved_expansions = non_phb_snapshot(conn)
        preserved_options = non_phb_choice_options(conn)
        upsert_source_documents(
            conn,
            args.aurora_commit,
            args.fightclub_commit,
        )
        clear_generated_relations(conn)
        all_elements, locators = load_aurora_elements(aurora_phb)
        import_subclasses(
            conn,
            aurora_phb,
            all_elements,
            locators,
            args.aurora_commit,
            warnings,
        )
        import_races(
            conn,
            aurora_phb,
            all_elements,
            args.aurora_commit,
            warnings,
        )
        backfill_existing_race_trait_links(conn)
        import_spells(
            conn,
            aurora_phb,
            fightclub_phb,
            args.aurora_commit,
            args.fightclub_commit,
            warnings,
        )
        import_feats(
            conn,
            aurora_phb,
            fightclub_phb,
            args.aurora_commit,
            args.fightclub_commit,
            warnings,
        )
        backfill_core_class_feature_choices(conn)
        backfill_core_rule_effects(conn)
        backfill_character_creation_choices(conn)
        restore_choice_options(conn, preserved_options)
        summary, errors = validate(conn)
        after_expansions = non_phb_snapshot(conn)
        for table, rows in preserved_expansions.items():
            if after_expansions.get(table) != rows:
                errors.append(f"PHB导入改变了扩展内容：{table}")
        if errors:
            conn.rollback()
            report = {
                "status": "failed",
                "errors": errors,
                "warnings": warnings,
                **summary,
                "backup": str(backup_path) if backup_path else None,
            }
            args.report.write_text(
                json.dumps(report, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            print(json.dumps(report, ensure_ascii=False, indent=2))
            return 1
        conn.commit()
        report = {
            "status": "ok",
            "errors": [],
            "warnings": warnings,
            **summary,
            "sources": {
                "aurora_commit": args.aurora_commit,
                "fightclub_commit": args.fightclub_commit,
            },
            "backup": str(backup_path) if backup_path else None,
        }
        args.report.write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
