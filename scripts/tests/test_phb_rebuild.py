"""PHB rebuilding stays strict while retaining installed expansion content."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import shutil
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import import_phb2014 as phb  # noqa: E402
import verify_database as verification  # noqa: E402

DATABASE = ROOT / "data/generated/dnd5e.db"
REPORT = ROOT / "data/generated/phb2014_import_report.json"
AURORA = verification.DEFAULT_SOURCE_CACHE / "aurora-fixed"
FIGHTCLUB = verification.DEFAULT_SOURCE_CACHE / "fightclub-fixed"


def memory_copy() -> sqlite3.Connection:
    connection = sqlite3.connect(":memory:")
    with contextlib.closing(sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True)) as source:
        source.backup(connection)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys=ON")
    return connection


def import_temporary(database: Path, report: Path) -> int:
    argv = [
        "import_phb2014.py", "--aurora", str(AURORA), "--fightclub", str(FIGHTCLUB),
        "--db", str(database), "--report", str(report), "--no-backup",
        "--aurora-commit", verification.EXPECTED_COMMITS["aurora_commit"],
        "--fightclub-commit", verification.EXPECTED_COMMITS["fightclub_commit"],
    ]
    with patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()):
        return phb.main()


class PhbRebuildTests(unittest.TestCase):
    def setUp(self) -> None:
        self.connection = memory_copy()
        self.addCleanup(self.connection.close)
        self.expected = json.loads(REPORT.read_text(encoding="utf-8"))["counts"]

    def test_expanded_database_has_the_exact_original_phb_projection(self) -> None:
        summary, errors = phb.validate(self.connection)
        self.assertEqual(errors, [])
        self.assertEqual(summary["counts"], self.expected)
        self.assertEqual(summary["counts"]["choice_options"], 556)
        self.assertEqual(summary["samples"]["elf"]["subraces"], ["drow", "high-elf", "wood-elf"])
        # The expansion importer also fills this formerly dynamic PHB group.
        supplemental = self.connection.execute(
            "SELECT option_id FROM feature_choice_options WHERE "
            "choice_id='choice--class-feature--additional-fighting-style--10--1' "
            "AND option_id IN (SELECT id FROM class_features WHERE source='phb2014')"
        ).fetchall()
        self.assertEqual(len(supplemental), 6)
        preserved = phb.non_phb_snapshot(self.connection)["feature_choice_options"]
        self.assertTrue(all(any(row[2] == item[0] and row[0].endswith('additional-fighting-style--10--1')
                                for row in preserved) for item in supplemental))

    def test_missing_phb_option_is_not_masked_by_expansion_options(self) -> None:
        self.connection.execute(
            "DELETE FROM feature_choice_options WHERE choice_id='choice--core--fighter-fighting-style--1' "
            "AND option_id='fighter-fighting-style-archery'"
        )
        _, errors = phb.validate(self.connection)
        self.assertTrue(any("核心职业选择不完整" in error and "218" in error for error in errors), errors)

    def test_missing_phb_elf_is_not_masked_by_expansion_subraces(self) -> None:
        self.connection.execute("DELETE FROM subraces WHERE id='high-elf'")
        _, errors = phb.validate(self.connection)
        self.assertTrue(any("phb_subraces" in error for error in errors), errors)
        self.assertTrue(any("精灵亚种错误" in error for error in errors), errors)

    @unittest.skipUnless(AURORA.exists() and FIGHTCLUB.exists(), "fixed source cache is required")
    def test_two_imports_preserve_every_expansion_row_and_leave_inputs_untouched(self) -> None:
        input_hashes = {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in (DATABASE, REPORT)}
        expected_expansions = phb.non_phb_snapshot(self.connection)
        with tempfile.TemporaryDirectory(prefix="phb-rebuild-test-") as directory:
            database = Path(directory) / "dnd5e.db"
            report = Path(directory) / "report.json"
            shutil.copy2(DATABASE, database)
            for _ in range(2):
                self.assertEqual(import_temporary(database, report), 0)
                result = json.loads(report.read_text(encoding="utf-8"))
                self.assertEqual(result["counts"], self.expected)
                self.assertEqual(result["errors"], [])
                with contextlib.closing(sqlite3.connect(database)) as rebuilt:
                    self.assertEqual(phb.non_phb_snapshot(rebuilt), expected_expansions)
                    self.assertEqual(rebuilt.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual({path: hashlib.sha256(path.read_bytes()).hexdigest() for path in input_hashes}, input_hashes)

    @unittest.skipUnless(AURORA.exists() and FIGHTCLUB.exists(), "fixed source cache is required")
    def test_expansion_changes_fail_and_roll_back_the_import(self) -> None:
        backfill = phb.backfill_character_creation_choices

        def corrupt_expansion(connection: sqlite3.Connection) -> dict[str, int]:
            result = backfill(connection)
            connection.execute("UPDATE classes SET name_en='corrupted' WHERE id='artificer'")
            return result

        with tempfile.TemporaryDirectory(prefix="phb-rollback-test-") as directory:
            database = Path(directory) / "dnd5e.db"
            report = Path(directory) / "report.json"
            shutil.copy2(DATABASE, database)
            with patch.object(phb, "backfill_character_creation_choices", corrupt_expansion):
                self.assertEqual(import_temporary(database, report), 1)
            self.assertIn("PHB导入改变了扩展内容：classes", json.loads(report.read_text(encoding="utf-8"))["errors"])
            with contextlib.closing(sqlite3.connect(database)) as rebuilt:
                self.assertEqual(phb.non_phb_snapshot(rebuilt), phb.non_phb_snapshot(self.connection))


if __name__ == "__main__":
    unittest.main()
