"""Validate the committed rules DB, with an optional fixed-source rebuild."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATABASE = ROOT / "data" / "generated" / "dnd5e.db"
REPORT = ROOT / "data" / "generated" / "phb2014_import_report.json"
VALIDATOR = ROOT / "scripts" / "validate_data.py"
IMPORTER = ROOT / "scripts" / "import_phb2014.py"
EXPECTED_COMMITS = {
    "aurora_commit": "4fc7b24e762599f45d2836f3fc7814658d407315",
    "fightclub_commit": "4b52afa535370f14759e420687c8cb46dc7fc6a0",
}
DEFAULT_SOURCE_CACHE = ROOT / "data" / "cache" / "verification-sources"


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


def validate(database: Path) -> None:
    run([sys.executable, str(VALIDATOR), str(database)])
    check_foreign_keys(database)


def rebuild(aurora: Path | None, fightclub: Path | None) -> None:
    if aurora is None or fightclub is None:
        raise RuntimeError(
            "database rebuild needs --aurora/--fightclub or the "
            "AURORA_PATH/FIGHTCLUB_PATH environment variables",
        )
    with tempfile.TemporaryDirectory(prefix="dnd5e-rebuild-") as scratch:
        scratch_path = Path(scratch)
        rebuilt_database = scratch_path / "dnd5e.db"
        rebuilt_report = scratch_path / "phb2014_import_report.json"
        shutil.copy2(DATABASE, rebuilt_database)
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
        if rebuilt.get("status") != "ok" or rebuilt.get("errors"):
            raise RuntimeError("rebuilt database import report is not clean")
        committed = json.loads(REPORT.read_text(encoding="utf-8"))
        if rebuilt.get("counts") != committed.get("counts"):
            raise RuntimeError(
                "rebuilt database counts differ from the committed report: "
                f"{rebuilt.get('counts')} != {committed.get('counts')}",
            )
        validate(rebuilt_database)
        print("OK: fixed-source database rebuild passed in an isolated directory")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rebuild", action="store_true")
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
    validate(DATABASE)
    if args.rebuild:
        rebuild(args.aurora, args.fightclub)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
