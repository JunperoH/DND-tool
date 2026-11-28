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


def contrast_ratio(locator) -> float:
    return locator.evaluate(
        """element => {
          const rgb = value => {
            const match = value.match(/[\\d.]+/g);
            return match ? match.slice(0, 3).map(Number) : [0, 0, 0];
          };
          const luminance = color => {
            const channels = rgb(color).map(value => {
              const normalized = value / 255;
              return normalized <= 0.04045
                ? normalized / 12.92
                : Math.pow((normalized + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
          };
          let surface = element.parentElement;
          while (surface) {
            const background = getComputedStyle(surface).backgroundColor;
            if (background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent') {
              const foregroundLum = luminance(getComputedStyle(element).color);
              const backgroundLum = luminance(background);
              return (Math.max(foregroundLum, backgroundLum) + 0.05)
                / (Math.min(foregroundLum, backgroundLum) + 0.05);
            }
            surface = surface.parentElement;
          }
          return 0;
        }"""
    )


def run(page) -> None:
    page.goto(f"{UI_BASE_URL}/characters/new", wait_until="networkidle")
    wait_for_step(page, "规则设定")
    content = current_content(page)

    checkboxes = content.get_by_role("checkbox")
    assert checkboxes.count() == 11
    assert content.get_by_role("checkbox", checked=True).count() == 7
    for source in ("SCAG", "EGW", "SCC", "DMG"):
        checkbox = content.get_by_role("checkbox", name=re.compile(rf"\b{source}\b"))
        expect(checkbox).to_have_attribute("aria-checked", "false")
    expect(content.get_by_text("玩家手册 2014", exact=True)).to_be_visible()
    phb_badge = content.get_by_text("PHB", exact=True)
    expect(phb_badge).to_be_visible()
    assert contrast_ratio(phb_badge) >= 4.5, "PHB badge text contrast is below WCAG AA"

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
    expect(content.get_by_text("禽爪", exact=True)).to_be_visible()
    expect(content.get_by_text("呼风者", exact=True)).to_be_visible()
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
