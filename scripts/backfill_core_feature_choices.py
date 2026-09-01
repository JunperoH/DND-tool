#!/usr/bin/env python3
"""Backfill database-driven choices for core PHB class features."""

from __future__ import annotations

import argparse
import json
import shutil
import sqlite3
from datetime import datetime
from pathlib import Path

from import_phb2014 import (
    DEFAULT_DB,
    EXTENSION_SCHEMA,
    backfill_character_creation_choices,
    backfill_core_class_feature_choices,
    backfill_core_rule_effects,
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--no-backup", action="store_true")
    parser.add_argument(
        "--report",
        type=Path,
        default=DEFAULT_DB.with_name("phb2014_import_report.json"),
    )
    args = parser.parse_args()

    if not args.db.exists():
        raise FileNotFoundError(args.db)

    backup_path: Path | None = None
    if not args.no_backup:
        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup_path = args.db.with_name(
            f"{args.db.name}.backup-core-choices-{timestamp}"
        )
        shutil.copy2(args.db, backup_path)

    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        conn.executescript(EXTENSION_SCHEMA.read_text(encoding="utf-8"))
        conn.execute("BEGIN")
        backfill = backfill_core_class_feature_choices(conn)
        effect_backfill = backfill_core_rule_effects(conn)
        creation_backfill = backfill_character_creation_choices(conn)
        counts = {
            "feature_choices": conn.execute(
                "SELECT COUNT(*) FROM feature_choices"
            ).fetchone()[0],
            "choice_options": conn.execute(
                "SELECT COUNT(*) FROM feature_choice_options"
            ).fetchone()[0],
            "rule_effects": conn.execute(
                "SELECT COUNT(*) FROM rule_effects"
            ).fetchone()[0],
        }
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    if args.report.exists():
        report = json.loads(args.report.read_text(encoding="utf-8"))
        report.setdefault("counts", {}).update(counts)
        report["core_feature_choice_backfill"] = {
            **backfill,
            "status": "ok",
        }
        report["creation_choice_backfill"] = {
            **creation_backfill,
            "status": "ok",
        }
        report["core_rule_effect_backfill"] = {
            **effect_backfill,
            "status": "ok",
        }
        args.report.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    print(
        json.dumps(
            {
                "status": "ok",
                "database": str(args.db),
                "backup": str(backup_path) if backup_path else None,
                "backfill": backfill,
                "creation_backfill": creation_backfill,
                "effect_backfill": effect_backfill,
                "counts": counts,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
