#!/usr/bin/env python3
"""Cross-check expansion index metadata against a pinned 5etools snapshot.

This validator intentionally compares only compact, factual index metadata:
entity names, source books, subclass ownership/unlock levels, and spell
level/school. It does not copy or compare copyrighted rules text.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sqlite3
import unicodedata
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "generated" / "dnd5e.db"
DEFAULT_EXTERNAL_DIR = (
    ROOT / "data" / "cache" / "verification-sources" / "5etools-src"
)
DEFAULT_REPORT = ROOT / "data" / "generated" / "expansion_validation_report.json"

EXTERNAL_REPOSITORY = "https://github.com/5etools-mirror-3/5etools-src"
EXTERNAL_COMMIT = "302acbe2a868b830f9f2d827048bc16ec40d437d"
EXTERNAL_VERSION = "v2.35.0"

BOOKS = {
    "XGE": {
        "local": "xgte2017",
        "title": "Xanathar's Guide to Everything",
        "title_zh": "珊娜萨的万事指南",
    },
    "TCE": {
        "local": "tcoe2020",
        "title": "Tasha's Cauldron of Everything",
        "title_zh": "塔莎的万事坩埚",
    },
    "MTF": {
        "local": "mtof2018",
        "title": "Mordenkainen's Tome of Foes",
        "title_zh": "魔邓肯的众敌卷册",
    },
    "VGM": {
        "local": "vgm2016",
        "title": "Volo's Guide to Monsters",
        "title_zh": "瓦罗的怪物指南",
    },
    "MPMM": {
        "local": "motm2022",
        "title": "Mordenkainen Presents: Monsters of the Multiverse",
        "title_zh": "魔邓肯巨献：多元宇宙的怪物",
    },
    "FTD": {
        "local": "ftod2021",
        "title": "Fizban's Treasury of Dragons",
        "title_zh": "费资本的巨龙宝库",
    },
    "BGG": {
        "local": "gotg2023",
        "title": "Bigby Presents: Glory of the Giants",
        "title_zh": "毕格比巨献：巨人之荣耀",
    },
}

REQUIRED_FILES = {
    "backgrounds": "data__backgrounds.json",
    "feats": "data__feats.json",
    "races": "data__races.json",
    "spells_ftd": "data__spells__spells-ftd.json",
    "spells_tce": "data__spells__spells-tce.json",
    "spells_xge": "data__spells__spells-xge.json",
}

CLASS_FILES = (
    "artificer",
    "barbarian",
    "bard",
    "cleric",
    "druid",
    "fighter",
    "monk",
    "paladin",
    "ranger",
    "rogue",
    "sorcerer",
    "warlock",
    "wizard",
)

SCHOOL_BY_CODE = {
    "A": "abjuration",
    "C": "conjuration",
    "D": "divination",
    "E": "enchantment",
    "V": "evocation",
    "I": "illusion",
    "N": "necromancy",
    "T": "transmutation",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--external-dir", type=Path, default=DEFAULT_EXTERNAL_DIR)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalize_name(value: str) -> str:
    value = unicodedata.normalize("NFKD", value)
    value = value.replace("’", "'").replace("–", "-").replace("—", "-")
    return " ".join(re.sub(r"[^a-z0-9]+", " ", value.lower()).split())


def canonical_name(entity: str, value: str) -> str:
    normalized = normalize_name(value)
    if entity == "subclasses" and normalized.startswith("the "):
        normalized = normalized[4:]

    aliases = {
        ("subclasses", "circle of the dreams"): "circle of dreams",
        ("subraces", "tiefling baalzebub"): "tiefling baalzebul",
    }
    return aliases.get((entity, normalized), normalized)


def external_subrace_name(row: dict[str, Any]) -> str:
    race = row.get("raceName", "")
    name = row["name"]
    if race == "Aasimar":
        return f"{name} Aasimar"
    if race == "Genasi":
        return f"{name} Genasi"
    if race == "Tiefling":
        return f"Tiefling ({name})"
    if race == "Elf" and name == "Sea":
        return "Sea Elf"
    if race == "Gnome" and name == "Deep":
        return "Deep Gnome"
    return name


def subclass_unlock_level(row: dict[str, Any]) -> int | None:
    levels: list[int] = []
    for reference in row.get("subclassFeatures", []):
        try:
            levels.append(int(reference.rsplit("|", 1)[-1]))
        except (TypeError, ValueError):
            continue
    return min(levels) if levels else None


def add_entity(
    target: dict[str, dict[str, dict[str, dict[str, Any]]]],
    source: str,
    entity: str,
    name: str,
    metadata: dict[str, Any] | None = None,
) -> None:
    if source not in BOOKS:
        return
    key = canonical_name(entity, name)
    record = {"name": name}
    if metadata:
        record.update(metadata)
    target[source][entity][key] = record


def load_external(external_dir: Path) -> tuple[dict[str, Any], list[dict[str, str]]]:
    paths = {key: external_dir / value for key, value in REQUIRED_FILES.items()}
    paths.update(
        {
            f"class_{class_name}": external_dir
            / f"data__class__class-{class_name}.json"
            for class_name in CLASS_FILES
        }
    )
    missing = [str(path) for path in paths.values() if not path.exists()]
    if missing:
        raise FileNotFoundError("Missing external snapshot files:\n" + "\n".join(missing))

    result: dict[str, dict[str, dict[str, dict[str, Any]]]] = defaultdict(
        lambda: defaultdict(dict)
    )

    backgrounds = load_json(paths["backgrounds"])["background"]
    for row in backgrounds:
        add_entity(result, row.get("source", ""), "backgrounds", row["name"])

    feats = load_json(paths["feats"])["feat"]
    for row in feats:
        add_entity(result, row.get("source", ""), "feats", row["name"])

    race_data = load_json(paths["races"])
    for row in race_data["race"]:
        add_entity(result, row.get("source", ""), "races", row["name"])
    for row in race_data["subrace"]:
        if row.get("source") not in BOOKS:
            continue
        add_entity(
            result,
            row.get("source", ""),
            "subraces",
            external_subrace_name(row),
            {"parent_race": row.get("raceName")},
        )

    for key in ("spells_ftd", "spells_tce", "spells_xge"):
        for row in load_json(paths[key])["spell"]:
            add_entity(
                result,
                row.get("source", ""),
                "spells",
                row["name"],
                {
                    "level": row.get("level"),
                    "school": SCHOOL_BY_CODE.get(row.get("school"), row.get("school")),
                },
            )

    for class_name in CLASS_FILES:
        class_data = load_json(paths[f"class_{class_name}"])
        for row in class_data.get("class", []):
            if row.get("source") not in BOOKS or row.get("edition") == "one":
                continue
            add_entity(
                result,
                row["source"],
                "classes",
                row["name"],
                {
                    "id": normalize_name(row["name"]).replace(" ", "-"),
                    "hit_die": row.get("hd", {}).get("faces"),
                    "spellcasting_ability": row.get("spellcastingAbility"),
                },
            )

        for row in class_data.get("subclass", []):
            if row.get("source") not in BOOKS:
                continue
            # Current files also contain compatibility copies attached to the
            # 2024 classes. Validate the 2014 expansion definitions only.
            if row.get("classSource") == "XPHB" or row.get("edition") == "one":
                continue
            if not row.get("subclassFeatures"):
                continue
            add_entity(
                result,
                row["source"],
                "subclasses",
                row["name"],
                {
                    "class_id": normalize_name(row["className"]).replace(" ", "-"),
                    "unlock_level": subclass_unlock_level(row),
                },
            )

    manifests = [
        {
            "file": path.name,
            "sha256": sha256(path),
        }
        for path in sorted(paths.values(), key=lambda item: item.name)
    ]
    return result, manifests


def load_local(db_path: Path) -> dict[str, Any]:
    result: dict[str, dict[str, dict[str, dict[str, Any]]]] = defaultdict(
        lambda: defaultdict(dict)
    )
    queries = {
        "classes": "SELECT source, name_en, id, hit_die, spellcasting_ability_id FROM classes",
        "subclasses": (
            "SELECT source, name_en, class_id, unlock_level FROM subclasses"
        ),
        "races": "SELECT source, name_en FROM races",
        "subraces": "SELECT source, name_en, race_id FROM subraces",
        "backgrounds": "SELECT source, name_en FROM backgrounds",
        "feats": "SELECT source, name_en FROM feats",
        "spells": "SELECT source, name_en, level, school_id FROM spells",
    }
    with sqlite3.connect(db_path) as connection:
        connection.row_factory = sqlite3.Row
        for entity, query in queries.items():
            for row in connection.execute(query):
                source = row["source"]
                external_source = next(
                    (code for code, book in BOOKS.items() if book["local"] == source),
                    None,
                )
                if external_source is None:
                    continue
                metadata: dict[str, Any] = {}
                if entity == "classes":
                    metadata = {
                        "id": row["id"],
                        "hit_die": row["hit_die"],
                        "spellcasting_ability": row["spellcasting_ability_id"],
                    }
                elif entity == "subclasses":
                    metadata = {
                        "class_id": row["class_id"],
                        "unlock_level": row["unlock_level"],
                    }
                elif entity == "subraces":
                    metadata = {"parent_race_id": row["race_id"]}
                elif entity == "spells":
                    metadata = {"level": row["level"], "school": row["school_id"]}
                add_entity(
                    result,
                    external_source,
                    entity,
                    row["name_en"],
                    metadata,
                )
    return result


def compare(external: dict[str, Any], local: dict[str, Any]) -> dict[str, Any]:
    results: dict[str, Any] = {}
    summary = {
        "external_entities": 0,
        "local_entities": 0,
        "matched_entities": 0,
        "missing_local": 0,
        "local_only": 0,
        "metadata_mismatches": 0,
        "name_variants": 0,
    }

    metadata_fields = {
        "classes": ("id", "hit_die", "spellcasting_ability"),
        "subclasses": ("class_id", "unlock_level"),
        "spells": ("level", "school"),
    }

    for source, book in BOOKS.items():
        source_result: dict[str, Any] = {
            "title": book["title"],
            "title_zh": book["title_zh"],
            "local_source": book["local"],
            "entities": {},
        }
        entity_names = sorted(set(external[source]) | set(local[source]))
        for entity in entity_names:
            expected = external[source][entity]
            actual = local[source][entity]
            expected_keys = set(expected)
            actual_keys = set(actual)
            common_keys = expected_keys & actual_keys

            missing = [expected[key]["name"] for key in sorted(expected_keys - actual_keys)]
            local_only = [actual[key]["name"] for key in sorted(actual_keys - expected_keys)]
            name_variants = []
            mismatches = []
            for key in sorted(common_keys):
                expected_row = expected[key]
                actual_row = actual[key]
                if normalize_name(expected_row["name"]) != normalize_name(actual_row["name"]):
                    name_variants.append(
                        {
                            "external": expected_row["name"],
                            "local": actual_row["name"],
                        }
                    )
                for field in metadata_fields.get(entity, ()):
                    if expected_row.get(field) != actual_row.get(field):
                        mismatches.append(
                            {
                                "name": expected_row["name"],
                                "field": field,
                                "external": expected_row.get(field),
                                "local": actual_row.get(field),
                            }
                        )

            entity_result = {
                "external_count": len(expected_keys),
                "local_count": len(actual_keys),
                "matched_count": len(common_keys),
                "missing_local": missing,
                "local_only": local_only,
                "name_variants": name_variants,
                "metadata_mismatches": mismatches,
            }
            source_result["entities"][entity] = entity_result
            summary["external_entities"] += len(expected_keys)
            summary["local_entities"] += len(actual_keys)
            summary["matched_entities"] += len(common_keys)
            summary["missing_local"] += len(missing)
            summary["local_only"] += len(local_only)
            summary["metadata_mismatches"] += len(mismatches)
            summary["name_variants"] += len(name_variants)
        results[book["local"]] = source_result

    summary["status"] = (
        "match"
        if not (
            summary["missing_local"]
            or summary["local_only"]
            or summary["metadata_mismatches"]
        )
        else "differences_found"
    )
    return {"summary": summary, "books": results}


def main() -> int:
    args = parse_args()
    external, manifests = load_external(args.external_dir)
    local = load_local(args.db)
    comparison = compare(external, local)
    report = {
        "generated_on": date.today().isoformat(),
        "scope": (
            "Index metadata only: names, source membership, subclass ownership/"
            "unlock level, and spell level/school. Rules text is excluded."
        ),
        "membership_policy": (
            "Count playable entities included in each target book, including "
            "reprints; do not limit membership to first publication source."
        ),
        "external_source": {
            "repository": EXTERNAL_REPOSITORY,
            "commit": EXTERNAL_COMMIT,
            "version": EXTERNAL_VERSION,
            "files": manifests,
        },
        "local_database": {
            "path": str(args.db.resolve()),
            "sha256": sha256(args.db),
        },
        **comparison,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    summary = report["summary"]
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print(f"Report: {args.report.resolve()}")
    return 0 if summary["status"] == "match" else 1


if __name__ == "__main__":
    raise SystemExit(main())
