"""Install and compare the additional 2014 rule catalogs in a staging copy."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

from import_wild_shape_forms import COMMIT, HASH as MONSTER_HASH, catalog as wild_shapes, import_forms

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SEEDS = DATA / "seeds"
SNAPSHOT = DATA / "external" / "5e-database-2014"
FORM_NAMES = SEEDS / "wild_shape_form_names.json"
SRD_SOURCE = "official-srd51-catalogs"
PHB_SOURCE = "official-basic-rules-2014"
BASIC_RULES_URL = "https://www.dndbeyond.com/sources/dnd/basic-rules-2014"
SRD_URL = "https://media.dndbeyond.com/compendium-images/srd/5.1/SRD_CC_v5.1.pdf"
EXPANSIONS = ("xgte2017", "tcoe2020", "mtof2018", "vgm2016", "motm2022", "ftod2021", "gotg2023")
MAGIC_HASH = "9a6f928cbf36b268b02e09dc116995efce8a74380df0450e197117886b64993d"
BOOKS = {
    "SCAG": ("scag2015", "Sword Coast Adventurer's Guide", "scag", 2015),
    "EGW": ("egw2020", "Explorer's Guide to Wildemount", "egtw", 2020),
    "SCC": ("scc2021", "Strixhaven: A Curriculum of Chaos", "sacoc", 2021),
    "DMG": ("dmg2014", "Dungeon Master's Guide (2014)", "dmg-2014", 2014),
}


def slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower().replace("'", "").replace("’", "")).strip("-")


def book_source(key: str) -> tuple[str, str, str]:
    code, _, path, _ = BOOKS[key]
    return code, f"official-{code}-summaries", f"https://www.dndbeyond.com/sources/dnd/{path}"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def verified_snapshot(filename: str, expected_hash: str, count: int) -> list[dict]:
    content = (SNAPSHOT / filename).read_bytes()
    if hashlib.sha256(content).hexdigest() != expected_hash:
        raise ValueError(f"Unexpected SHA-256 for {filename}")
    rows = json.loads(content)
    if len(rows) != count or len({row["index"] for row in rows}) != count:
        raise ValueError(f"Missing or duplicated entries in {filename}")
    return rows


def provenance(conn: sqlite3.Connection, kind: str, identifier: str, source: str, locator: str, commit: str | None = None):
    conn.execute(
        """INSERT INTO entity_provenance
           (entity_type, entity_id, source_document_id, source_locator, source_commit, confidence, is_primary)
           VALUES (?, ?, ?, ?, ?, 'official', 1)
           ON CONFLICT (entity_type, entity_id, field_name, source_document_id, source_locator)
           DO UPDATE SET source_commit=excluded.source_commit""",
        (kind, identifier, source, locator, commit),
    )


def install_reference(conn: sqlite3.Connection) -> None:
    conn.execute(
        """INSERT INTO source_documents(id,title,edition,publisher,release_year,repository_url,notes)
           VALUES (?, 'D&D Basic Rules (2014)', '5e 2014', 'Wizards of the Coast', 2014, ?, 'Authored bilingual summaries.')
           ON CONFLICT(id) DO NOTHING""",
        (PHB_SOURCE, BASIC_RULES_URL),
    )
    conn.execute(
        """INSERT INTO source_documents(id,title,edition,publisher,release_year,license_code,redistribution,repository_url,source_commit)
           VALUES (?, 'SRD 5.1 Creatures and Magic Items', '5e 2014', 'Wizards of the Coast', 2016, 'CC-BY-4.0', 'allowed', ?, ?)
           ON CONFLICT(id) DO NOTHING""", (SRD_SOURCE, SRD_URL, COMMIT),
    )
    basics = read_json(SEEDS / "basic_rules_2014.json")
    for rule in basics:
        rule["source"] = "phb2014"
        rule.setdefault("keywords", "")
        rule["locator"] = f"{BASIC_RULES_URL}/{dict(checks='using-ability-scores').get(rule['chapter'], rule['chapter'])}"
    for identifier, chapter, zh, en, zh_text, en_text, section in read_json(SEEDS / "basic_rules_2014_supplements.json"):
        expanded = section == "xgte"
        basics.append(dict(id=identifier, source="xgte2017" if expanded else "phb2014", chapter=chapter,
                           name_en=en, name_zh=zh, description_en=en_text, description_zh=zh_text, keywords="",
                           locator="https://www.dndbeyond.com/sources/dnd/xgte" if expanded else f"{BASIC_RULES_URL}/{section}"))
    conn.executemany(
        """INSERT INTO basic_rules VALUES (:id, :source, :chapter, :name_en, :name_zh, :description_en, :description_zh, :keywords)
           ON CONFLICT(id) DO UPDATE SET name_en=excluded.name_en, name_zh=excluded.name_zh,
             source=excluded.source, chapter=excluded.chapter,
             description_en=excluded.description_en, description_zh=excluded.description_zh, keywords=excluded.keywords""",
        basics,
    )
    for rule in basics:
        source = "community-aurora-xgte" if rule["source"] == "xgte2017" else PHB_SOURCE
        provenance(conn, "basic_rule", rule["id"], source, rule["locator"])


def install_equipment(conn: sqlite3.Connection) -> None:
    locator = f"{BASIC_RULES_URL}/equipment"
    conn.execute(
        """INSERT INTO equipment
           (id,index_key,source,name_en,name_zh,category,subcategory,cost_cp,weight,description_en,description_zh,url)
           VALUES ('potion-of-healing','potion-of-healing','phb2014','Potion of Healing','治疗药水',
                   'adventuring-gear','standard-gear',5000,0.5,?,?,?)
           ON CONFLICT(id) DO UPDATE SET cost_cp=excluded.cost_cp, weight=excluded.weight,
                description_en=excluded.description_en, description_zh=excluded.description_zh""",
        ("Drink or administer as an action to restore 2d4 + 2 hit points.",
         "饮用或喂给另一角色需要一个动作，恢复 2d4 + 2 点生命值。", locator),
    )
    provenance(conn, "equipment", "potion-of-healing", PHB_SOURCE, locator)
    conn.execute(
        """UPDATE equipment_categories SET equipment_json=json_insert(equipment_json, '$[#]', 'potion-of-healing')
           WHERE id IN ('standard-gear', 'adventuring-gear')
             AND NOT EXISTS (SELECT 1 FROM json_each(equipment_json) WHERE value='potion-of-healing')"""
    )
    translations = read_json(SEEDS / "equipment_rules_2014_zh.json")
    groups = {
        "amulet": "holy-symbols", "emblem": "holy-symbols", "reliquary": "holy-symbols",
        "crystal": "arcane-foci", "orb": "arcane-foci", "rod": "arcane-foci", "staff": "arcane-foci", "wand": "arcane-foci",
        "sprig-of-mistletoe": "druidic-foci", "totem": "druidic-foci", "wooden-staff": "druidic-foci", "yew-wand": "druidic-foci",
        "rope-hempen-50-feet": "rope", "rope-silk-50-feet": "rope", "keelboat": "riverboat", "rowboat": "riverboat",
    }
    tools = {"Artisan's Tools": "artisan", "Musical Instrument": "instrument", "Gaming Sets": "gaming"}
    for identifier, tool_category in conn.execute(
        "SELECT id, tool_category FROM equipment WHERE source='phb2014' AND trim(coalesce(description_en,''))<>''"
    ).fetchall():
        if identifier == "potion-of-healing":
            continue
        group = groups.get(identifier, "barding" if identifier.startswith("barding-") else tools.get(tool_category))
        translation = translations.get(identifier) or translations.get(f"group:{group}")
        if not translation:
            raise ValueError(f"Missing Chinese equipment rule for {identifier}")
        conn.execute("UPDATE equipment SET description_zh=? WHERE id=?", (translation, identifier))
        provenance(conn, "equipment", identifier, PHB_SOURCE, locator)


VARIANTS = (
    ("pirate", "sailor", "Pirate", "海盗", "Bad Reputation", "恶名",
     "Your notorious reputation lets you get away with minor offenses in settlements when locals are too afraid to report you.",
     "你在聚居地的恶名可能使当地人因害怕而不敢举报你的小过失。"),
    ("spy", "criminal", "Spy", "间谍", None, None, None, None),
    ("gladiator", "entertainer", "Gladiator", "角斗士", None, None, None, None),
    ("guild-merchant", "guild-artisan", "Guild Merchant", "公会商人", None, None, None, None),
    ("knight", "noble", "Knight", "骑士", "Retainers", "侍从",
     "Three loyal commoners serve in noncombat roles, one of whom may be a squire. They will not enter danger or stay under repeated mistreatment.",
     "三位忠诚的平民在非战斗事务中服侍你，其中一人可以是骑士侍从。他们不会涉险，反复受到虐待时会离开。"),
)


def upsert(conn: sqlite3.Connection, table: str, row: dict) -> None:
    fields = tuple(row)
    assignments = ", ".join(f"{field}=excluded.{field}" for field in fields if field != "id")
    conn.execute(f"INSERT INTO {table} ({', '.join(fields)}) VALUES ({', '.join('?' for _ in fields)}) "
                 f"ON CONFLICT(id) DO UPDATE SET {assignments}", tuple(row.values()))


def install_backgrounds(conn: sqlite3.Connection) -> None:
    for identifier, base_id, en, zh, feature_en, feature_zh, desc_en, desc_zh in VARIANTS:
        row = dict(conn.execute("SELECT * FROM backgrounds WHERE id=?", (base_id,)).fetchone())
        row.update(id=identifier, index_key=identifier, name_en=en, name_zh=zh,
                   description_en=f"{en} is a variant of {row['name_en']}.",
                   description_zh=f"{zh}是{row['name_zh']}背景的变体。")
        if feature_en:
            row.update(feature_name_en=feature_en, feature_name_zh=feature_zh,
                       feature_desc_en=desc_en, feature_desc_zh=desc_zh)
        if identifier == "guild-merchant":
            row.update(tool_prof_desc_en="navigators-tools", tool_prof_desc_zh="领航工具")
            row["description_en"] += " Navigator's tools or an extra language can replace artisan's tools proficiency. Starting equipment can use the merchant's alternate transport."
            row["description_zh"] += " 领航工具熟练或额外一门语言可替代工匠工具熟练。起始工匠工具可按变体规则换成商旅载具。"
        if identifier == "gladiator":
            row["description_en"] += " An inexpensive unusual weapon can replace the entertainer's starting instrument."
            row["description_zh"] += " 可以一件便宜而少见的武器代替起始乐器。"
        upsert(conn, "backgrounds", row)
        locator = f"https://www.dndbeyond.com/sources/dnd/phb-2014/personality-and-background#{en.replace(' ', '')}"
        provenance(conn, "background", identifier, PHB_SOURCE, locator)
        for choice in conn.execute("SELECT * FROM feature_choices WHERE owner_type='background' AND owner_id=?", (base_id,)).fetchall():
            values = dict(choice)
            if identifier == "guild-merchant" and values["choice_type"] == "Proficiency":
                continue
            values.update(id=f"choice--phb-variant--{identifier}--{choice['id'].rsplit('--', 1)[-1]}",
                          owner_id=identifier, source_document_id=PHB_SOURCE, source_locator=locator)
            upsert(conn, "feature_choices", values)
            conn.execute(
                """INSERT OR IGNORE INTO feature_choice_options
                   SELECT ?, option_type, option_id, name_en, name_zh, sort_order, is_default, metadata_json
                   FROM feature_choice_options WHERE choice_id=?""",
                (values["id"], choice["id"]),
            )
        for tool in {"pirate": ("navigators-tools", "vehicles-water"), "spy": ("thieves-tools",),
                     "gladiator": ("disguise-kit",), "guild-merchant": ("navigators-tools",)}.get(identifier, ()):
            if conn.execute("SELECT 1 FROM equipment WHERE id=?", (tool,)).fetchone():
                add_grant(conn, "background", identifier, "proficiency",
                          f"ID_PROFICIENCY_TOOL_PROFICIENCY_{tool.replace('-', '_').upper()}", PHB_SOURCE, locator)


def install_monsters(conn: sqlite3.Connection) -> None:
    names = read_json(FORM_NAMES)
    names.update(read_json(SEEDS / "srd51_monster_names.json"))
    monsters = verified_snapshot("5e-SRD-Monsters.json", MONSTER_HASH, 334)
    for monster in monsters:
        identifier = monster["index"]
        upsert(conn, "monsters", dict(id=identifier, source="srd2014", name_en=monster["name"], name_zh=names.get(identifier),
                                     creature_type=monster["type"], size=monster["size"], cr=monster["challenge_rating"],
                                     swarm=int(identifier.startswith("swarm-of-")), stat_block_json=dump(monster)))
        provenance(conn, "monster", identifier, SRD_SOURCE, f"{SRD_URL}#search={identifier}", COMMIT)


def install_magic_items(conn: sqlite3.Connection) -> None:
    items = verified_snapshot("5e-SRD-Magic-Items.json", MAGIC_HASH, 362)
    names = read_json(SEEDS / "srd51_magic_item_names.json")
    details = read_json(SEEDS / "srd51_magic_item_summaries.json")
    by_id = {item["index"]: item for item in items}
    parents = {variant["index"]: item["index"] for item in items for variant in item["variants"]}
    projected = {prefix + suffix for prefix in ("armor", "weapon") for suffix in ("", "-1", "-2", "-3")}
    common_potion = "potion-of-healing-common"
    for item in sorted(items, key=lambda value: (value["variant"], value["index"])):
        identifier = item["index"]
        if identifier in projected or identifier == common_potion:
            continue
        summary = details.get(identifier, {})
        rows = by_id[common_potion]["desc"] if identifier == "potion-of-healing" else item["desc"]
        item_type = item["equipment_category"]["index"]
        parent = parents.get(identifier)
        preamble = rows[0]
        attunement = re.search(r"requires attunement[^)]*", preamble, re.IGNORECASE)
        charges = re.search(r"(?:has|with) (\d+) charges\b", "\n".join(rows[1:]), re.IGNORECASE)
        recharge = next((line for line in rows[1:] if re.search(r"\bregains?\b.*\bcharges?\b", line, re.IGNORECASE)), None)
        if identifier != "potion-of-healing":
            upsert(conn, "equipment", dict(id=identifier, index_key=identifier, source="srd2014",
                                          name_en=item["name"], name_zh=names.get(identifier), category="magic-item",
                                          subcategory=item_type, cost_cp=None, weight=summary.get("weight"),
                                          description_en="\n\n".join(rows),
                                          description_zh=summary.get("description"), url=f"{SRD_URL}#search={identifier}"))
        conn.execute(
            """INSERT INTO magic_item_rules VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(equipment_id) DO UPDATE SET item_type=excluded.item_type, rarity=excluded.rarity,
                 attunement=excluded.attunement, max_charges=excluded.max_charges,
                 recharge=excluded.recharge, parent_id=excluded.parent_id""",
            (identifier, item_type, (by_id[common_potion] if identifier == "potion-of-healing" else item)["rarity"]["name"]
             .lower().replace(" ", "-"), attunement.group() if attunement else None,
             int(charges.group(1)) if charges else None, recharge, parent if parent not in projected else None),
        )
        provenance(conn, "equipment", identifier, SRD_SOURCE, f"{SRD_URL}#search={identifier}", COMMIT)


def fix_rule_text(conn: sqlite3.Connection) -> None:
    text = "第 6 级起，当你进行属性检定或豁免检定时，可在看到原骰后、结果生效前为该次检定追加 1d10。完成短休或长休后才能再次使用。"
    conn.execute("UPDATE class_features SET name_zh='黑暗强运', description_zh=? WHERE id IN "
                 "('dark-ones-own-luck','fiend--dark-one-own-luck--lvl6')", (text,))
    for identifier in ("dark-ones-own-luck", "fiend--dark-one-own-luck--lvl6"):
        provenance(conn, "class_feature", identifier, PHB_SOURCE, f"{BASIC_RULES_URL}/classes#DarkOnesOwnLuck")


def record_spell_list(conn, spell, owner_type, owner, access, source, locator, level=None):
    conn.execute(
        """INSERT INTO spell_lists
           (spell_id, owner_type, owner_id, access_type, always_prepared, level_granted, source_document_id, source_locator)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(spell_id,owner_type,owner_id,access_type) DO UPDATE SET
             always_prepared=excluded.always_prepared, level_granted=excluded.level_granted,
             source_document_id=excluded.source_document_id, source_locator=excluded.source_locator""",
        (spell, owner_type, owner, access, int(access == "always_prepared"), level, source, locator),
    )
    if owner_type in ("class", "subclass"):
        conn.execute(f"INSERT OR IGNORE INTO spell_{owner_type}es VALUES (?, ?)", (spell, owner))


def spell_id(conn, name):
    name = name.split("|")[0].casefold().replace("’", "'")
    for identifier, en in conn.execute("SELECT id, name_en FROM spells"):
        if slug(en) == slug(name) or identifier == slug(name):
            return identifier
    raise ValueError(f"Missing spell reference: {name}")


def install_book_spells(conn):
    schools = dict(zip("AEVIDNCT", ("abjuration", "enchantment", "evocation", "illusion",
                                  "divination", "necromancy", "conjuration", "transmutation")))
    for row in read_json(SEEDS / "legacy_spells.json"):
        key = row["source"]
        code, document, url = book_source(key)
        locator = f"{url} (p. {row['page']})"
        identifier = slug(row["en"])
        upsert(conn, "spells", dict(id=identifier, index_key=identifier, source=code, name_en=row["en"], name_zh=row["zh"],
                                   level=row["level"], school_id=schools[row["school"]], casting_time=row["time"],
                                   range=row["range"], components=dump(row["components"]), material=row["material"],
                                   duration=row["duration"], concentration=int(row["concentration"]), ritual=int(row["ritual"]),
                                   desc_en=row["desc_en"], desc_zh=row["desc_zh"], url=url))
        provenance(conn, "spell", identifier, document, locator)
        if key == "EGW":
            owners = ("chronurgy", "graviturgy") if row["access"] == "both" else (row["access"],)
            for owner in owners:
                record_spell_list(conn, identifier, "subclass", owner, "expanded", document, locator)
        else:
            for owner in row["access"].split(","):
                record_spell_list(conn, identifier, "class", owner, "class_list", document, locator)


def install_book_subclasses(conn):
    with (SEEDS / "legacy_subclass_rules.tsv").open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file, delimiter="\t"))
    for row in sorted(rows, key=lambda value: int(value["level"])):
        code, document, url = book_source(row["source"])
        identifier = row["id"]
        if not conn.execute("SELECT 1 FROM subclasses WHERE id=?", (identifier,)).fetchone():
            upsert(conn, "subclasses", dict(id=identifier, index_key=identifier, source=code, class_id=row["class"],
                                           name_en=row["en"], name_zh=row["zh"], unlock_level=int(row["level"]),
                                           description_en=f"{row['en']} subclass from {BOOKS[row['source']][1]}.",
                                           description_zh=f"{row['zh']}的职业特性见下方各等级条目。",
                                           url=url))
        provenance(conn, "subclass", identifier, document, url)
        level = int(row["level"])
        feature = f"{identifier}--{slug(row['feature_en'])}--lvl{level}"
        upsert(conn, "class_features", dict(id=feature, index_key=feature, source=code, class_id=row["class"],
                                          subclass_id=identifier, name_en=row["feature_en"], name_zh=row["feature_zh"], level=level,
                                          description_en=row["summary_en"], description_zh=row["summary_zh"],
                                          feature_type="subclass", url=url))
        provenance(conn, "class_feature", feature, document, url)
    spell_groups = {
        "arcana": ("SCAG", "always_prepared", [
            ("detect magic", "magic missile"), ("magic weapon", "nystuls magic aura"), ("dispel magic", "magic circle"),
            ("arcane eye", "leomunds secret chest"), ("planar binding", "teleportation circle")]),
        "death": ("DMG", "always_prepared", [
            ("false life", "ray of sickness"), ("blindness deafness", "ray of enfeeblement"), ("animate dead", "vampiric touch"),
            ("blight", "death ward"), ("antilife shell", "cloudkill")]),
        "crown": ("SCAG", "always_prepared", [
            ("command", "compelled duel"), ("warding bond", "zone of truth"), ("aura of vitality", "spirit guardians"),
            ("banishment", "guardian of faith"), ("circle of power", "geas")]),
        "oathbreaker": ("DMG", "always_prepared", [
            ("hellish rebuke", "inflict wounds"), ("crown of madness", "darkness"), ("animate dead", "bestow curse"),
            ("blight", "confusion"), ("contagion", "dominate person")]),
        "undying": ("SCAG", "expanded", [
            ("false life", "ray of sickness"), ("blindness deafness", "silence"), ("feign death", "speak with dead"),
            ("aura of life", "death ward"), ("contagion", "legend lore")]),
    }
    for owner, (key, access, groups) in spell_groups.items():
        _, document, url = book_source(key)
        for index, group in enumerate(groups):
            level = index * 2 + 1 if owner not in ("crown", "oathbreaker") else (3, 5, 9, 13, 17)[index]
            for name in group:
                record_spell_list(conn, spell_id(conn, name), "subclass", owner, access, document, url, level)


def static_choice(conn, owner_type, owner, key, en, zh, option_type, options, count, document, locator, level=0):
    choice = f"choice--legacy--{owner}--{key}"
    upsert(conn, "feature_choices", dict(id=choice, owner_type=owner_type, owner_id=owner, name_en=en, name_zh=zh,
                                        choice_type="Spell" if option_type == "spell" else "Language" if option_type == "language"
                                        else "Proficiency", level=level, choose_count=count, replace_count=0,
                                        source_document_id=document, source_locator=locator))
    conn.execute("DELETE FROM feature_choice_options WHERE choice_id=?", (choice,))
    conn.executemany(
        """INSERT INTO feature_choice_options(choice_id,option_type,option_id,name_en,name_zh,sort_order,is_default)
           VALUES (?, ?, ?, ?, ?, ?, 0)""",
        [(choice, option_type, item["id"], item["name_en"], item["name_zh"], i) for i, item in enumerate(options)],
    )


def add_grant(conn, owner_type, owner, category, granted, document, locator, level=0):
    conn.execute(
        """INSERT OR IGNORE INTO feature_grants(owner_type,owner_id,granted_type,granted_id,level,optional,source_document_id,source_locator)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?)""", (owner_type, owner, category, granted, level, document, locator))


def install_book_backgrounds(conn):
    aliases = {"hooded-lantern": "lantern-hooded", "ink-1-ounce-bottle": "ink-1-ounce-bottle",
               "traveler-s-clothes": "clothes-travelers", "travelers-clothes": "clothes-travelers",
               "common-clothes": "clothes-common", "fine-clothes": "clothes-fine"}
    for row in read_json(SEEDS / "legacy_backgrounds.json"):
        code, document, url = book_source(row["source"])
        identifier = f"{code}-{slug(row['en'])}"
        locator = f"{url} (p. {row['page']})"
        skill = row.get("skillProficiencies", [{}])[0]
        language = row.get("languageProficiencies", [{}])[0]
        tool = row.get("toolProficiencies", [{}])[0]
        fixed_skills = [slug(name) for name, value in skill.items() if value is True]
        allowed_languages = int(language.get("anyStandard", 0))
        items = []
        for package in row.get("startingEquipment", []):
            for item in package.get("_", []):
                value = item if isinstance(item, str) else item.get("item")
                equips = slug(value.split("|")[0]) if value else ""
                lookup = aliases.get(equips, equips)
                if conn.execute("SELECT 1 FROM equipment WHERE id=?", (lookup,)).fetchone():
                    items.append({"equipment": lookup, "quantity": 1 if isinstance(item, str) else item.get("quantity", 1)})
        fixed_tools = [slug(name) for name, value in tool.items() if value is True]
        upsert(conn, "backgrounds", dict(id=identifier, index_key=identifier, source=code, name_en=row["en"], name_zh=row["zh"],
                                        description_en=row["desc_en"], description_zh=row["desc_zh"], skill_prof_json=dump(fixed_skills),
                                        tool_prof_desc_en=", ".join(fixed_tools) or None, language_count=allowed_languages,
                                        equipment_json=dump(items), feature_name_en=row["feature_en"], feature_name_zh=row["feature_zh"],
                                        feature_desc_en=row["desc_en"], feature_desc_zh=row["desc_zh"], url=url))
        provenance(conn, "background", identifier, document, locator)
        if "choose" in skill:
            choice = skill["choose"]
            options = [conn.execute("SELECT id,name_en,name_zh FROM skills WHERE id=?", (slug(name),)).fetchone() for name in choice["from"]]
            static_choice(conn, "background", identifier, "skill", "Skill proficiency", "技能熟练",
                          "skill", options, choice.get("count", 1), document, locator)
        if allowed_languages:
            options = conn.execute("SELECT id,name_en,name_zh FROM languages WHERE type='standard' ORDER BY id").fetchall()
            static_choice(conn, "background", identifier, "languages", "Languages", "额外语言",
                          "language", options, allowed_languages, document, locator)
        for name, value in language.items():
            if value is True:
                add_grant(conn, "background", identifier, "language", slug(name), document, locator)
        tool_categories = {"anyArtisansTool": "Artisan's Tools", "gaming set": "Gaming Sets", "anyGamingSet": "Gaming Sets",
                           "musical instrument": "Musical Instrument", "anyMusicalInstrument": "Musical Instrument"}
        tool_choice = tool.get("choose") or next(
            ({"from": [key], "count": value} for key, value in tool.items() if key in tool_categories), None)
        if tool_choice:
            matches = {tool_categories.get(name, slug(name)) for name in tool_choice["from"]}
            options = [item for item in conn.execute("SELECT id,name_en,name_zh,tool_category FROM equipment WHERE category='tools' ORDER BY id")
                       if item["id"] in matches or item["tool_category"] in matches]
            static_choice(conn, "background", identifier, "tools", "Tool proficiency", "工具熟练",
                          "equipment", options, tool_choice.get("count", 1), document, locator)
        for group in row.get("additionalSpells", []):
            for level, entries in group.get("expanded", {}).items():
                for name in entries:
                    record_spell_list(conn, spell_id(conn, name), "background", identifier, "expanded", document, locator,
                                      int(level.removeprefix("s")))


def install_book_ancestry_and_feats(conn):
    code, document, url = book_source("SCC")
    locator = f"{url}/character-options"
    upsert(conn, "races", dict(id="owlin", index_key="owlin", source=code, name_en="Owlin", name_zh="猫头鹰人", speed=30,
                              size="Medium", size_desc_en="Small or Medium", size_desc_zh="小型或中型",
                              description_en="Fly at your walking speed without medium or heavy armor. You have 120-foot darkvision and Stealth proficiency.",
                              description_zh="未穿着中甲或重甲时，飞行速度等于步行速度。具备 120 尺黑暗视觉和隐匿熟练。",
                              ability_bonuses_json="[]", languages_json='["common"]', traits_json="[]", subraces_json="[]",
                              is_customizable=1, url=locator))
    provenance(conn, "race", "owlin", document, locator)
    for kind, value in (("vision", "darkvision-120"), ("proficiency", "ID_PROFICIENCY_SKILL_STEALTH")):
        add_grant(conn, "race", "owlin", kind, value, document, locator)
    static_choice(conn, "race", "owlin", "language", "Additional language", "额外语言", "language",
                  conn.execute("SELECT id,name_en,name_zh FROM languages WHERE type='standard' AND id<>'common' ORDER BY id").fetchall(),
                  1, document, locator)
    for identifier, en, zh, req_en, req_zh, desc_en, desc_zh in (
        ("strixhaven-initiate", "Strixhaven Initiate", "斯翠海文启蒙", None, None,
         "Choose a college. Learn two of its cantrips and a 1st-level spell from the college's permitted lists. Choose Intelligence, Wisdom or Charisma. You can cast the 1st-level spell once per long rest without a slot, or using slots.",
         "选一个学院，从该学院候选中学习两个戏法及一个一环法术。智力、感知、魅力三选一作施法属性。一环法术每长休一次免费施放，也可花法术位。"),
        ("strixhaven-mascot", "Strixhaven Mascot", "斯翠海文吉祥物", "Level 4 and Strixhaven Initiate", "4 级且具有斯翠海文启蒙",
         "Learn Find Familiar as a ritual and gain your college mascot as a familiar option. You can trade an attack to let it attack and, once per long rest or with a slot, swap places within 60 feet.",
         "学会以仪式施放寻获魔宠，可选学院吉祥物作为魔宠。可放弃自己的一次攻击让它攻击，还可与 60 尺内的它换位，每长休一次免费使用，也可花法术位。"),
    ):
        upsert(conn, "feats", dict(id=identifier, index_key=identifier, source=code, name_en=en, name_zh=zh,
                                 prerequisite_en=req_en, prerequisite_zh=req_zh, description_en=desc_en,
                                 description_zh=desc_zh, url=locator))
        provenance(conn, "feat", identifier, document, locator)


def install_books(conn):
    for key, (_, title, _, year) in BOOKS.items():
        _, document, url = book_source(key)
        conn.execute(
            """INSERT INTO source_documents(id,title,edition,publisher,release_year,repository_url,notes)
               VALUES (?, ?, '5e 2014', 'Wizards of the Coast', ?, ?, 'Structured facts and authored bilingual summaries.')
               ON CONFLICT(id) DO NOTHING""", (document, title, year, url),
        )
    install_book_subclasses(conn)
    install_book_spells(conn)
    install_book_backgrounds(conn)
    install_book_ancestry_and_feats(conn)


def has_table(conn: sqlite3.Connection, name: str) -> bool:
    return conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone() is not None


def coverage(conn: sqlite3.Connection) -> dict:
    tables = ("equipment", "backgrounds", "monsters", "magic_item_rules", "basic_rules", "spells",
              "subclasses", "races", "feats")
    counts = {}
    for table in tables:
        if has_table(conn, table):
            fields = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
            source = "source" if "source" in fields else "'all'"
            counts[table] = dict(conn.execute(f"SELECT {source}, count(*) FROM {table} GROUP BY {source}"))
    checks = {
        "healing_potion": conn.execute("SELECT 1 FROM equipment WHERE id='potion-of-healing'").fetchone() is not None,
        "pirate": conn.execute("SELECT 1 FROM backgrounds WHERE id='pirate'").fetchone() is not None,
        "beast_master_candidates": conn.execute("SELECT count(*) FROM monsters WHERE creature_type='beast' "
                                               "AND size IN ('Tiny','Small','Medium') AND cr<=0.25 AND swarm=0").fetchone()[0]
                                   if has_table(conn, "monsters") else 0,
        "equipment_rules_missing_chinese": conn.execute(
            "SELECT count(*) FROM equipment WHERE source='phb2014' AND trim(coalesce(description_en,''))<>'' "
            "AND trim(coalesce(description_zh,''))=''").fetchone()[0],
    }
    missing_names = {}
    for table in ("monsters", "equipment"):
        if has_table(conn, table):
            missing_names[table] = [row[0] for row in conn.execute(f"SELECT id FROM {table} WHERE source='srd2014' "
                                                                "AND trim(coalesce(name_zh,''))='' ORDER BY id")]
    return {"counts_by_source": counts, "checks": checks, "missing_catalog_chinese_names": missing_names}


def install(conn: sqlite3.Connection) -> None:
    conn.executescript((ROOT / "schema" / "legacy_rule_catalogs.sql").read_text(encoding="utf-8"))
    with conn:
        install_reference(conn)
        install_equipment(conn)
        install_backgrounds(conn)
        fix_rule_text(conn)
        install_monsters(conn)
        install_magic_items(conn)
        install_books(conn)
        previous_row_factory = conn.row_factory
        conn.row_factory = None
        try:
            import_forms(conn, wild_shapes())
        finally:
            conn.row_factory = previous_row_factory
        invalid = conn.execute("PRAGMA foreign_key_check").fetchall()
        if invalid:
            raise RuntimeError(f"Foreign key violations: {invalid[:12]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    if not args.base.is_file() or args.base.resolve() == args.output.resolve():
        parser.error("--base must be an existing database distinct from --output")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="5e-catalogs-", dir=args.output.parent) as directory:
        staging = Path(directory) / "staged.db"
        shutil.copy2(args.base, staging)
        with closing(sqlite3.connect(staging)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys=ON")
            before = coverage(conn)
            install(conn)
            after = coverage(conn)
        os.replace(staging, args.output)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps({"before": before, "after": after}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(after["checks"], ensure_ascii=False))


if __name__ == "__main__":
    main()
