"""Reproduce the Wild Shape catalog offline from the pinned 2014 SRD snapshot."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/external/5e-database-2014"
DATABASE = ROOT / "data/generated/dnd5e.db"
COMMIT = "0b171af231d8325e1567c431ae6176a5b8866e7e"
HASH = "cbf1b6d0a94f6e13afd1480d647d288c61ba0ddc3d3a7842d1501852dc954237"
LICENSE_HASH = "86271294069a91d9f43d9e902d9710719998fe8dd040d607737c85617617baa9"
ELEMENTALS = {"air-elemental", "earth-elemental", "fire-elemental", "water-elemental"}
ATTRIBUTES = dict(str="strength", dex="dexterity", con="constitution", int="intelligence", wis="wisdom", cha="charisma")


def canonical(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def feet(value: str) -> int:
    match = re.fullmatch(r"(\d+) ft\.", value)
    if not match:
        raise ValueError(f"Unsupported distance: {value!r}")
    return int(match[1])


def normalize(monster: dict, names: dict[str, str]) -> dict:
    """Keep full rules text, including riders absent from structured damage arrays."""
    identifier = monster["index"]
    hit_dice = re.fullmatch(r"(\d+)d(\d+)", monster["hit_dice"])
    if not hit_dice or len(monster["armor_class"]) != 1:
        raise ValueError(f"Ambiguous HP/AC for {identifier}")
    actions = []
    for index, action in enumerate(monster.get("actions", [])):
        entry = {"id": f"{identifier}:action:{index}", "nameEn": action["name"], "descriptionEn": action["desc"],
                 "damage": [{"type": part["damage_type"]["index"], "formula": part["damage_dice"]} for part in action.get("damage", [])],
                 "multiattack": action.get("actions", [])}
        # These are original stat-block bonuses, not recalculated PC proficiency.
        for source, target in [("attack_bonus", "attackBonus"), ("usage", "usage"), ("dc", "save"), ("multiattack_type", "multiattackType")]:
            if source in action:
                entry[target] = action[source]
        actions.append(entry)
    speeds = {key: feet(monster["speed"].get(key, "0 ft.")) for key in ["walk", "climb", "swim", "fly", "burrow"]}
    senses = {key: value if key == "passive_perception" else feet(value) for key, value in monster["senses"].items()}
    return {
        "id": identifier, "name": names[identifier], "nameEn": monster["name"], "type": monster["type"],
        "size": monster["size"], "cr": monster["challenge_rating"], "armorClass": monster["armor_class"][0]["value"],
        "armorClassType": monster["armor_class"][0]["type"],
        "maxHp": monster["hit_points"], "hitDice": {"count": int(hit_dice[1]), "sides": int(hit_dice[2])},
        "hitPointsFormula": monster["hit_points_roll"],
        "abilityScores": {short: monster[long] for short, long in ATTRIBUTES.items()},
        "speeds": speeds, "hover": monster["speed"].get("hover", False),
        "proficiencyBonus": monster["proficiency_bonus"],
        "proficiencies": {p["proficiency"]["index"]: p["value"] for p in monster["proficiencies"]},
        "senses": senses, "languagesEn": monster["languages"],
        "resistances": monster["damage_resistances"], "immunities": monster["damage_immunities"],
        "vulnerabilities": monster["damage_vulnerabilities"],
        "conditionImmunities": [condition["index"] for condition in monster["condition_immunities"]],
        "traits": monster.get("special_abilities", []), "actions": actions,
        "descriptionEn": monster.get("desc", ""),
        "source": {"edition": "2014", "book": "SRD 5.1", "commit": COMMIT, "sha256": HASH,
                   "url": f"https://www.dnd5eapi.co/api/2014/monsters/{identifier}"},
    }


def catalog(source: Path = SOURCE) -> list[dict]:
    provenance = json.loads((source / "PROVENANCE.json").read_text(encoding="utf-8"))
    if provenance["commit"] != COMMIT or provenance["edition"] != "2014":
        raise ValueError("The creature snapshot must use the pinned 2014 commit")
    expected_files = {
        "5e-SRD-Monsters.json": {"path": "src/2014/en/5e-SRD-Monsters.json", "sha256": HASH},
        "LICENSE.md": {"path": "LICENSE.md", "sha256": LICENSE_HASH},
    }
    if any(provenance["files"].get(name) != info for name, info in expected_files.items()):
        raise ValueError("Source paths and license must match the pinned snapshot")
    for name, info in provenance["files"].items():
        if Path(name).name != name:
            raise ValueError("Invalid source filename")
        if hashlib.sha256((source / name).read_bytes()).hexdigest() != info["sha256"]:
            raise ValueError(f"Source hash mismatch: {name}")
    content = (source / "5e-SRD-Monsters.json").read_bytes()
    if hashlib.sha256(content).hexdigest() != HASH:
        raise ValueError("The monster snapshot differs from the reviewed source")
    monsters = json.loads(content)
    if len(monsters) != 334 or len({m["index"] for m in monsters}) != 334:
        raise ValueError("Incomplete or duplicate monster snapshot")
    # A swarm is a group, not an individual beast. Elemental Wild Shape names exactly four stat blocks.
    selected = [m for m in monsters if m["type"] == "beast" or m["index"] in ELEMENTALS]
    names = json.loads((ROOT / "data/seeds/wild_shape_form_names.json").read_text(encoding="utf-8"))
    if len(selected) != 91 or {m["index"] for m in selected} != set(names):
        raise ValueError("Expected 87 beasts and four elementals with Chinese display names")
    return sorted((normalize(monster, names) for monster in selected), key=lambda form: form["id"])


def import_forms(connection: sqlite3.Connection, forms: list[dict]) -> None:
    connection.execute((ROOT / "schema/wild_shape_forms.sql").read_text(encoding="utf-8"))
    connection.execute("SAVEPOINT import_wild_shape")
    try:
        connection.executemany(
            "INSERT INTO wild_shape_forms(id,source,source_commit,form_json) VALUES (?,'srd2014',?,?) "
            "ON CONFLICT(id) DO UPDATE SET source_commit=excluded.source_commit,form_json=excluded.form_json",
            [(form["id"], COMMIT, canonical(form)) for form in forms],
        )
        verify_connection(connection, forms)
        connection.execute("RELEASE SAVEPOINT import_wild_shape")
    except Exception:
        connection.execute("ROLLBACK TO SAVEPOINT import_wild_shape")
        connection.execute("RELEASE SAVEPOINT import_wild_shape")
        raise


def verify_connection(connection: sqlite3.Connection, forms: list[dict]) -> None:
    actual = connection.execute("SELECT id,source,source_commit,form_json FROM wild_shape_forms ORDER BY id").fetchall()
    expected = [(form["id"], "srd2014", COMMIT, canonical(form)) for form in forms]
    if actual != expected:
        raise ValueError("Installed Wild Shape forms differ from the pinned catalog")


def verify_database(database: Path) -> None:
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as connection:
        verify_connection(connection, catalog())
    print("OK: 91 pinned 2014 Wild Shape stat blocks, Chinese names and all source fields verified")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DATABASE)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    if not args.verify:
        if not args.db.exists():
            raise ValueError("Choose an existing rules database; this importer does not create character data")
        with closing(sqlite3.connect(args.db)) as connection:
            with connection:
                import_forms(connection, catalog())
    verify_database(args.db)


if __name__ == "__main__":
    main()
