"""Validate the committed rules DB, with an optional fixed-source rebuild."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from import_phb2014 import non_phb_snapshot
from import_5e_catalogs import (CORE_BILINGUAL_FIELDS, MAGIC_HASH, MONSTER_HASH, RACE_DESCRIPTION_KEYS, core_bilingual_rows,
                               has_table, install as install_catalogs, verified_snapshot)
from import_wild_shape_forms import catalog as wild_shape_catalog, import_forms, verify_database as verify_wild_shape_database


ROOT = Path(__file__).resolve().parents[1]
DATABASE = ROOT / "data" / "generated" / "dnd5e.db"
REPORT = ROOT / "data" / "generated" / "phb2014_import_report.json"
CLASSPACK_REPORT = ROOT / "data" / "generated" / "classpack_translation_report.json"
VALIDATOR = ROOT / "scripts" / "validate_data.py"
IMPORTER = ROOT / "scripts" / "import_phb2014.py"
EXPECTED_COMMITS = {
    "aurora_commit": "4fc7b24e762599f45d2836f3fc7814658d407315",
    "fightclub_commit": "4b52afa535370f14759e420687c8cb46dc7fc6a0",
}
DEFAULT_SOURCE_CACHE = ROOT / "data" / "cache" / "verification-sources"
CLASSPACK_COMMIT = "1ab210ce3decbf4d3abe64161a5daffc669cb3ad"
EXPANSION_SOURCES = (
    "xgte2017", "tcoe2020", "mtof2018", "vgm2016",
    "motm2022", "ftod2021", "gotg2023",
)


def run(command: list[str]) -> None:
    print("+", " ".join(command), flush=True)
    subprocess.run(command, cwd=ROOT, check=True)


def check_provenance() -> None:
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    if report.get("status") != "ok" or report.get("errors"):
        raise RuntimeError("PHB 2014 import report is not clean")
    sources = report.get("sources", {})
    for key, expected in EXPECTED_COMMITS.items():
        if sources.get(key) != expected:
            raise RuntimeError(
                f"{key} must be pinned to {expected}, got {sources.get(key)!r}",
            )
    print("OK: import provenance is pinned to the reviewed source commits")


def check_foreign_keys(database: Path) -> None:
    connection = sqlite3.connect(database)
    try:
        violations = connection.execute("PRAGMA foreign_key_check").fetchall()
    finally:
        connection.close()
    if violations:
        raise RuntimeError(f"foreign key violations: {violations[:10]}")
    print(f"OK: foreign key check passed for {database}")


def check_expansion_translations(database: Path) -> None:
    report = json.loads(CLASSPACK_REPORT.read_text(encoding="utf-8"))
    if report.get("source_commit") != CLASSPACK_COMMIT or not report.get("applied"):
        raise RuntimeError("classpack translation report is not pinned/applied")
    if any(report.get("issues", {}).values()):
        raise RuntimeError("classpack translation report contains unresolved matches")

    audits = {
        "classes": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''",
        "subclasses": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''",
        "class_features": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''",
        "races": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''",
        "subraces": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''",
        "race_traits": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''",
        "backgrounds": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)='' OR feature_name_zh IS NULL OR trim(feature_name_zh)='' OR feature_desc_zh IS NULL OR trim(feature_desc_zh)=''",
        "feats": "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)='' OR (trim(coalesce(prerequisite_en,''))<>'' AND trim(coalesce(prerequisite_zh,''))='')",
        "spells": "name_zh IS NULL OR trim(name_zh)='' OR desc_zh IS NULL OR trim(desc_zh)='' OR (trim(coalesce(higher_level_en,''))<>'' AND trim(coalesce(higher_level_zh,''))='')",
    }
    placeholders = ",".join("?" for _ in EXPANSION_SOURCES)
    connection = sqlite3.connect(database)
    try:
        failures = []
        for table, condition in audits.items():
            count = connection.execute(
                f"SELECT count(*) FROM {table} WHERE source IN ({placeholders}) AND ({condition})",
                EXPANSION_SOURCES,
            ).fetchone()[0]
            if count:
                failures.append(f"{table}={count}")
    finally:
        connection.close()
    if failures:
        raise RuntimeError("missing expansion translations: " + ", ".join(failures))
    print("OK: all 1002 expansion rule rows have complete Chinese display fields")


def check_armor_properties(database: Path) -> None:
    equipment = json.loads((ROOT / "data/external/5e-SRD-Equipment.json").read_text(encoding="utf-8"))
    with closing(sqlite3.connect(database)) as connection:
        for item in equipment:
            if item.get("equipment_category", {}).get("index") != "armor":
                continue
            actual = connection.execute("SELECT stealth_disadvantage, str_minimum FROM equipment WHERE id=?", (item["index"],)).fetchone()
            expected = (int(bool(item.get("stealth_disadvantage"))), item.get("str_minimum", 0))
            if actual != expected:
                raise RuntimeError(f"Armor properties mismatch for {item['index']}: {actual} != {expected}")
    print("OK: all 2014 armor stealth and Strength properties match the fixed source")


def validate(database: Path) -> None:
    run([sys.executable, str(VALIDATOR), str(database)])
    check_foreign_keys(database)
    check_armor_properties(database)
    verify_wild_shape_database(database)
    with closing(sqlite3.connect(database)) as conn:
        if has_table(conn, "basic_rules"):
            verify_catalogs(conn)


def verify_catalogs(conn: sqlite3.Connection) -> None:
    display_fields = {**CORE_BILINGUAL_FIELDS, "feature_choices": "name", "feature_choice_options": "name"}
    for table, field in display_fields.items():
        identifier = "choice_id || '/' || option_id" if table == "feature_choice_options" else "id"
        missing = conn.execute(f"SELECT {identifier} FROM {table} WHERE trim(coalesce({field}_en,''))='' "
                               f"OR trim(coalesce({field}_zh,''))='' ORDER BY 1").fetchall()
        if missing:
            raise RuntimeError(f"Missing core bilingual catalog fields in {table}: {[row[0] for row in missing]}")
    for table, fields in (("races", tuple(f"{key}_desc" for key in RACE_DESCRIPTION_KEYS)),
                          ("backgrounds", ("tool_prof_desc",))):
        for field in fields:
            missing = conn.execute(f"SELECT id FROM {table} WHERE (trim(coalesce({field}_en,''))='') "
                                   f"<> (trim(coalesce({field}_zh,''))='') ORDER BY id").fetchall()
            if missing:
                raise RuntimeError(f"Unpaired bilingual field {table}.{field}: {[row[0] for row in missing]}")
    for table, identifier, en, zh in core_bilingual_rows():
        field = CORE_BILINGUAL_FIELDS[table]
        result = conn.execute(f"SELECT {field}_en, {field}_zh FROM {table} WHERE id=?", (identifier,)).fetchone()
        if not result or result[1] != zh or (en and result[0] != en):
            raise RuntimeError(f"Incorrect bilingual catalog text: {table}/{identifier}")
    monsters = verified_snapshot("5e-SRD-Monsters.json", MONSTER_HASH, 334)
    expected_monsters = {row["index"] for row in monsters}
    actual_monsters = {row[0] for row in conn.execute("SELECT id FROM monsters WHERE source='srd2014' AND trim(name_zh)<>''")}
    if expected_monsters != actual_monsters:
        raise RuntimeError("2014 monster catalog differs from the bilingual pinned index")
    check_monster_localization(conn)
    items = verified_snapshot("5e-SRD-Magic-Items.json", MAGIC_HASH, 362)
    projections = {base + ending for base in ("armor", "weapon") for ending in ("","-1","-2","-3")}
    expected_items = {row["index"] for row in items} - projections - {"potion-of-healing-common"}
    actual_items = {row[0] for row in conn.execute("SELECT equipment_id FROM magic_item_rules "
                                                 "JOIN equipment ON equipment.id=equipment_id WHERE trim(name_zh)<>''")}
    if expected_items != actual_items:
        raise RuntimeError("2014 magic item catalog differs from the bilingual pinned index")
    untranslated_items = [identifier for identifier, text in conn.execute("""
        SELECT equipment_id, description_zh FROM magic_item_rules JOIN equipment ON equipment.id=equipment_id
    """) if not re.search(r"[\u3400-\u9fff]", text or "")]
    if untranslated_items:
        raise RuntimeError(f"Missing 2014 magic item translations: {untranslated_items}")
    spot_checks = (
        ("healing potion", "SELECT 1 FROM equipment WHERE id='potion-of-healing' AND cost_cp=5000 AND weight=0.5"),
        ("pirate", "SELECT 1 FROM backgrounds WHERE id='pirate' AND feature_name_en='Bad Reputation'"),
        ("levelled exhaustion", "SELECT 1 FROM basic_rules WHERE id='exhaustion-levels' AND length(description_zh)>0"),
        ("wolf companion", "SELECT 1 FROM monsters WHERE id='wolf' AND creature_type='beast' AND cr<=0.25 AND swarm=0"),
        ("Strixhaven spells", "SELECT count(*)=5 FROM spells WHERE source='scc2021'"),
        ("Strixhaven student grants", """SELECT count(*)=5 FROM feature_grants g JOIN backgrounds b ON g.owner_id=b.id
           WHERE g.owner_type='background' AND g.granted_type='feat' AND g.granted_id='strixhaven-initiate' AND b.source='scc2021'
             AND (SELECT count(*) FROM feature_choices c WHERE c.owner_type='background' AND c.owner_id=b.id AND c.id LIKE '%--initiate-%')=3
             AND (SELECT count(*) FROM spell_lists s WHERE s.owner_type='background' AND s.owner_id=b.id AND s.access_type='expanded')=10"""),
        ("Wildemount lineage spell progression", """SELECT count(*)=2 FROM race_traits t JOIN subraces s ON s.id=t.subrace_id
           WHERE s.id IN ('egw2020-pallid-elf','egw2020-lotusden-halfling')
             AND (SELECT count(DISTINCT g.level) FROM feature_grants g WHERE g.owner_id=t.id AND g.owner_type='race_trait'
                  AND g.granted_type='spell' AND g.level IN (1,3,5) AND json_extract(g.condition_json, '$.spellcasting')='wis')=3"""),
        ("Dunamancy access", "SELECT 1 FROM spell_lists WHERE spell_id='gift-of-alacrity' AND owner_type='subclass' AND owner_id='chronurgy'"),
        ("arcana domain spells", "SELECT count(*)=10 FROM spell_lists WHERE owner_id='arcana' AND always_prepared=1"),
        ("Owlin body and ability choices", """SELECT count(*)=5 FROM feature_choices
          WHERE owner_type='race' AND owner_id='owlin' AND choice_type IN ('Ability','Size')"""),
        ("PHB variant equipment alternatives", """SELECT count(*)=2 FROM backgrounds
          WHERE id IN ('gladiator','guild-merchant') AND json_array_length(equipment_options_json)=1"""),
        ("Strixhaven feat colleges", """SELECT count(*)=5 FROM feature_choice_options
          WHERE choice_id='choice--legacy--strixhaven-initiate--college' AND option_type='college'"""),
        ("Strixhaven mascot college grants", """SELECT count(*)=5 FROM feature_grants g
          JOIN monsters m ON m.id=g.granted_id AND m.source='scc2021' AND m.cr=0.25
          WHERE g.owner_type='feat' AND g.owner_id='strixhaven-mascot' AND g.granted_type='grants'
            AND json_extract(g.condition_json, '$.formOf')='find-familiar'"""),
        ("spell scroll level 6", """SELECT 1 FROM equipment WHERE id='spell-scroll-6th'
          AND description_zh LIKE '%DC 17%+9%' AND description_en LIKE '%saving throw is 17%+9%'"""),
    )
    for name, query in spot_checks:
        result = conn.execute(query).fetchone()
        if not result or not result[0]:
            raise RuntimeError(f"2014 catalog regression: {name}")
    for kind, table in (("monster", "monsters"), ("basic_rule", "basic_rules")):
        if conn.execute(f"""SELECT 1 FROM {table} item LEFT JOIN entity_provenance p
                             ON p.entity_id=item.id AND p.entity_type=?
                             WHERE p.entity_id IS NULL LIMIT 1""", (kind,)).fetchone():
            raise RuntimeError(f"Missing source provenance in {table}")
    print("OK: 2014 catalogs match the source indexes and cross-table rule samples")


def check_monster_localization(conn: sqlite3.Connection) -> None:
    entries = conn.execute("SELECT id, stat_block_json, stat_block_zh_json FROM monsters WHERE source IN ('srd2014','scc2021')")
    sections = ("special_abilities", "actions", "bonus_actions", "reactions", "legendary_actions")
    mechanics = ("armor_class", "hit_points", "hit_points_roll", "speed", "senses", "challenge_rating",
                 "strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma", "xp", "proficiency_bonus")
    for identifier, original, translated in entries:
        if not translated:
            raise RuntimeError(f"Missing Chinese stat block: {identifier}")
        en, zh = json.loads(original), json.loads(translated)
        if any(en.get(key) != zh.get(key) for key in mechanics):
            raise RuntimeError(f"Localized stat block changed numeric data: {identifier}")
        for key in sections:
            expected, actual = en.get(key, []), zh.get(key, [])
            if len(expected) != len(actual):
                raise RuntimeError(f"Localized stat block section differs: {identifier}/{key}")
            for raw, localized in zip(expected, actual):
                if {k: v for k, v in raw.items() if k not in ("name", "desc")} != {
                        k: v for k, v in localized.items() if k not in ("name", "desc")}:
                    raise RuntimeError(f"Localized action changed mechanical fields: {identifier}/{key}/{raw['name']}")
                if not all(re.search(r"[\u3400-\u9fff]", localized[field]) for field in ("name", "desc")):
                    raise RuntimeError(f"Missing localized rule text: {identifier}/{key}/{raw['name']}")
    print("OK: 334 SRD and 5 Strixhaven monster stat blocks preserve structured mechanics in Chinese")


def magic_item_descriptions(conn: sqlite3.Connection) -> list[tuple]:
    return [tuple(row) for row in conn.execute("""
        SELECT equipment_id, description_en, description_zh FROM magic_item_rules
        JOIN equipment ON equipment.id=equipment_id ORDER BY equipment_id
    """)]


def rebuild(aurora: Path | None, fightclub: Path | None, database: Path = DATABASE) -> None:
    if aurora is None or fightclub is None:
        raise RuntimeError(
            "database rebuild needs --aurora/--fightclub or the "
            "AURORA_PATH/FIGHTCLUB_PATH environment variables",
        )
    with tempfile.TemporaryDirectory(prefix="dnd5e-rebuild-") as scratch:
        scratch_path = Path(scratch)
        rebuilt_database = scratch_path / "dnd5e.db"
        rebuilt_report = scratch_path / "phb2014_import_report.json"
        shutil.copy2(database, rebuilt_database)
        with closing(sqlite3.connect(rebuilt_database)) as connection:
            # Prove the new catalog is rebuildable, instead of merely preserving the copied table.
            connection.execute("DROP TABLE IF EXISTS wild_shape_forms")
            import_forms(connection, wild_shape_catalog())
            connection.commit()
            expansion_before = non_phb_snapshot(connection)
            item_descriptions = magic_item_descriptions(connection) if has_table(connection, "magic_item_rules") else []
        run([
            sys.executable,
            str(IMPORTER),
            "--aurora", str(aurora),
            "--fightclub", str(fightclub),
            "--db", str(rebuilt_database),
            "--report", str(rebuilt_report),
            "--aurora-commit", EXPECTED_COMMITS["aurora_commit"],
            "--fightclub-commit", EXPECTED_COMMITS["fightclub_commit"],
            "--no-backup",
        ])
        rebuilt = json.loads(rebuilt_report.read_text(encoding="utf-8"))
        with closing(sqlite3.connect(rebuilt_database)) as connection:
            expansion_after = non_phb_snapshot(connection)
        changed_tables = [table for table, rows in expansion_before.items()
                          if expansion_after.get(table) != rows]
        if changed_tables:
            raise RuntimeError("rebuild changed expansion content: " + ", ".join(changed_tables))
        check_expansion_translations(rebuilt_database)
        if rebuilt.get("status") != "ok" or rebuilt.get("errors"):
            raise RuntimeError("rebuilt database import report is not clean")
        committed = json.loads(REPORT.read_text(encoding="utf-8"))
        if rebuilt.get("counts") != committed.get("counts"):
            raise RuntimeError(
                "rebuilt database counts differ from the committed report: "
                f"{rebuilt.get('counts')} != {committed.get('counts')}",
            )
        with closing(sqlite3.connect(rebuilt_database)) as connection:
            if has_table(connection, "basic_rules"):
                connection.row_factory = sqlite3.Row
                connection.execute("PRAGMA foreign_keys=ON")
                expected = {
                    table: sorted(tuple(row) for row in connection.execute(f"SELECT * FROM {table}"))
                    for table in ("basic_rules", "monsters", "magic_item_rules")
                }
                connection.execute("""UPDATE equipment SET description_en=NULL, description_zh=NULL
                                     WHERE id IN (SELECT equipment_id FROM magic_item_rules)""")
                for table, identifier, en, _ in core_bilingual_rows():
                    field = CORE_BILINGUAL_FIELDS[table]
                    fields = f"{field}_en=NULL, {field}_zh=NULL" if en else f"{field}_zh=NULL"
                    connection.execute(f"UPDATE {table} SET {fields} WHERE id=?", (identifier,))
                for table in ("magic_item_rules", "monsters", "basic_rules"):
                    connection.execute(f"DELETE FROM {table}")
                connection.commit()
                for _ in range(2):
                    install_catalogs(connection)
                    for table, rows in expected.items():
                        actual = sorted(tuple(row) for row in connection.execute(f"SELECT * FROM {table}"))
                        if actual != rows:
                            raise RuntimeError(f"2014 catalog rebuild differed in {table}")
                    if magic_item_descriptions(connection) != item_descriptions:
                        raise RuntimeError("2014 catalog rebuild changed magic item descriptions")
        validate(rebuilt_database)
        print("OK: fixed-source database rebuild passed in an isolated directory")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rebuild", action="store_true")
    parser.add_argument("--db", type=Path, default=Path(os.environ.get("DND5E_DB_PATH") or DATABASE))
    parser.add_argument(
        "--aurora",
        type=Path,
        default=(
            Path(os.environ["AURORA_PATH"])
            if "AURORA_PATH" in os.environ
            else (
                DEFAULT_SOURCE_CACHE / "aurora-fixed"
                if (DEFAULT_SOURCE_CACHE / "aurora-fixed").exists()
                else None
            )
        ),
    )
    parser.add_argument(
        "--fightclub",
        type=Path,
        default=(
            Path(os.environ["FIGHTCLUB_PATH"])
            if "FIGHTCLUB_PATH" in os.environ
            else (
                DEFAULT_SOURCE_CACHE / "fightclub-fixed"
                if (DEFAULT_SOURCE_CACHE / "fightclub-fixed").exists()
                else None
            )
        ),
    )
    args = parser.parse_args()

    check_provenance()
    check_expansion_translations(args.db)
    validate(args.db)
    if args.rebuild:
        rebuild(args.aurora, args.fightclub, args.db)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
