"""Focused browser contract for CharacterView runtime controls and i18n."""

from __future__ import annotations

import json
import os
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


UI_BASE = os.environ.get("UI_BASE_URL", "http://localhost:5173").rstrip("/")
API_BASE = os.environ.get("API_BASE_URL", "http://127.0.0.1:3001/api").rstrip("/")


def browser_executable() -> str:
    candidates = [
        os.environ.get("PLAYWRIGHT_BROWSER_PATH"),
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    raise RuntimeError("No Chromium-family browser found")


def api(path: str, method: str = "GET", body: object | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        f"{API_BASE}{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request) as response:
        return json.load(response)


snapshot = {
    "version": 2,
    "generatedAt": "2026-09-01T00:00:00.000Z",
    "totalLevel": 5,
    "abilityScores": {"str": 16, "dex": 12, "con": 14, "int": 10, "wis": 10, "cha": 8},
    "abilityModifiers": {"str": 3, "dex": 1, "con": 2, "int": 0, "wis": 0, "cha": -1},
    "maxHp": 20,
    "proficiencyBonus": 3,
    "speed": 30,
    "armorClass": 16,
    "initiative": 1,
    "savingThrowProficiencies": ["str", "con"],
    "skillProficiencies": ["athletics"],
    "skillExpertise": [],
    "skillBonuses": {"athletics": 6},
    "armorProficiencies": ["heavy"],
    "weaponProficiencies": ["martial"],
    "toolProficiencies": [],
    "languages": ["common"],
    "resistances": [],
    "visions": [],
    "capabilities": [],
    "spellcastingAbility": None,
    "effectiveCasterLevel": 2,
    "spellSlots": [2, 1],
    "pactSlots": 2,
    "pactLevel": 2,
    "totalWeight": 0,
    "carryingCapacity": 240,
    "warnings": [],
}

character = api("/characters", "POST", {
    "name": "Runtime Browser Test",
    "race_id": "human",
    "class_id": "fighter",
    "level": 5,
    "max_hp": 20,
    "current_hp": 12,
    "temp_hp": 5,
    "proficiency_bonus": 3,
    "ability_scores_json": json.dumps(snapshot["abilityScores"]),
    "spell_slots_total_json": "[2,1]",
    "spell_slots_used_json": "[0,0]",
    "computed_snapshot_json": json.dumps(snapshot),
    "_classes": [{"class_id": "fighter", "subclass_id": None, "level": 5}],
    "_inventory": [],
})
character_id = character["id"]

try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=browser_executable(),
        )
        page = browser.new_page()
        page.goto(f"{UI_BASE}/characters/{character_id}", wait_until="networkidle")

        expect(page.get_by_test_id("hp-current")).to_have_text("12")
        expect(page.get_by_test_id("hp-temp")).to_have_text("5")
        page.get_by_test_id("hp-amount").fill("8")
        page.get_by_test_id("take-damage").click()
        expect(page.get_by_test_id("hp-current")).to_have_text("9")
        expect(page.get_by_test_id("hp-temp")).to_have_text("0")

        page.get_by_test_id("spend-regular-1").click()
        expect(page.get_by_test_id("regular-remaining-1")).to_have_text("1 / 2")
        page.get_by_test_id("spend-pact").click()
        expect(page.get_by_test_id("pact-remaining")).to_have_text("1 / 2")
        page.get_by_test_id("short-rest").click()
        expect(page.get_by_test_id("pact-remaining")).to_have_text("2 / 2")

        page.get_by_test_id("currency-gold").fill("12")
        page.get_by_test_id("currency-silver").fill("3")
        page.get_by_test_id("currency-copper").fill("4")
        page.get_by_test_id("save-currency").click()
        expect(page.get_by_test_id("currency-summary")).to_contain_text("12 gp")

        page.get_by_test_id("inventory-name").fill("Lucky stone")
        page.get_by_test_id("add-inventory").click()
        expect(page.get_by_text("Lucky stone", exact=True)).to_be_visible()

        page.get_by_test_id("override-armorClass").fill("19")
        page.get_by_test_id("save-override-armorClass").click()
        expect(page.get_by_test_id("stat-armorClass")).to_have_text("19")
        page.get_by_test_id("reset-override-armorClass").click()
        expect(page.get_by_test_id("stat-armorClass")).to_have_text("16")

        page.get_by_role("button", name="EN", exact=True).click()
        expect(page.get_by_role("heading", name="Combat & Movement", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Take Damage", exact=True)).to_be_visible()
        expect(page.get_by_role("heading", name="Equipment (1)", exact=True)).to_be_visible()
        browser.close()
    print("Runtime UI results: 1 passed, 0 failed")
finally:
    api(f"/characters/{character_id}", "DELETE")
