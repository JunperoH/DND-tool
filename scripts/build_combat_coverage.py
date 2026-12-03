"""Build a reviewable inventory; source-code matches never confer completion.

Run with --check in verification. Decisions live separately from generated files
so a database refresh cannot silently replace human review or hide new features.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sqlite3
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATABASE = Path(os.environ.get("DND5E_DB_PATH") or ROOT / "data/generated/dnd5e.db")
DECISIONS = Path(os.environ.get("DND5E_COVERAGE_DECISIONS") or ROOT / "data/coverage/combat-decisions.json")
OUTPUT = Path(os.environ.get("DND5E_COVERAGE_OUTPUT") or ROOT / "docs/职业能力矩阵")
STAGES = ("action", "resolution", "resources", "effects", "history")
AXES = ("levels", "multiclass", "exhaustion", "rollback", "replay", "reload", "rest", "zh", "en", "mobile")
LABELS = {None: "待核对", "complete": "已完成", "partial": "部分完成", "missing": "未实现", "not_applicable": "不适用"}
STAGE_LABELS = ("行动分类", "骰组／数值", "资源", "目标／效果", "历史")


def fingerprint(row: dict) -> str:
    return hashlib.sha256(json.dumps(row, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def read_source(database: Path = DATABASE) -> tuple[list[dict], list[dict], list[dict]]:
    with sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True) as conn:
        conn.row_factory = sqlite3.Row
        classes = [dict(r) for r in conn.execute("SELECT id,name_en,name_zh FROM classes ORDER BY id")]
        subclasses = [dict(r) for r in conn.execute("SELECT id,class_id,name_en,name_zh FROM subclasses ORDER BY class_id,id")]
        features = [dict(r) for r in conn.execute("SELECT * FROM class_features ORDER BY class_id,subclass_id,level,id")]
        # Spells that are core to the next class deliveries are tracked explicitly,
        # rather than being mistaken for class_features rows or omitted altogether.
        for r in conn.execute("SELECT * FROM spells WHERE id IN ('hex','hunters-mark') ORDER BY id"):
            spell = dict(r)
            features.append({**spell, "kind": "spell", "class_id": "warlock" if spell["id"] == "hex" else "ranger", "subclass_id": None})
    return classes, subclasses, features


def validate_decision(key: str, source: dict, decision: dict, root: Path = ROOT) -> None:
    if decision["source_hash"] != fingerprint(source):
        raise ValueError(f"{key}: source changed; review the decision again")
    status = decision["status"]
    if status not in LABELS or status is None:
        raise ValueError(f"{key}: reviewed rows require an explicit status")
    if not decision.get("reason", "").strip():
        raise ValueError(f"{key}: a review rationale is required")
    if set(decision["stages"]) != set(STAGES) or any(v not in LABELS for v in decision["stages"].values()):
        raise ValueError(f"{key}: invalid or incomplete stage map")
    if set(decision["acceptance"]) != set(AXES):
        raise ValueError(f"{key}: all acceptance dimensions must remain visible")
    evidence = decision.get("evidence", {})
    for ref, item in decision.get("historical_evidence", {}).items():
        path = Path(item["path"])
        if path.is_absolute() or ".." in path.parts or not re.fullmatch(r"[0-9a-f]{40}", item.get("commit", "")):
            raise ValueError(f"{key}/{ref}: invalid historical evidence location")
    for ref, item in evidence.items():
        path = (root / item["path"]).resolve()
        if not path.is_relative_to(root.resolve()) or not path.is_file():
            raise ValueError(f"{key}/{ref}: evidence path missing or outside repository")
        if not item.get("anchor") or item["anchor"] not in path.read_text(encoding="utf-8-sig"):
            raise ValueError(f"{key}/{ref}: evidence anchor changed or missing")
        if item.get("kind") not in ("implementation", "test", "review"):
            raise ValueError(f"{key}/{ref}: invalid evidence kind")
    for axis, proof in decision["acceptance"].items():
        if proof is None:
            continue
        if "not_applicable" in proof:
            if not proof["not_applicable"].strip():
                raise ValueError(f"{key}/{axis}: non-applicability needs a reason")
        elif not proof.get("refs") or any(ref not in evidence or evidence[ref]["kind"] != "test" for ref in proof["refs"]) or not proof.get("claim"):
            raise ValueError(f"{key}/{axis}: acceptance requires specific test evidence and claim")
    if status == "complete":
        if any(v not in ("complete", "not_applicable") for v in decision["stages"].values()):
            raise ValueError(f"{key}: cannot complete unfinished stages")
        if any(v is None for v in decision["acceptance"].values()):
            raise ValueError(f"{key}: cannot complete unverified acceptance dimensions")
        if not any(e["kind"] == "implementation" for e in evidence.values()) or not any(e["kind"] == "test" for e in evidence.values()):
            raise ValueError(f"{key}: completion requires implementation and tests")
        if not decision.get("verification"):
            raise ValueError(f"{key}: completion requires a recorded verification run")
    if status == "not_applicable" and any(v != "not_applicable" for v in decision["stages"].values()):
        raise ValueError(f"{key}: non-applicability must account for every stage")


def build_rows(features: list[dict], decisions: dict, root: Path = ROOT) -> list[dict]:
    keys = {f"{f.get('kind', 'feature')}:{f['id']}" for f in features}
    orphaned = set(decisions) - keys
    if orphaned:
        raise ValueError(f"Decisions refer to missing source records: {sorted(orphaned)}")
    rows = []
    for source in features:
        key = f"{source.get('kind', 'feature')}:{source['id']}"
        decision = decisions.get(key)
        if decision:
            validate_decision(key, source, decision, root)
        rows.append({"key": key, "source_hash": fingerprint(source), "source": source,
                     "status": decision["status"] if decision else None,
                     "review": decision})
    return rows


def counts(rows: list[dict]) -> str:
    count = Counter(r["status"] for r in rows)
    return " / ".join(str(count[s]) for s in ("complete", "partial", "missing", "not_applicable", None))


def escape(value: object) -> str:
    return str(value or "").replace("|", "\\|").replace("\n", " ").replace("\r", "")


def render(classes: list[dict], subclasses: list[dict], rows: list[dict]) -> dict[str, str]:
    outputs = {"matrix.json": json.dumps({"version": 1, "classes": classes, "subclasses": subclasses, "rows": rows}, ensure_ascii=False, indent=2) + "\n"}
    index = ["# 职业战斗能力覆盖矩阵", "", "此目录由 `scripts/build_combat_coverage.py` 生成；修改审核记录 `data/coverage/combat-decisions.json` 后重新生成。", "",
             f"规则库：{len(classes)} 职业、{len(subclasses)} 子职业、{sum(r['source'].get('kind') != 'spell' for r in rows)} 条职业特性，另列 2 个优先交付的目标标记法术。法术完整覆盖另见[法术伤害核查](../法术伤害接入核查.md)。", "",
             "状态顺序：**已完成 / 部分完成 / 未实现 / 不适用 / 待核对**。待核对是审核过程状态，不能计入实现率或据此宣布目标完成。被动能力仍需审核其数值与效果；不能一律排除。", "",
             "记录数不是独立能力数：同名升级、选择容器和子职业条目均保留原始 ID，尚未去重。不得以记录数量计算整体功能完成百分比。", "",
             "验收维度：等级变化、兼职、资源耗尽、失败回滚、重复操作、重载、休息、中英文和移动端。历史链接指向退役前的 Web 验收记录。当前验收只采纳仍可运行的证据。完整记录、原文和逐维度证据在 matrix.json。", "",
             "## 职业汇总", "", "| 职业 | 本职业及子职业特性 | 核心关联法术 | 完整职业验收 |", "| --- | --- | --- | --- |"]
    for cls in classes:
        selected = [r for r in rows if r["source"]["class_id"] == cls["id"]]
        features = [r for r in selected if r["source"].get("kind") != "spell"]
        spells = [r for r in selected if r["source"].get("kind") == "spell"]
        # A complete class gate additionally needs its own reviewed scope and full
        # acceptance record; all-green individual rows alone are not sufficient.
        index.append(f"| [{cls['name_zh'] or cls['name_en']}]({cls['id']}.md) | {counts(features)} | {counts(spells)} | 未验收 |")
        lines = [f"# {cls['name_zh'] or cls['name_en']}能力矩阵", "", "[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。", "",
                 "| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | " + " | ".join(STAGE_LABELS) + " | 缺口／判定依据 | 证据 |", "| " + " | ".join(["---"] * 11) + " |"]
        for row in selected:
            source, review = row["source"], row["review"]
            stages = [LABELS[review["stages"][s]] if review else "待核对" for s in STAGES]
            links = []
            if review:
                for ref, proof in review["evidence"].items():
                    links.append(f"[{escape(ref)}](../../{proof['path']})")
                for ref, proof in review.get("historical_evidence", {}).items():
                    links.append(f"[历史 {escape(ref)}](https://github.com/JunperoH/DND-tool/blob/{proof['commit']}/{proof['path']})")
            cells = [f"`{row['key']}`<br>{escape(source.get('name_zh') or source['name_en'])}", str(source.get("level", "")), source.get("subclass_id") or "基础／共享", LABELS[row["status"]], *stages,
                     escape(review["reason"]) if review else "尚未逐条审核，不推定实现状态", "、".join(links) or "—"]
            lines.append("| " + " | ".join(cells) + " |")
        outputs[f"{cls['id']}.md"] = "\n".join(lines) + "\n"
    index += ["", "## 全部子职业", "", "子职业表只统计专属特性，基础职业能力见对应职业表。零条目也保留，不能据此视为已完成。", "",
              "| 职业 | 子职业 ID | 子职业 | 状态计数 | 完整验收 |", "| --- | --- | --- | --- | --- |"]
    for sub in subclasses:
        selected = [r for r in rows if r["source"].get("subclass_id") == sub["id"]]
        index.append(f"| {sub['class_id']} | `{sub['id']}` | {escape(sub['name_zh'] or sub['name_en'])} | {counts(selected)} | 未验收 |")
    outputs["README.md"] = "\n".join(index) + "\n"
    return outputs


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate source, decisions and generated artifact freshness without writing")
    args = parser.parse_args()
    classes, subclasses, features = read_source()
    class_ids = {c["id"] for c in classes}
    subclass_owners = {s["id"]: s["class_id"] for s in subclasses}
    for source in features:
        if source["class_id"] not in class_ids or (source["subclass_id"] and subclass_owners.get(source["subclass_id"]) != source["class_id"]):
            raise ValueError(f"Invalid class/subclass relationship: {source['id']}")
    decisions = json.loads(DECISIONS.read_text(encoding="utf-8"))["decisions"]
    rows = build_rows(features, decisions)
    outputs = render(classes, subclasses, rows)
    for name, content in outputs.items():
        path = OUTPUT / name
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != content:
                raise ValueError(f"Coverage artifact out of date: {path}")
        else:
            OUTPUT.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8", newline="\n")
    print(f"Coverage inventory: {len(classes)} classes, {len(subclasses)} subclasses, {len(rows)} records; {len(decisions)} reviewed. "
          + ("Artifacts verified." if args.check else "Artifacts generated."))


if __name__ == "__main__":
    main()
