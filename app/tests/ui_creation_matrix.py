"""End-to-end browser matrix for the PHB 2014 character creator.

The test intentionally drives the rendered UI instead of mutating the Zustand
store.  It covers every base class and background, all base races, database
choice groups, spell budgets, starting packages, persistence, and cleanup.

Environment variables:
  UI_BASE_URL   Vite origin (default: http://localhost:5173)
  API_BASE_URL  API origin including /api (default: http://127.0.0.1:3001/api)
  PLAYWRIGHT_BROWSER_PATH  Optional Chromium-family executable override
  UI_MATRIX_CASES  Optional comma-separated class or class/subclass filters
  UI_MATRIX_MODE   all-subclasses or all-subraces for exhaustive branches
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from playwright.sync_api import Locator, Page, TimeoutError, expect, sync_playwright


UI_BASE_URL = os.environ.get("UI_BASE_URL", "http://localhost:5173").rstrip("/")
API_BASE_URL = os.environ.get(
    "API_BASE_URL",
    "http://127.0.0.1:3001/api",
).rstrip("/")


UI_LANGUAGE = "zh"
LABELS_EN = {"规则设定": "Rules", "种族": "Race", "职业": "Class", "背景": "Background", "属性": "Abilities", "技能": "Skills", "特性": "Features", "专长": "Feats", "法术": "Spells", "装备": "Equipment", "确认": "Review", "下一步": "Next", "标准数组": "Standard array", "装备包": "Equipment package", "保存角色": "Save character"}
def ui_label(value: str) -> str:
    return LABELS_EN.get(value, value) if UI_LANGUAGE == "en" else value


@dataclass(frozen=True)
class CreationCase:
    class_id: str
    class_name: str
    subclass_id: str
    race_name: str
    race_id: str
    background_name: str
    background_id: str
    subrace_name: str | None = None
    subrace_id: str = ""
    expansion_sources: tuple[str, ...] = ()
    catalog_companion: bool = False
    equipment_option: str | None = None
    expected_equipment: tuple[str, ...] = ()
    level: int = 3
    strixhaven_feats: bool = False

    @property
    def character_name(self) -> str:
        return f"UI矩阵-{self.class_id}-{self.subclass_id}-{self.background_id}"


CASES = [
    CreationCase("barbarian", "Barbarian", "berserker", "Dragonborn", "dragonborn", "Acolyte", "acolyte"),
    CreationCase("bard", "Bard", "lore", "Dwarf", "dwarf", "Charlatan", "charlatan", "Hill Dwarf", "hill-dwarf"),
    CreationCase("cleric", "Cleric", "knowledge", "Elf", "elf", "Criminal", "criminal", "High Elf", "high-elf"),
    CreationCase("cleric", "Cleric", "nature", "Gnome", "gnome", "Entertainer", "entertainer", "Forest Gnome", "forest-gnome"),
    CreationCase("druid", "Druid", "land", "Half-Elf", "half-elf", "Folk Hero", "folk-hero"),
    CreationCase("fighter", "Fighter", "battle-master", "Half-Orc", "half-orc", "Guild Artisan", "guild-artisan"),
    CreationCase("monk", "Monk", "open-hand", "Halfling", "halfling", "Hermit", "hermit", "Lightfoot Halfling", "lightfoot-halfling"),
    CreationCase("paladin", "Paladin", "devotion", "Human", "human", "Noble", "noble"),
    CreationCase("ranger", "Ranger", "beast-master", "Tiefling", "tiefling", "Outlander", "outlander"),
    CreationCase("rogue", "Rogue", "thief", "Dragonborn", "dragonborn", "Sage", "sage"),
    CreationCase("sorcerer", "Sorcerer", "draconic", "Dwarf", "dwarf", "Sailor", "sailor", "Mountain Dwarf", "mountain-dwarf"),
    CreationCase("warlock", "Warlock", "fiend", "Elf", "elf", "Soldier", "soldier", "Dark Elf", "drow"),
    CreationCase("wizard", "Wizard", "evocation", "Human", "human", "Urchin", "urchin", "Human Variant", "variant-human"),
]

LEGACY_CATALOG_CASES = [
    CreationCase("cleric", "Cleric", "arcana", "Human", "human", "Pirate", "pirate", expansion_sources=("SCAG",)),
    CreationCase("fighter", "Fighter", "echo-knight", "Owlin", "owlin", "Lorehold Student",
                 "scc2021-lorehold-student", expansion_sources=("EGW", "SCC")),
    CreationCase("ranger", "Ranger", "beast-master", "Tiefling", "tiefling", "Outlander", "outlander",
                 catalog_companion=True),
    CreationCase("fighter", "Fighter", "champion", "Elf", "elf", "Soldier", "soldier",
                 "Pallid Elf", "egw2020-pallid-elf", expansion_sources=("EGW",)),
    CreationCase("fighter", "Fighter", "champion", "Half-Elf", "half-elf", "Gladiator", "gladiator",
                 "High Elf Weapon Training", "scag2015-half-elf-high-elf-weapon-training",
                 expansion_sources=("SCAG",), equipment_option="Trident|三叉戟", expected_equipment=("trident",)),
    CreationCase("fighter", "Fighter", "champion", "Tiefling", "tiefling", "Guild Merchant", "guild-merchant",
                 "Feral, Hellfire", "scag2015-tiefling-feral-hellfire", expansion_sources=("SCAG",),
                 equipment_option="Mule|骡", expected_equipment=("mule", "cart")),
    CreationCase("fighter", "Fighter", "champion", "Human", "human", "Sage", "sage",
                 "Human Variant", "variant-human", expansion_sources=("SCC",), level=4, strixhaven_feats=True),
]


CLASS_NAMES = {
    "barbarian": "Barbarian",
    "bard": "Bard",
    "cleric": "Cleric",
    "druid": "Druid",
    "fighter": "Fighter",
    "monk": "Monk",
    "paladin": "Paladin",
    "ranger": "Ranger",
    "rogue": "Rogue",
    "sorcerer": "Sorcerer",
    "warlock": "Warlock",
    "wizard": "Wizard",
}

SUBCLASSES = {
    "barbarian": ["berserker", "totem-warrior"],
    "bard": ["lore", "valor"],
    "cleric": [
        "knowledge", "life", "light", "nature", "tempest", "trickery", "war",
    ],
    "druid": ["land", "moon"],
    "fighter": ["battle-master", "champion", "eldritch-knight"],
    "monk": ["four-elements", "open-hand", "shadow"],
    "paladin": ["ancients", "devotion", "vengeance"],
    "ranger": ["beast-master", "hunter"],
    "rogue": ["arcane-trickster", "assassin", "thief"],
    "sorcerer": ["draconic", "wild-magic"],
    "warlock": ["archfey", "fiend", "great-old-one"],
    "wizard": [
        "abjuration", "conjuration", "divination", "enchantment",
        "evocation", "illusion", "necromancy", "transmutation",
    ],
}

ALL_SUBCLASS_CASES = [
    CreationCase(
        class_id,
        CLASS_NAMES[class_id],
        subclass_id,
        "Half-Orc",
        "half-orc",
        "Charlatan",
        "charlatan",
    )
    for class_id, subclass_ids in SUBCLASSES.items()
    for subclass_id in subclass_ids
]

ALL_SUBRACE_CASES = [
    CreationCase("fighter", "Fighter", "champion", "Dwarf", "dwarf", "Charlatan", "charlatan", "Hill Dwarf", "hill-dwarf"),
    CreationCase("fighter", "Fighter", "champion", "Dwarf", "dwarf", "Charlatan", "charlatan", "Mountain Dwarf", "mountain-dwarf"),
    CreationCase("fighter", "Fighter", "champion", "Elf", "elf", "Charlatan", "charlatan", "Dark Elf", "drow"),
    CreationCase("fighter", "Fighter", "champion", "Elf", "elf", "Charlatan", "charlatan", "High Elf", "high-elf"),
    CreationCase("fighter", "Fighter", "champion", "Elf", "elf", "Charlatan", "charlatan", "Wood Elf", "wood-elf"),
    CreationCase("fighter", "Fighter", "champion", "Gnome", "gnome", "Charlatan", "charlatan", "Forest Gnome", "forest-gnome"),
    CreationCase("fighter", "Fighter", "champion", "Gnome", "gnome", "Charlatan", "charlatan", "Rock Gnome", "rock-gnome"),
    CreationCase("fighter", "Fighter", "champion", "Halfling", "halfling", "Charlatan", "charlatan", "Lightfoot Halfling", "lightfoot-halfling"),
    CreationCase("fighter", "Fighter", "champion", "Halfling", "halfling", "Charlatan", "charlatan", "Stout Halfling", "stout-halfling"),
    CreationCase("fighter", "Fighter", "champion", "Human", "human", "Charlatan", "charlatan", "Human Variant", "variant-human"),
]


def selected_cases() -> list[CreationCase]:
    mode = os.environ.get("UI_MATRIX_MODE")
    available = (
        ALL_SUBCLASS_CASES if mode == "all-subclasses"
        else ALL_SUBRACE_CASES if mode == "all-subraces"
        else LEGACY_CATALOG_CASES if mode == "legacy-catalogs"
        else CASES
    )
    raw_filter = os.environ.get("UI_MATRIX_CASES", "").strip()
    if not raw_filter:
        return available
    requested = {item.strip() for item in raw_filter.split(",") if item.strip()}
    selected = [
        case for case in available
        if case.class_id in requested
        or f"{case.class_id}/{case.subclass_id}" in requested
        or case.subrace_id in requested
        or f"{case.race_id}/{case.subrace_id}" in requested
    ]
    missing = requested - {
        key
        for case in selected
        for key in (
            case.class_id,
            f"{case.class_id}/{case.subclass_id}",
            case.subrace_id,
            f"{case.race_id}/{case.subrace_id}",
        )
        if key in requested
    }
    if missing:
        raise ValueError(f"unknown UI matrix case filters: {sorted(missing)}")
    return selected


SELECTED_CLASS = "ring-primary"
SELECTED_COMPACT = "bg-primary/10"
SKIP_BUTTON_TEXT = (
    "Clear", "Cancel", "Reload", "Previous", "Next", "Edit", "Increase abilities", "Choose feat",
    "清除",
    "清空",
    "取消",
    "重新加载",
    "上一步",
    "下一步",
    "修改",
    "提升属性",
    "选择专长",
)


def browser_executable() -> str:
    override = os.environ.get("PLAYWRIGHT_BROWSER_PATH")
    candidates = [
        override,
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    raise RuntimeError(
        "No Chromium-family browser found; set PLAYWRIGHT_BROWSER_PATH",
    )


def request_json(path: str, method: str = "GET") -> dict[str, Any]:
    request = urllib.request.Request(f"{API_BASE_URL}{path}", method=method)
    with urllib.request.urlopen(request, timeout=15) as response:
        body = response.read()
        return json.loads(body) if body else {}


def delete_character(character_id: int) -> None:
    try:
        request_json(f"/characters/{character_id}", method="DELETE")
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise


def current_content(page: Page) -> Locator:
    return page.locator("nav").locator("xpath=following-sibling::div[1]")


def next_button(page: Page) -> Locator:
    return page.get_by_role("button", name=ui_label("下一步"), exact=True)


def wait_for_step(page: Page, label: str) -> None:
    current = page.locator('nav button[aria-current="step"]')
    expect(current).to_contain_text(ui_label(label), timeout=15_000)


def go_next(page: Page, next_label: str) -> None:
    button = next_button(page)
    expect(button).to_be_enabled(timeout=20_000)
    button.click()
    wait_for_step(page, next_label)


def click_first_unselected(locator: Locator) -> bool:
    for index in range(locator.count()):
        candidate = locator.nth(index)
        if not candidate.is_visible() or not candidate.is_enabled():
            continue
        text = candidate.inner_text().strip()
        css = candidate.get_attribute("class") or ""
        if any(fragment in text for fragment in SKIP_BUTTON_TEXT):
            continue
        if SELECTED_CLASS in css or SELECTED_COMPACT in css:
            continue
        candidate.click()
        return True
    return False


def complete_until_next(
    page: Page,
    selectors: tuple[str, ...],
    *,
    custom_value: str | None = None,
    timeout_seconds: float = 35,
) -> None:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        if next_button(page).is_enabled():
            return
        content = current_content(page)
        clicked = False
        for selector in selectors:
            if click_first_unselected(content.locator(selector)):
                clicked = True
                break
        if clicked:
            page.wait_for_timeout(100)
            continue

        if custom_value:
            custom_input = content.locator('input[aria-label$="自定义选项"]:not([disabled])')
            if custom_input.count() > 0 and custom_input.first.is_visible():
                custom_input.first.fill(custom_value)
                content.get_by_role(
                    "button",
                    name="添加自定义选项",
                    exact=True,
                ).click()
                page.wait_for_timeout(100)
                continue

        page.wait_for_timeout(200)

    status = page.locator('[role="status"]').last.inner_text() \
        if page.locator('[role="status"]').count() else "无状态提示"
    raise AssertionError(f"step did not become valid: {status}")


def select_race(page: Page, case: CreationCase) -> None:
    content = current_content(page)
    race_select = content.get_by_role("combobox").nth(0)
    expect(race_select).to_be_visible(timeout=15_000)
    race_select.click()
    race = page.get_by_role("option").filter(
        has_text=re.compile(re.escape(case.race_name), re.I),
    ).first
    expect(race).to_be_visible(timeout=15_000)
    race.click()

    if case.subrace_name:
        subrace_select = content.get_by_role("combobox").nth(1)
        expect(subrace_select).to_be_enabled(timeout=15_000)
        subrace_select.click()
        subrace = page.get_by_role("option").filter(
            has_text=re.compile(re.escape(case.subrace_name), re.I),
        ).first
        expect(subrace).to_be_visible(timeout=15_000)
        subrace.click()

    complete_until_next(
        page,
        ("button.rounded-lg.text-left:not([disabled])",),
    )


def select_class(page: Page, case: CreationCase) -> None:
    content = current_content(page)
    card = content.locator('[role="button"]').filter(
        has_text=re.compile(re.escape(case.class_name), re.I),
    ).first
    expect(card).to_be_visible(timeout=15_000)
    card.click()
    level = content.locator("select").first
    expect(level).to_be_visible()
    level.select_option(str(case.level))
    expect(next_button(page)).to_be_enabled(timeout=10_000)


def select_background(page: Page, case: CreationCase) -> None:
    content = current_content(page)
    card = content.locator('[role="button"]').filter(
        has=page.get_by_text(case.background_name, exact=True),
    ).first
    expect(card).to_be_visible(timeout=15_000)
    card.click()
    complete_until_next(
        page,
        ("button.transition-colors:not([disabled])",),
    )


def select_standard_array(page: Page) -> None:
    current_content(page).get_by_role(
        "button",
        name=ui_label("标准数组"),
        exact=True,
    ).click()
    expect(next_button(page)).to_be_enabled(timeout=5_000)


def select_skills(page: Page) -> None:
    complete_until_next(
        page,
        ("button.inline-flex:not([disabled])",),
    )


def select_features(page: Page, case: CreationCase) -> None:
    content = current_content(page)
    subclass = content.locator("select").first
    expect(subclass).to_be_visible(timeout=15_000)
    subclass.select_option(case.subclass_id)
    if case.subclass_id == "beast-master":
        group = content.get_by_test_id("feature-choice-choice--class-feature--beast-master-ranger-companion-lvl3--3--1")
        if case.catalog_companion:
            group.get_by_test_id("feature-option-wolf").click()
        else:
            custom_label = "custom option" if UI_LANGUAGE == "en" else "自定义选项"
            group.locator(f'input[aria-label$="{custom_label}"]').fill("狼伙伴")
            add_label = "Add custom option" if UI_LANGUAGE == "en" else "添加自定义选项"
            group.get_by_role("button", name=add_label, exact=True).click()
    complete_until_next(
        page,
        ('button[data-testid^="feature-option-"][aria-pressed="false"]:not([disabled])',),
        custom_value="狼伙伴" if case.class_id == "ranger" else None,
    )


def select_feats(page: Page, case: CreationCase) -> None:
    if case.strixhaven_feats:
        content = current_content(page)
        content.get_by_test_id("creation-feat-strixhaven-initiate").click()
        content.get_by_test_id("feat-option-strixhaven-college-prismari").click()
        content.get_by_test_id("feat-option-cha").click()
        content.get_by_role("button", name="Choose a feat" if UI_LANGUAGE == "en" else "选择专长", exact=True).click()
        mascot = content.get_by_test_id("creation-feat-strixhaven-mascot")
        expect(mascot.first).to_be_disabled()
        mascot.last.click()
        expect(next_button(page)).to_be_enabled(timeout=15_000)
        return
    supplemental_sources = {"scag2015": "SCAG", "egw2020": "EGW", "scc2021": "SCC", "dmg2014": "DMG"}
    if case.subrace_id == "variant-human":
        feat_cards = current_content(page).locator(
            'button[data-testid^="creation-feat-"]',
        )
        expect(feat_cards).to_have_count(
            sum(
                feat["source"] not in supplemental_sources
                or supplemental_sources[feat["source"]] in case.expansion_sources
                for feat in request_json("/feats")
            ),
            timeout=15_000,
        )
        enabled = current_content(page).locator(
            'button[data-testid^="creation-feat-"]:not([disabled])',
        ).count()
        disabled = current_content(page).locator(
            'button[data-testid^="creation-feat-"][disabled]',
        ).count()
        assert enabled > 0, "variant human has no selectable feat"
        assert disabled > 0, "feat prerequisites did not disable any card"
    complete_until_next(
        page,
        ('button[data-testid^="creation-feat-"][aria-pressed="false"]:not([disabled])',),
    )


def select_spells(page: Page) -> None:
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        if next_button(page).is_enabled():
            return
        content = current_content(page)
        if click_first_unselected(
            content.locator(
                'button[data-testid^="choice-spell-"][aria-pressed="false"]:not([disabled])',
            ),
        ):
            page.wait_for_timeout(75)
            continue
        spell = content.locator(
            'button[data-testid^="creation-spell-"][aria-pressed="false"]:not([disabled])',
        )
        if spell.count() > 0:
            spell.first.click()
            page.wait_for_timeout(75)
            continue
        page.wait_for_timeout(200)
    status = page.locator('[role="status"]').last.inner_text() \
        if page.locator('[role="status"]').count() else "无状态提示"
    raise AssertionError(f"spell step did not become valid: {status}")


def choose_equipment_package(page: Page, case: CreationCase | None = None) -> None:
    content = current_content(page)
    expect(content.get_by_role("tab", name=ui_label("装备包"), exact=True)).to_be_visible()
    groups = content.get_by_role("radiogroup")
    equipment_option = case.equipment_option if case else None
    matched_background_option = False
    for group_index in range(groups.count()):
        group = groups.nth(group_index)
        radios = group.get_by_role("radio")
        assert radios.count() > 0, f"equipment group {group_index} has no options"
        target = None
        for radio_index in range(radios.count()):
            radio = radios.nth(radio_index)
            label = radio.locator("xpath=ancestor::label[1]")
            if equipment_option and re.search(equipment_option, label.inner_text(), re.I):
                target = radio
                matched_background_option = True
                break
            category_button = label.get_by_role("button")
            if target is None and category_button.count() == 0:
                target = radio
                if not equipment_option:
                    break
        (target or radios.first).click()

        dialog = page.get_by_role("dialog")
        if dialog.count() > 0 and dialog.first.is_visible():
            confirm = dialog.first.get_by_role("button", name="Confirm" if UI_LANGUAGE == "en" else "确认", exact=True)
            while not confirm.is_enabled():
                if not click_first_unselected(
                    dialog.first.locator("button.text-left:not([disabled])"),
                ):
                    raise AssertionError("equipment category has no selectable item")
            confirm.click()
            expect(dialog.first).not_to_be_visible(timeout=5_000)

    assert not equipment_option or matched_background_option
    expect(next_button(page)).to_be_enabled(timeout=15_000)


def assert_persisted(case: CreationCase, character: dict[str, Any]) -> None:
    assert character["race_id"] == case.race_id
    assert character["background_id"] == case.background_id
    assert character["class_id"] == case.class_id
    assert character["subclass_id"] == case.subclass_id
    assert character["level"] == case.level
    if case.subrace_id:
        assert character["subrace_id"] == case.subrace_id

    snapshot = json.loads(character["input_json"])
    assert snapshot["raceId"] == case.race_id
    assert snapshot["backgroundId"] == case.background_id
    assert snapshot["classes"] == [{
        "classId": case.class_id,
        "level": case.level,
        "subclassId": case.subclass_id,
    }]
    assert snapshot["equipmentMode"] == "package"
    assert snapshot["inventory"], "starting package was not persisted"
    assert set(case.expected_equipment).issubset({item["equipment_id"] for item in character["inventory"]})

    feature_choices = snapshot["featureChoices"]
    if case.strixhaven_feats:
        prefix = "choice--legacy--strixhaven-initiate--"
        assert feature_choices[prefix + "college"][0]["id"] == "strixhaven-college-prismari"
        assert set(pick["id"] for pick in feature_choices[prefix + "prismari-cantrips"]).issubset(
            {"fire-bolt", "prestidigitation", "ray-of-frost"},
        )
        assert len(feature_choices[prefix + "prismari-cantrips"]) == 2
        assert character["features"] and {"strixhaven-initiate", "strixhaven-mascot"}.issubset(
            {feature["feature_id"] for feature in character["features"]},
        )
        assert any(spell["spell_id"] == "find-familiar" and spell["grant_owner_id"] == "strixhaven-mascot"
                   for spell in character["spells"])
    if case.race_id == "owlin":
        assert feature_choices["choice--legacy--owlin--size"][0]["id"] == "small"
        assert feature_choices["choice--legacy--owlin--ability-profile"][0]["id"] == "two-and-one"
    if case.background_id == "scc2021-lorehold-student":
        assert any(feature["feature_id"] == "strixhaven-initiate" for feature in character["features"])
        prefix = f"choice--legacy--{case.background_id}--initiate-"
        assert len(feature_choices[prefix + "cantrips"]) == 2
        assert len(feature_choices[prefix + "spell"]) == 1
        ability = feature_choices[prefix + "ability"][0]["id"]
        spell_ids = {pick["id"] for key in ("cantrips", "spell") for pick in feature_choices[prefix + key]}
        grants = [spell for spell in character["spells"] if spell["grant_owner_id"] == case.background_id]
        assert {spell["spell_id"] for spell in grants} == spell_ids
        assert all(spell["spellcasting_source"] == ability and spell["casting_origin"] == "feature" for spell in grants)

    if case.subrace_id == "egw2020-pallid-elf":
        traits = [spell for spell in character["spells"] if spell["grant_owner_type"] == "race_trait"]
        assert {spell["spell_id"] for spell in traits} == {"light", "sleep"}
        assert all(spell["spellcasting_source"] == "wis" for spell in traits)

    special_counts = {
        "lore": ("choice--class-feature--bonus-proficiencies--3--1", 3),
        "knowledge": (
            "choice--class-feature--knowledge-blessings-of-knowledge-lvl1--1--1",
            2,
        ),
        "nature": (
            "choice--class-feature--nature-acolyte-of-nature-lvl1--1--2",
            1,
        ),
        "battle-master": (
            "choice--class-feature--battle-master-student-of-war-lvl3--3--1",
            1,
        ),
        "beast-master": (
            "choice--class-feature--beast-master-ranger-companion-lvl3--3--1",
            1,
        ),
    }
    if case.subclass_id in special_counts:
        choice_id, expected_count = special_counts[case.subclass_id]
        assert len(feature_choices.get(choice_id, [])) == expected_count

    if case.subclass_id == "beast-master":
        companions = [
            option
            for choices in feature_choices.values()
            for option in choices
            if option.get("optionType") == "companion"
        ]
        assert len(companions) == 1
        if case.catalog_companion:
            assert companions[0]["id"] == "wolf"
        else:
            assert companions[0]["name_zh"] == "狼伙伴"
            assert any(feature["name"] == "狼伙伴" for feature in character["features"])

    if case.subrace_id == "variant-human":
        feats = [
            option
            for choices in feature_choices.values()
            for option in choices
            if option.get("optionType") == "feat"
        ]
        assert len(feats) == 1


def run_case(page: Page, case: CreationCase, created_ids: list[int]) -> None:
    page.goto(f"{UI_BASE_URL}/characters/new", wait_until="networkidle")
    wait_for_step(page, "规则设定")
    for source in case.expansion_sources:
        checkbox = current_content(page).get_by_role("checkbox", name=re.compile(rf"\b{source}\b", re.I))
        expect(checkbox).to_have_attribute("aria-checked", "false")
        checkbox.click()
        expect(checkbox).to_have_attribute("aria-checked", "true")
    go_next(page, "种族")

    select_race(page, case)
    go_next(page, "职业")
    select_class(page, case)
    go_next(page, "背景")
    select_background(page, case)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")
    select_skills(page)
    go_next(page, "特性")
    select_features(page, case)
    go_next(page, "专长")
    select_feats(page, case)
    go_next(page, "法术")
    select_spells(page)
    go_next(page, "装备")
    choose_equipment_package(page, case)
    go_next(page, "确认")

    content = current_content(page)
    if case.subclass_id == "beast-master" and not case.catalog_companion:
        expect(content.get_by_text("狼伙伴", exact=True)).to_be_visible()
    content.locator("#character-name").fill(case.character_name)
    content.locator("#player-name").fill("Codex UI Matrix")
    content.get_by_role("button", name=ui_label("保存角色"), exact=True).click()
    page.wait_for_url(re.compile(r"/characters/\d+$"), timeout=30_000)
    character_id = int(page.url.rsplit("/", 1)[1])
    created_ids.append(character_id)
    expect(page.get_by_text(case.character_name, exact=True).first).to_be_visible(
        timeout=15_000,
    )
    assert_persisted(case, request_json(f"/characters/{character_id}"))


def main() -> None:
    request_json("/health")
    executable = browser_executable()
    cases = selected_cases()
    created_ids: list[int] = []
    failures: list[str] = []

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=executable,
        )
        page = browser.new_page(viewport={"width": 1440, "height": 1100})
        console_errors: list[str] = []
        page_errors: list[str] = []
        failed_responses: list[str] = []
        page.on(
            "console",
            lambda message: console_errors.append(message.text)
            if message.type == "error" else None,
        )
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on(
            "response",
            lambda response: failed_responses.append(
                f"{response.status} {response.url}",
            ) if response.status >= 400 and "/api/" in response.url else None,
        )

        try:
            for case in cases:
                started = time.monotonic()
                try:
                    run_case(page, case, created_ids)
                    print(
                        f"PASS {case.class_id}/{case.subclass_id} "
                        f"{case.race_id}/{case.background_id} "
                        f"({time.monotonic() - started:.1f}s)",
                    )
                except Exception as error:  # noqa: BLE001 - aggregate matrix failures
                    screenshot = Path(tempfile.gettempdir()) / (
                        f"dnd5e-ui-matrix-{case.class_id}-{case.subclass_id}.png"
                    )
                    page.screenshot(path=str(screenshot), full_page=True)
                    failures.append(
                        f"{case.class_id}/{case.subclass_id}: {error} "
                        f"(screenshot: {screenshot})",
                    )
                    break
        finally:
            browser.close()
            for character_id in reversed(created_ids):
                delete_character(character_id)

    if console_errors:
        failures.append("console errors: " + " | ".join(console_errors))
    if page_errors:
        failures.append("page errors: " + " | ".join(page_errors))
    if failed_responses:
        failures.append("failed API responses: " + " | ".join(failed_responses))
    if failures:
        raise AssertionError("\n".join(failures))
    print(f"UI creation matrix: {len(cases)} passed, 0 failed")


if __name__ == "__main__":
    try:
        main()
    except TimeoutError as error:
        raise SystemExit(f"Playwright timeout: {error}") from error
