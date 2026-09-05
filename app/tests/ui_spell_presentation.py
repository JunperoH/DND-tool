"""Browser regression for character-wide spell casting methods and metadata localization."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


UI_BASE = os.environ.get("UI_BASE_URL", "http://localhost:5173").rstrip("/")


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


def open_spell(page, spell_id: str):
    method = page.get_by_test_id(f"spell-methods-{spell_id}")
    details = method.locator("xpath=ancestor::details")
    details.locator("summary").click()
    expect(details).to_have_attribute("open", "")
    return details


def main() -> None:
    screenshot_path = os.environ.get(
        "SCREENSHOT_PATH",
        str(Path(tempfile.gettempdir()) / "dnd-character-spell-presentation.png"),
    )
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=browser_executable(),
        )
        page = browser.new_page(viewport={"width": 1440, "height": 1100})
        console_errors: list[str] = []
        page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)
        try:
            page.goto(f"{UI_BASE}/characters/253", wait_until="networkidle")
            page.get_by_test_id("character-tab-spells").click()
            expect(page.get_by_test_id("spellcasting-overview")).to_be_visible()
            expect(page.get_by_test_id("spellcasting-overview")).to_contain_text("法术特性")
            expect(page.get_by_test_id("spellcasting-overview")).not_to_contain_text("每道法术都会列出")
            expect(page.get_by_test_id("spellcasting-overview")).to_contain_text("契约魔法")
            expect(page.get_by_test_id("spellcasting-overview")).to_contain_text("短休恢复")
            expect(page.get_by_test_id("spellcasting-overview")).to_contain_text("超魔法")
            expect(page.get_by_test_id("spellcasting-overview")).to_contain_text("扩展法术列表")
            expect(page.get_by_test_id("spellcasting-overview")).to_contain_text("灵能法术")

            spellcasting_overview = page.get_by_test_id("spellcasting-overview")
            transmuted_spell = page.get_by_test_id(
                "spell-feature-tcoe2020--sorcerer-metamagic-transmuted-spell",
            )
            expect(transmuted_spell).to_contain_text("术法点")
            expect(transmuted_spell).to_contain_text("伤害类型")
            expect(transmuted_spell.locator("details")).to_have_count(0)

            expect(spellcasting_overview.locator(":scope > summary")).to_contain_text("收起")
            spellcasting_overview.locator(":scope > summary").click()
            expect(spellcasting_overview).not_to_have_attribute("open", "")
            expect(transmuted_spell).not_to_be_visible()
            expect(spellcasting_overview.locator(":scope > summary")).to_contain_text("展开")
            spellcasting_overview.locator(":scope > summary").click()
            expect(spellcasting_overview).to_have_attribute("open", "")
            expect(transmuted_spell).to_be_visible()

            expanded_spell_list = page.get_by_test_id("spell-feature-hexblade--expanded-spell-list--lvl1")
            expanded_spell_table = expanded_spell_list.get_by_test_id("feature-rules-table")
            expect(expanded_spell_table).to_be_visible()
            expect(expanded_spell_table.locator("thead")).to_contain_text("法术环位")
            expect(expanded_spell_table.locator("thead")).to_contain_text("法术")
            expect(expanded_spell_table.locator("tbody tr")).to_have_count(5)
            expect(expanded_spell_table.locator("tbody tr").first).to_contain_text("1环")

            psionic_spells = page.get_by_test_id("spell-feature-aberrant-mind--psionic-spells--lvl1")
            psionic_spell_table = psionic_spells.get_by_test_id("feature-rules-table")
            expect(psionic_spell_table).to_be_visible()
            expect(psionic_spell_table.locator("thead")).to_contain_text("职业等级")
            expect(psionic_spell_table.locator("tbody tr")).to_have_count(5)

            hellish_rebuke_method = page.get_by_test_id("spell-methods-hellish-rebuke")
            expect(hellish_rebuke_method).to_contain_text("普通法术位 2/2")
            expect(hellish_rebuke_method).to_contain_text("契约位（1环）2/2")

            hellish_rebuke = open_spell(page, "hellish-rebuke")
            expect(hellish_rebuke).to_contain_text("1个反应")
            expect(hellish_rebuke).not_to_contain_text("which you take")

            hideous_laughter = open_spell(page, "hideous-laughter")
            expect(hideous_laughter).to_contain_text("专注，至多1分钟")
            expect(hideous_laughter).not_to_contain_text("Concentration")

            page.screenshot(path=screenshot_path, full_page=True)

            page.set_viewport_size({"width": 390, "height": 844})
            page.reload(wait_until="networkidle")
            page.get_by_test_id("character-tab-spells").click()
            expect(page.get_by_test_id("spell-methods-hellish-rebuke")).to_be_visible()
            overflow = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
            assert not overflow, "character spell list must not introduce horizontal overflow"
            assert not console_errors, f"browser console errors: {console_errors}"
            print(f"PASS spell casting methods and Chinese metadata; screenshot={screenshot_path}")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
