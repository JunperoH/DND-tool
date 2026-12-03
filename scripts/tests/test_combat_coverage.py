"""Protect the coverage denominator and prevent unsupported completion claims."""
import copy
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_combat_coverage import AXES, STAGES, build_rows, fingerprint, render, validate_decision


class CombatCoverageTests(unittest.TestCase):
    def setUp(self):
        self.source = {"id": "example", "class_id": "fighter", "subclass_id": None,
                       "name_en": "Example", "level": 1, "description_en": "Original rules"}
        self.decision = {"source_hash": fingerprint(self.source), "status": "partial", "reason": "Needs target linkage",
                         "stages": dict.fromkeys(STAGES, "partial"), "acceptance": dict.fromkeys(AXES), "evidence": {}}

    def test_unreviewed_is_not_missing_or_complete(self):
        rows = build_rows([self.source], {})
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["status"])
        self.assertIsNone(rows[0]["review"])

    def test_source_change_requires_review(self):
        modified = {**self.source, "description_en": "Different rules"}
        with self.assertRaisesRegex(ValueError, "source changed"):
            build_rows([modified], {"feature:example": self.decision})

    def test_deleted_feature_does_not_silently_drop_a_decision(self):
        with self.assertRaisesRegex(ValueError, "missing source"):
            build_rows([], {"feature:example": self.decision})

    def test_completed_stages_are_not_full_acceptance(self):
        self.decision.update(status="complete", stages=dict.fromkeys(STAGES, "complete"))
        with self.assertRaisesRegex(ValueError, "unverified acceptance"):
            validate_decision("feature:example", self.source, self.decision)

    def test_archived_web_evidence_does_not_accept_the_flutter_ui(self):
        self.decision["historical_evidence"] = {"browser": {
            "path": "app/tests/ui_old.py", "anchor": "assert", "kind": "test", "commit": "1" * 40,
        }}
        validate_decision("feature:example", self.source, self.decision)
        self.decision["acceptance"]["mobile"] = {"refs": ["browser"], "claim": "Mobile UI is verified"}
        with self.assertRaisesRegex(ValueError, "specific test evidence"):
            validate_decision("feature:example", self.source, self.decision)

    def test_nonapplicable_requires_all_stages(self):
        self.decision["status"] = "not_applicable"
        with self.assertRaisesRegex(ValueError, "account for every stage"):
            validate_decision("feature:example", self.source, self.decision)

    def test_stale_and_non_test_evidence_cannot_prove_acceptance(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "source.ts").write_text("implementation only", encoding="utf-8")
            self.decision["evidence"] = {"code": {"path": "source.ts", "anchor": "implementation only", "kind": "implementation"}}
            self.decision["acceptance"]["replay"] = {"refs": ["code"], "claim": "Repeated request pays once"}
            with self.assertRaisesRegex(ValueError, "specific test evidence"):
                validate_decision("feature:example", self.source, self.decision, root)
            self.decision["acceptance"]["replay"] = None
            self.decision["evidence"]["code"]["anchor"] = "removed assertion"
            with self.assertRaisesRegex(ValueError, "anchor changed"):
                validate_decision("feature:example", self.source, self.decision, root)

    def test_every_subclass_remains_in_inventory_including_empty_ones(self):
        classes = [{"id": "fighter", "name_en": "Fighter", "name_zh": "战士"}]
        subclasses = [{"id": "empty-subclass", "class_id": "fighter", "name_en": "Empty", "name_zh": None}]
        output = render(classes, subclasses, build_rows([self.source], {}))
        self.assertIn("`empty-subclass`", output["README.md"])
        self.assertIn("0 / 0 / 0 / 0 / 0 | 未验收", output["README.md"])
        self.assertIn("feature:example", output["fighter.md"])

    def test_complete_requires_verification_record_even_with_all_axes(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "impl.ts").write_text("resolve", encoding="utf-8")
            (root / "test.ts").write_text("assert", encoding="utf-8")
            decision = copy.deepcopy(self.decision)
            decision.update(status="complete", stages=dict.fromkeys(STAGES, "complete"),
                            evidence={"implementation": {"path": "impl.ts", "anchor": "resolve", "kind": "implementation"},
                                      "test": {"path": "test.ts", "anchor": "assert", "kind": "test"}},
                            acceptance={axis: {"refs": ["test"], "claim": "Specific reviewed case"} for axis in AXES})
            with self.assertRaisesRegex(ValueError, "verification run"):
                validate_decision("feature:example", self.source, decision, root)


if __name__ == "__main__":
    unittest.main()
