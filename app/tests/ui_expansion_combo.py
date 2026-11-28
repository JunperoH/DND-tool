"""Browser smoke test for the requested Aberrant Mind + Hexblade build."""
from __future__ import annotations

import re
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from ui_creation_matrix import (
    CreationCase,
    UI_BASE_URL,
    browser_executable,
    choose_equipment_package,
    complete_until_next,
    current_content,
    delete_character,
    go_next,
    request_json,
    select_background,
    select_feats,
    select_race,
    select_skills,
    select_spells,
    select_standard_array,
    wait_for_step,
)


CASE = CreationCase(
    "sorcerer",
    "Sorcerer",
    "aberrant-mind",
    "Half-Orc",
    "half-orc",
    "Charlatan",
    "charlatan",
)


def verify_expansion_api() -> None:
    sorcerer = request_json("/classes/sorcerer")
    warlock = request_json("/classes/warlock")
    aberrant = next(
        subclass for subclass in sorcerer["subclasses"]
        if subclass["id"] == "aberrant-mind"
    )
    hexblade = next(
        subclass for subclass in warlock["subclasses"]
        if subclass["id"] == "hexblade"
    )
    assert aberrant["source"] == "tcoe2020"
    assert aberrant["unlock_level"] == 1
    assert hexblade["source"] == "xgte2017"
    assert hexblade["unlock_level"] == 1

    spells = request_json("/spells?class=warlock&subclass=hexblade")
    spell_names = {spell["name_en"] for spell in spells}
    for expanded_spell in (
        "Shield",
        "Wrathful Smite",
        "Blur",
        "Branding Smite",
        "Blink",
        "Elemental Weapon",
        "Phantasmal Killer",
        "Staggering Smite",
        "Banishing Smite",
        "Cone of Cold",
    ):
        assert expanded_spell in spell_names


def select_multiclass(page) -> None:
    content = current_content(page)
    for class_name in ("Sorcerer", "Warlock"):
        card = content.locator('[role="button"]').filter(
            has_text=re.compile(class_name, re.I),
        ).first
        expect(card).to_be_visible(timeout=15_000)
        card.click()
    expect(content.get_by_text("已选职业: 2", exact=True)).to_be_visible()
    expect(content.get_by_text("总等级: 2", exact=True).last).to_be_visible()


def select_expansion_subclasses(page) -> None:
    content = current_content(page)
    aberrant_select = content.locator(
        'select:has(option[value="aberrant-mind"])',
    )
    hexblade_select = content.locator(
        'select:has(option[value="hexblade"])',
    )
    expect(aberrant_select).to_have_count(1, timeout=15_000)
    expect(hexblade_select).to_have_count(1, timeout=15_000)
    aberrant_text = content.locator(
        'option[value="aberrant-mind"]',
    ).inner_text()
    hexblade_text = content.locator(
        'option[value="hexblade"]',
    ).inner_text()
    assert "塔莎的万事坩埚" in aberrant_text
    assert "珊娜萨的万事指南" in hexblade_text
    aberrant_select.select_option("aberrant-mind")
    hexblade_select.select_option("hexblade")
    complete_until_next(
        page,
        ('button[data-testid^="feature-option-"][aria-pressed="false"]:not([disabled])',),
    )
    expect(content.get_by_role("button", name=re.compile("^灵能法术"))).to_be_visible()
    expect(content.get_by_role("button", name=re.compile("^传心谈话"))).to_be_visible()
    expect(content.get_by_text("Psionic Spells", exact=True)).to_have_count(0)
    expect(content.get_by_text("Telepathic Speech", exact=True)).to_have_count(0)


def run_combo(page) -> int:
    page.goto(f"{UI_BASE_URL}/characters/new", wait_until="networkidle")
    wait_for_step(page, "规则设定")
    go_next(page, "种族")
    select_race(page, CASE)
    go_next(page, "职业")
    select_multiclass(page)
    go_next(page, "背景")
    select_background(page, CASE)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")
    select_skills(page)
    go_next(page, "特性")
    select_expansion_subclasses(page)
    go_next(page, "专长")
    select_feats(page, CASE)
    go_next(page, "法术")

    content = current_content(page)
    search = content.get_by_role("searchbox", name="搜索法术")
    expect(search).to_be_visible(timeout=15_000)
    sorcerer_budget = content.get_by_test_id("wizard-spell-budget-sorcerer")
    warlock_budget = content.get_by_test_id("wizard-spell-budget-warlock")
    expect(sorcerer_budget).to_contain_text("最高可选 1环")
    first_two = [content.get_by_test_id(f"creation-spell-{spell}") for spell in ("mage-armor", "magic-missile")]
    for spell in first_two:
        spell.click()
    expect(sorcerer_budget).to_contain_text("已知 2/2")
    expect(warlock_budget).to_contain_text("已知 0/2")
    search.fill("Feather Fall")
    expect(content.get_by_test_id("creation-spell-feather-fall")).to_be_disabled()
    expect(content.get_by_test_id("wizard-choice-detail")).to_contain_text("术士的法术名额已满")
    class_filter = content.get_by_role("combobox", name="按职业筛选普通法术")
    class_filter.select_option("warlock")
    expect(content.get_by_test_id("creation-spell-feather-fall")).to_have_count(0)
    search.fill("Hex")
    expect(content.get_by_test_id("creation-spell-hex")).to_be_enabled()
    class_filter.select_option("")
    search.clear()
    for spell in first_two:
        spell.click()
    search.fill("Mind Sliver")
    expect(content.get_by_text(re.compile(r"找到 0 / \d+ 个法术"))).to_be_visible()
    search.fill("Shield")
    expect(content.get_by_text("Shield", exact=True)).to_be_visible()
    filters = content.get_by_role("group", name="按选择状态筛选")
    selected_filter = filters.get_by_role("button", name="已选", exact=True)
    all_filter = filters.get_by_role("button", name="全部", exact=True)
    selected_filter.click()
    expect(content.get_by_text("没有匹配的已选法术。")).to_be_visible()
    all_filter.click()
    shield = content.get_by_test_id("creation-spell-shield")
    shield.click()
    selected_filter.click()
    expect(shield).to_have_attribute("aria-pressed", "true")
    search.fill("Fire Bolt")
    expect(content.get_by_text("没有匹配的已选法术。")).to_be_visible()
    search.clear()
    expect(content.locator('button[data-testid^="creation-spell-"]')).to_have_count(1)
    shield.click()
    expect(content.get_by_text("尚未选择法术。")).to_be_visible()
    all_filter.click()
    search.press("Escape")
    select_spells(page)
    go_next(page, "装备")
    choose_equipment_package(page)
    go_next(page, "确认")

    content = current_content(page)
    content.locator("#character-name").fill("界外咒剑测试")
    content.locator("#player-name").fill("Codex Expansion Smoke")
    content.get_by_role("button", name="保存角色", exact=True).click()
    page.wait_for_url(re.compile(r"/characters/\d+$"), timeout=30_000)
    character_id = int(page.url.rsplit("/", 1)[1])

    character = request_json(f"/characters/{character_id}")
    classes = {
        item["class_id"]: (item["level"], item["subclass_id"])
        for item in character["classes"]
    }
    assert classes == {
        "sorcerer": (1, "aberrant-mind"),
        "warlock": (1, "hexblade"),
    }
    assert sum(spell["spell_id"] == "mind-sliver" for spell in character["spells"]) == 1
    return character_id


def main() -> None:
    verify_expansion_api()
    character_id = None
    errors: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=browser_executable(),
        )
        page = browser.new_page(viewport={"width": 1440, "height": 1100})
        page.on(
            "console",
            lambda message: errors.append(message.text)
            if message.type == "error" else None,
        )
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            character_id = run_combo(page)
        except Exception:
            screenshot = Path(tempfile.gettempdir()) / "dnd5e-ui-expansion-combo.png"
            page.screenshot(path=str(screenshot), full_page=True)
            print(f"Expansion combo screenshot: {screenshot}")
            raise
        finally:
            browser.close()
            if character_id is not None:
                delete_character(character_id)
    assert not errors, "browser errors: " + " | ".join(errors)
    print("PASS sorcerer/aberrant-mind + warlock/hexblade")


if __name__ == "__main__":
    main()
