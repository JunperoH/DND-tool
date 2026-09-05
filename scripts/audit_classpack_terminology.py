#!/usr/bin/env python3
"""Compare localized entity names with a pinned HJSmile/classpack checkout.

This is intentionally read-only.  It compares user-visible Chinese names, not
full prose descriptions, and records ambiguity instead of guessing when the
upstream pack contains multiple translations for the same English label.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

import import_classpack_translations as classpack


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "generated" / "dnd5e.db"
DEFAULT_REPORT = ROOT / "data" / "generated" / "classpack_terminology_audit.json"
DEFAULT_SEED = ROOT / "data" / "seeds" / "expansion_translations.json"

PRIMARY_TABLES = tuple(classpack.EXPECTED_PACKS)
AUTHORITATIVE_TABLES = PRIMARY_TABLES + ("equipment",)
REFERENCE_TABLES = (
    "ability_scores",
    "skills",
    "languages",
    "conditions",
    "damage_types",
    "magic_schools",
    "weapon_properties",
    "equipment_categories",
    "feature_choices",
    "feature_choice_options",
)

EXPECTED_GENERIC_PACKS = {
    "equipment": {"itempack"},
    "equipment_categories": {"itempack"},
}


@dataclass(frozen=True)
class Label:
    label: str
    name_zh: str
    source: str | None
    pack: str
    locator: str
    identifier: str


def table_exists(conn: sqlite3.Connection, table: str) -> bool:
    return conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
    ).fetchone() is not None


def table_columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {str(row[1]) for row in conn.execute(f"PRAGMA table_info({table})")}


def named_rows(conn: sqlite3.Connection, table: str) -> list[sqlite3.Row]:
    columns = table_columns(conn, table)
    selected = ["id", "name_en", "name_zh"]
    selected.append("source" if "source" in columns else "NULL AS source")
    if table == "class_features":
        selected.extend(["class_id", "subclass_id", "level"])
    elif table == "race_traits":
        selected.extend(["race_id", "subrace_id", "level_req AS level"])
    return conn.execute(
        f"SELECT {','.join(selected)} FROM {table} ORDER BY id"
    ).fetchall()


def iter_upstream_labels(packs_root: Path) -> Iterable[Label]:
    for pack_dir in sorted(path for path in packs_root.iterdir() if path.is_dir()):
        for path in pack_dir.rglob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if path.name == "_Folder.json" or data.get("type") == "Folder":
                continue
            label = str(data.get("name") or "")
            name_zh = classpack.chinese_name(label)
            if not label or not name_zh or len(name_zh) > 60 or len(label) > 240:
                continue
            system = classpack.system_dict(data)
            identifier = str(system.get("identifier") or "")
            locator = str(path.relative_to(packs_root)).replace("\\", "/")
            yield Label(
                label=label,
                name_zh=name_zh,
                source=classpack.source_from_values(
                    classpack.source_value(data), locator
                ),
                pack=pack_dir.name,
                locator=locator,
                identifier=identifier,
            )


def build_label_index(labels: Iterable[Label]) -> dict[str, list[Label]]:
    result: dict[str, list[Label]] = {}
    for label in labels:
        keys = classpack.comparable_keys(label.label)
        keys.update(classpack.comparable_keys(label.identifier))
        for key in keys:
            result.setdefault(key, []).append(label)
    return result


def generic_candidates(
    index: dict[str, list[Label]], table: str, row: sqlite3.Row
) -> list[Label]:
    pool: set[Label] = set()
    for key in classpack.comparable_keys(str(row["name_en"])):
        pool.update(index.get(key, []))
    if not pool:
        return []
    expected_packs = EXPECTED_GENERIC_PACKS.get(table, set())
    ranked: list[tuple[int, Label]] = []
    for candidate in pool:
        score = 0
        if row["source"] and candidate.source == row["source"]:
            score += 120
        elif row["source"] and candidate.source is not None:
            score -= 20
        if candidate.pack in expected_packs:
            score += 30
        ranked.append((score, candidate))
    best_score = max(score for score, _candidate in ranked)
    return [candidate for score, candidate in ranked if score == best_score]


def primary_candidates(
    candidate_index: classpack.CandidateIndex,
    conn: sqlite3.Connection,
    table: str,
    row: sqlite3.Row,
) -> list[Label]:
    match, best = classpack.find_match(candidate_index, conn, table, row)
    chosen = [match] if match else best
    labels: list[Label] = []
    for item in chosen:
        if item is None:
            continue
        name_zh = classpack.chinese_name(item.candidate.label)
        if not name_zh or len(name_zh) > 60 or len(item.candidate.label) > 240:
            continue
        labels.append(Label(
            label=item.candidate.label,
            name_zh=name_zh,
            source=item.candidate.source,
            pack=item.candidate.pack,
            locator=item.candidate.locator,
            identifier=item.candidate.identifier,
        ))
    return labels


def normalized_zh(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "")
    return "".join(
        character
        for character in value
        if not character.isspace()
        and not unicodedata.category(character).startswith(("P", "Z"))
    )


def classify(current: str, candidates: list[Label]) -> tuple[str, list[str]]:
    translations = sorted({candidate.name_zh for candidate in candidates})
    if not translations:
        return "not_found", []
    if current in translations:
        return "exact", translations
    normalized = normalized_zh(current)
    if any(normalized == normalized_zh(value) for value in translations):
        return "format_only", translations
    if len(normalized) >= 2 and any(
        normalized in normalized_zh(value) or normalized_zh(value) in normalized
        for value in translations
    ):
        return "structural_variant", translations
    if len(translations) == 1:
        return "different", translations
    return "ambiguous", translations


def seed_alignment(conn: sqlite3.Connection, seed_path: Path) -> dict[str, Any]:
    if not seed_path.exists():
        return {"available": False, "checked": 0, "mismatches": []}
    seed = json.loads(seed_path.read_text(encoding="utf-8"))
    checked = 0
    mismatches: list[dict[str, str]] = []
    for table, records in seed.get("tables", {}).items():
        if not table_exists(conn, table):
            continue
        columns = table_columns(conn, table)
        for record in records:
            expected = record.get("name_zh")
            if expected is None or "name_zh" not in columns:
                continue
            checked += 1
            row = conn.execute(
                f"SELECT name_zh FROM {table} WHERE id=?", (record["id"],)
            ).fetchone()
            actual = None if row is None else row[0]
            if actual != expected:
                mismatches.append({
                    "table": table,
                    "id": str(record["id"]),
                    "current": "" if actual is None else str(actual),
                    "seed": str(expected),
                })
    return {
        "available": True,
        "checked": checked,
        "mismatch_count": len(mismatches),
        "mismatches": mismatches,
    }


def audit(source_root: Path, db_path: Path, seed_path: Path) -> dict[str, Any]:
    classpack.verify_source_commit(source_root)
    # The expansion importer did not need a PHB marker, but the whole-database
    # audit does.  Adding it here makes repeated English feature names select
    # the core-rules entry instead of an unrelated later-book variant.
    classpack.SOURCE_MARKERS.setdefault("phb", "phb2014")
    packs_root = classpack.resolve_packs_root(source_root)
    candidates = classpack.load_candidates(packs_root)
    candidate_index = classpack.build_candidate_index(candidates)
    label_index = build_label_index(iter_upstream_labels(packs_root))

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        by_table: dict[str, dict[str, int]] = {}
        differences: list[dict[str, Any]] = []
        ambiguities: list[dict[str, Any]] = []
        summary = {
            "total": 0,
            "exact": 0,
            "format_only": 0,
            "structural_variant": 0,
            "different": 0,
            "ambiguous": 0,
            "not_found": 0,
        }
        for table in AUTHORITATIVE_TABLES:
            if not table_exists(conn, table):
                continue
            columns = table_columns(conn, table)
            if not {"id", "name_en", "name_zh"}.issubset(columns):
                continue
            table_counts = {key: 0 for key in summary}
            for row in named_rows(conn, table):
                summary["total"] += 1
                table_counts["total"] += 1
                direct = (
                    primary_candidates(candidate_index, conn, table, row)
                    if table in PRIMARY_TABLES
                    else []
                )
                if not direct:
                    direct = generic_candidates(label_index, table, row)
                status, translations = classify(str(row["name_zh"] or ""), direct)
                summary[status] += 1
                table_counts[status] += 1
                if status in {"different", "format_only", "structural_variant"}:
                    differences.append({
                        "table": table,
                        "id": str(row["id"]),
                        "source": row["source"],
                        "name_en": str(row["name_en"]),
                        "current_zh": str(row["name_zh"] or ""),
                        "classpack_zh": translations,
                        "status": status,
                        "locators": sorted({item.locator for item in direct}),
                    })
                elif status == "ambiguous":
                    ambiguities.append({
                        "table": table,
                        "id": str(row["id"]),
                        "source": row["source"],
                        "name_en": str(row["name_en"]),
                        "current_zh": str(row["name_zh"] or ""),
                        "classpack_zh": translations,
                        "locators": sorted({item.locator for item in direct}),
                    })
            by_table[table] = table_counts

        reference_tables: dict[str, dict[str, int]] = {}
        for table in REFERENCE_TABLES:
            if not table_exists(conn, table):
                continue
            columns = table_columns(conn, table)
            if not {"id", "name_en", "name_zh"}.issubset(columns):
                continue
            rows = named_rows(conn, table)
            reference_tables[table] = {
                "total": len(rows),
                "translated": sum(bool(row["name_zh"]) for row in rows),
                "missing_zh": sum(not bool(row["name_zh"]) for row in rows),
            }
        return {
            "source_repository": "https://github.com/HJSmile/classpack",
            "source_commit": classpack.PINNED_COMMIT,
            "scope": (
                "Authoritative top-level entity name_zh fields in class/race/"
                "background/feat/spell/equipment packs; prose descriptions excluded."
            ),
            "summary": summary,
            "by_table": by_table,
            "reference_tables_not_compared": reference_tables,
            "reference_note": (
                "HJSmile/classpack has no standalone controlled-vocabulary table "
                "for these database tables, so incidental word matches are not "
                "treated as authoritative translations."
            ),
            "differences": differences,
            "ambiguities": ambiguities,
            "expansion_seed_alignment": seed_alignment(conn, seed_path),
        }
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_root", type=Path)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--seed", type=Path, default=DEFAULT_SEED)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()

    report = audit(args.source_root.resolve(), args.db.resolve(), args.seed.resolve())
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    print(f"report={args.report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
