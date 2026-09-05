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
        ("button.rounded-lg.text-left.transition-colors:not([disabled])",),
    )
    expect(content.get_by_text("灵能法术", exact=True)).to_be_visible()
    expect(content.get_by_text("传心谈话", exact=True)).to_be_visible()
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
    search.fill("Mind Sliver")
    expect(content.get_by_text("Mind Sliver", exact=True).first).to_be_visible()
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
