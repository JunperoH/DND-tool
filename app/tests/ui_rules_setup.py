"""Browser regression for source selection and the compact race picker."""
from __future__ import annotations

import re

from playwright.sync_api import expect, sync_playwright

from ui_creation_matrix import (
    UI_BASE_URL,
    browser_executable,
    current_content,
    go_next,
    wait_for_step,
)


def run(page) -> None:
    page.goto(f"{UI_BASE_URL}/characters/new", wait_until="networkidle")
    wait_for_step(page, "规则设定")
    content = current_content(page)

    checkboxes = content.get_by_role("checkbox")
    assert checkboxes.count() == 7
    assert all(
        checkboxes.nth(index).get_attribute("aria-checked") == "true"
        for index in range(checkboxes.count())
    )
    expect(content.get_by_text("玩家手册 2014", exact=True)).to_be_visible()

    content.get_by_role("button", name="仅核心规则", exact=True).click()
    assert all(
        checkboxes.nth(index).get_attribute("aria-checked") == "false"
        for index in range(checkboxes.count())
    )
    content.get_by_role("checkbox", name=re.compile("多元宇宙的怪物")).click()
    assert sum(
        checkboxes.nth(index).get_attribute("aria-checked") == "true"
        for index in range(checkboxes.count())
    ) == 1

    go_next(page, "种族")
    content = current_content(page)
    race_select = content.get_by_role("combobox").nth(0)
    race_select.click()
    options = page.get_by_role("option")
    expect(options).to_have_count(39, timeout=15_000)
    option_count = options.count()
    assert option_count == 39, (
        f"core + MotM should expose 9 + 30 races, got {option_count}"
    )
    expect(page.get_by_text("费资本的巨龙宝库", exact=True)).to_have_count(0)
    aarakocra = options.filter(has_text=re.compile("Aarakocra|阿拉寇卡", re.I)).first
    expect(aarakocra).to_be_visible()
    aarakocra.click()

    expect(content.get_by_text("飞行", exact=True)).to_be_visible(timeout=15_000)
    expect(content.get_by_text("利爪", exact=True)).to_be_visible()
    expect(content.get_by_text("唤风者", exact=True)).to_be_visible()
    rendered_text = content.inner_text()
    internal_id_lines = [
        line for line in rendered_text.splitlines()
        if re.search(r"\b(?:motm|vgm|mtof|ftod|gotg|xgte|tcoe)\d{4}-", line)
    ]
    assert not internal_id_lines, internal_id_lines


def main() -> None:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=browser_executable(),
        )
        try:
            run(browser.new_page(viewport={"width": 1280, "height": 900}))
            print("rules setup UI regression passed")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
