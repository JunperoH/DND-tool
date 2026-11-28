"""Focused browser regression for language, custom background, Tasha and expertise."""
from __future__ import annotations

import re

from playwright.sync_api import expect, sync_playwright

from ui_creation_matrix import (
    CreationCase,
    UI_BASE_URL,
    browser_executable,
    current_content,
    go_next,
    next_button,
    select_background,
    select_class,
    select_features,
    select_feats,
    select_race,
    select_skills,
    select_spells,
    select_standard_array,
    wait_for_step,
)


def start_human(
    page,
    class_id: str = "fighter",
    class_name: str = "Fighter",
    subclass_id: str = "champion",
):
    case = CreationCase(
        class_id, class_name, subclass_id, "Human", "human", "Noble", "noble",
    )
    page.goto(f"{UI_BASE_URL}/characters/new", wait_until="networkidle")
    wait_for_step(page, "规则设定")
    go_next(page, "种族")
    content = current_content(page)
    race_select = content.get_by_role("combobox").nth(0)
    race_select.click()
    human = page.get_by_role("option").filter(
        has_text=re.compile("Human|人类", re.I),
    ).first
    expect(human).to_be_visible(timeout=15_000)
    human.click()
    expect(content.get_by_text("精灵语", exact=True)).to_be_visible(timeout=15_000)
    language_buttons = content.locator("button.rounded-lg.text-left:not([disabled])")
    assert language_buttons.count() >= 19
    for expansion_language in ("吉斯语", "水族语", "风族语"):
        expect(content.get_by_text(expansion_language, exact=True)).to_be_visible()
    language_buttons.first.click()
    go_next(page, "职业")
    select_class(page, case)
    go_next(page, "背景")
    return case


def verify_tasha(page):
    case = start_human(page)
    select_background(page, case)
    go_next(page, "属性")
    select_standard_array(page)
    content = current_content(page)
    content.get_by_text("自定义分配（塔莎规则）", exact=True).click()
    expect(content.get_by_text("原始加值包:", exact=True)).to_be_visible()
    package = content.get_by_text("+1 / +1 / +1 / +1 / +1 / +1", exact=True)
    expect(package).to_be_visible()
    selectors = content.locator('select[aria-label^="种族加值"]')
    expect(selectors).to_have_count(6)
    expect(content.get_by_text("分配完成", exact=True)).to_be_visible()
    expect(next_button(page)).to_be_enabled()


def verify_custom_background(page):
    start_human(page)
    content = current_content(page)
    content.get_by_text("自设背景", exact=False).first.click()
    editor = content.locator('[data-slot="card"]').filter(has_text="配置自设背景")
    editor.get_by_placeholder("例如：边境抄写员").fill("边境抄写员")
    editor.get_by_role("button", name="运动", exact=True).click()
    editor.get_by_role("button", name="奥秘", exact=True).click()
    editor.get_by_role("button", name="书法工具", exact=True).click()
    editor.get_by_role("button", name="精灵语", exact=True).click()
    editor.locator("select").nth(0).select_option("sage")
    editor.locator("select").nth(1).select_option("outlander")
    expect(next_button(page)).to_be_enabled(timeout=10_000)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")
    skill_content = current_content(page)
    expect(skill_content.get_by_text("背景技能", exact=True)).to_be_visible(timeout=15_000)
    expect(skill_content.get_by_text("运动", exact=True).first).to_be_visible()
    expect(skill_content.get_by_text("奥秘", exact=True).first).to_be_visible()


def verify_expertise(page):
    case = start_human(page, "rogue", "Rogue")
    select_background(page, case)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")
    content = current_content(page)
    expect(content.get_by_text("双倍熟练（专精）", exact=True)).to_be_visible()
    for state_label in ("无熟练", "有熟练", "双倍熟练", "熟练加值的一半"):
        expect(content.get_by_text(state_label, exact=True).first).to_be_visible()
    select_skills(page)
    expect(next_button(page)).to_be_enabled(timeout=15_000)
    expect(content.get_by_text("2/2", exact=True).last).to_be_visible()
    assert content.get_by_text("双倍熟练", exact=True).count() >= 3


def verify_duplicate_skill_replacement(page):
    start_human(page, "sorcerer", "Sorcerer", "draconic")
    sage = CreationCase(
        "sorcerer", "Sorcerer", "draconic",
        "Human", "human", "Sage", "sage",
    )
    select_background(page, sage)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")

    content = current_content(page)
    career = content.locator("section").filter(has_text="职业技能选择").first
    arcana = career.get_by_role("button").filter(has_text=re.compile(r"^奥秘"))
    deception = career.get_by_role("button").filter(has_text=re.compile(r"^欺瞒"))
    expect(arcana).to_be_enabled()
    arcana.click()
    deception.click()

    expect(content.get_by_text("重复熟练替代", exact=True)).to_be_visible()
    expect(content.get_by_text(re.compile(r"奥秘：来自 2 个来源"))).to_be_visible()
    expect(next_button(page)).to_be_disabled()
    replacement = content.locator("div.space-y-3.rounded-lg").filter(
        has_text="技能熟练替代",
    )
    replacement.get_by_role("button", name="运动", exact=True).click()
    expect(next_button(page)).to_be_enabled(timeout=10_000)
    expect(content.locator('[data-skill-id="arcana"]')).to_have_attribute(
        "data-proficiency-state", "proficient",
    )
    expect(content.locator('[data-skill-id="athletics"]')).to_have_attribute(
        "data-proficiency-state", "proficient",
    )


def verify_rogue_tool_expertise(page):
    case = start_human(page, "rogue", "Rogue")
    select_background(page, case)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")

    content = current_content(page)
    career = content.locator("section").filter(has_text="职业技能选择").first
    for skill_name in ("杂技", "运动", "欺瞒", "洞悉"):
        career.get_by_role("button").filter(
            has_text=re.compile(rf"^{skill_name}"),
        ).click()

    expertise = content.locator("div.space-y-2.rounded-lg").filter(
        has_text=re.compile(r"1 级专精"),
    ).last
    expertise.get_by_role("button").filter(has_text=re.compile(r"^杂技")).click()
    tool_button = expertise.get_by_role("button").filter(
        has_text=re.compile(r"^盗贼工具 · 工具"),
    )
    expect(tool_button).to_be_enabled()
    tool_button.click()
    expect(next_button(page)).to_be_enabled(timeout=10_000)
    tool_summary = content.locator("section").filter(has_text="当前工具熟练")
    expect(tool_summary.get_by_text("双倍熟练", exact=True)).to_be_visible()
    expect(content.locator('[data-tool-id="thieves-tools"]')).to_have_attribute(
        "data-proficiency-state", "expertise",
    )


def verify_spell_search(page):
    case = start_human(page, "wizard", "Wizard", "evocation")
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

    content = current_content(page)
    search = content.get_by_role("searchbox", name="搜索法术")
    expect(search).to_be_visible(timeout=15_000)
    expect(content.get_by_text(re.compile(r"共 \d+ 个可选法术"))).to_be_visible()

    search.fill("Magic Missile")
    expect(content.get_by_text("Magic Missile", exact=True)).to_be_visible()
    expect(content.get_by_text(re.compile(r"找到 1 / \d+ 个法术"))).to_be_visible()

    search.fill("magic-missile")
    expect(content.get_by_text("Magic Missile", exact=True)).to_be_visible()

    search.fill("definitely-no-such-spell")
    expect(content.get_by_text(re.compile(r"没有找到匹配"))).to_be_visible()
    search.press("Escape")
    expect(search).to_have_value("")
    expect(content.get_by_text(re.compile(r"共 \d+ 个可选法术"))).to_be_visible()


def verify_equipment_category_picker(page):
    case = start_human(page, "bard", "Bard", "lore")
    select_background(page, case)
    go_next(page, "属性")
    select_standard_array(page)
    go_next(page, "技能")
    select_skills(page)
    skill_content = current_content(page)
    assert skill_content.get_by_text("熟练加值的一半", exact=True).count() > 1
    go_next(page, "特性")
    select_features(page, case)
    go_next(page, "专长")
    select_feats(page, case)
    go_next(page, "法术")
    select_spells(page)
    go_next(page, "装备")

    content = current_content(page)
    expect(content.get_by_text("[乐器]", exact=True)).to_be_visible(timeout=15_000)
    assert "musical-instruments" not in content.inner_text()
    category_label = content.get_by_text("[乐器]", exact=True).locator(
        "xpath=ancestor::label[1]",
    )
    category_label.get_by_role("radio").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_text(re.compile(r"从「乐器」中选择 1 项"))).to_be_visible()
    expect(dialog.locator("button.text-left")).to_have_count(10)
    dialog.locator("button.text-left").first.click()
    dialog.get_by_role("button", name="确认", exact=True).click()
    expect(dialog).not_to_be_visible(timeout=5_000)


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=browser_executable(),
        )
        try:
            for verify, result_label in (
                (verify_tasha, "PASS translated language choices and Tasha allocation"),
                (verify_custom_background, "PASS custom background configuration and skill propagation"),
                (verify_expertise, "PASS expertise selection"),
                (verify_duplicate_skill_replacement, "PASS duplicate skill replacement"),
                (verify_rogue_tool_expertise, "PASS rogue thieves-tools expertise"),
                (verify_spell_search, "PASS spell search filtering and clearing"),
                (verify_equipment_category_picker, "PASS concrete musical instrument category picker"),
            ):
                page = browser.new_page(viewport={"width": 1440, "height": 1100})
                try:
                    verify(page)
                    print(result_label)
                finally:
                    page.close()
        finally:
            browser.close()


if __name__ == "__main__":
    main()
