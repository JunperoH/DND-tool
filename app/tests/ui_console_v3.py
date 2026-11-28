"""Exercise v3 shortcuts and persistence against the isolated application stack."""
import json
import os
import urllib.request
from playwright.sync_api import expect, sync_playwright

API, UI = os.environ["API_BASE_URL"], os.environ["UI_BASE_URL"]
assert ":3001/" not in API and ":5173" not in UI


def api(path, method="GET", data=None):
    body = None if data is None else json.dumps(data).encode()
    request = urllib.request.Request(API + path, data=body, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def serve_legacy_rule_index(route):
    response = route.fetch()
    entries = response.json()
    for entry in entries:
        prefixes = ("group_", "subgroup_")
        if entry["kind"] == "equipment" and entry.get("group_id") == "adventuring-gear":
            prefixes = ("subgroup_",)
        for key in list(entry):
            if key.startswith(prefixes):
                del entry[key]
    route.fulfill(response=response, json=entries)


def check_adventuring_gear(lookup):
    search = lookup.get_by_test_id("rule-lookup-search")
    search.fill("")
    gear = lookup.get_by_test_id("rule-directory-equipment:adventuring-gear")
    gear.locator(":scope > summary").click()
    expect(gear.locator(":scope > .v3-rule-directory-content > details")).to_have_count(7)
    expect(gear.get_by_test_id("rule-directory-equipment:adventuring-gear:general")).to_have_count(0)
    ammunition = gear.get_by_test_id("rule-directory-equipment:adventuring-gear:ammunition")
    ammunition.locator(":scope > summary").click()
    expect(ammunition.get_by_test_id("rule-entry-equipment:arrow")).to_be_visible()
    search.fill("箭矢")
    expect(gear.get_by_test_id("rule-entry-equipment:arrow")).to_have_count(1)


def check_header_widths(page):
    for width in (320, 390, 540, 768, 1024, 1366):
        page.set_viewport_size({"width": width, "height": 850})
        layout = page.evaluate("""() => {
            const selectors = [
                '.v3-console-header', '.v3-vitals', '.v3-hp-actions', '.v3-temp-actions', '.v3-saves', '.v3-save-list', '.v3-tabbar',
                '.v3-tabbar [role=tablist]', '.v3-sidebar-resources', '.v3-sidebar-checks', '.v3-timeline'
            ];
            const chips = [...document.querySelectorAll('.v3-save-chip')];
            const amount = document.querySelector('[data-testid="hp-amount"]')?.getBoundingClientRect();
            const damage = document.querySelector('[data-testid="take-damage"]')?.getBoundingClientRect();
            const heal = document.querySelector('[data-testid="heal"]')?.getBoundingClientRect();
            const save = chips[0].getBoundingClientRect();
            const saves = document.querySelector('.v3-saves').getBoundingClientRect();
            const healthCard = document.querySelector('.v3-health-card').getBoundingClientRect();
            const health = document.querySelector('.v3-vital-hp').getBoundingClientRect();
            const temp = document.querySelector('.v3-temp-actions')?.getBoundingClientRect();
            const vitalsCard = document.querySelector('.v3-other-vitals').getBoundingClientRect();
            const savesCard = document.querySelector('.v3-overview-actions').getBoundingClientRect();
            return {
                overflowing: selectors.filter(selector => {
                    const section = document.querySelector(selector);
                    return section && (section.scrollWidth > section.clientWidth + 1 ||
                        ['auto', 'scroll'].includes(getComputedStyle(section).overflowX));
                }),
                saves: chips.length,
                rows: new Set(chips.map(chip => Math.round(chip.getBoundingClientRect().top))).size,
                viewportOverflow: document.documentElement.scrollWidth > innerWidth,
                hpControlsAligned: !amount || (Math.abs(amount.top - damage.top) < 1 && Math.abs(damage.top - heal.top) < 1 &&
                    Math.abs(amount.height - damage.height) < 1 && Math.abs(damage.height - heal.height) < 1 &&
                    Math.abs(damage.width - heal.width) < 1 && damage.right < heal.left),
                desktopActionsAligned: !heal || (heal.right < save.left && Math.abs(heal.top - save.top) < 1),
                savesRightAligned: Math.abs(saves.right - Math.max(...chips.map(chip => chip.getBoundingClientRect().right))) < 1,
                desktopCardsAligned: !heal || (healthCard.right < vitalsCard.left && vitalsCard.bottom < savesCard.top &&
                    Math.abs(healthCard.top - vitalsCard.top) < 1 && Math.abs(healthCard.bottom - savesCard.bottom) < 1 &&
                    Math.abs(vitalsCard.left - savesCard.left) < 1 && Math.abs(vitalsCard.right - savesCard.right) < 1 &&
                    health.width >= 88 && health.right <= temp.left + 1 && temp.right <= healthCard.right),
            };
        }""")
        assert not layout["overflowing"] and not layout["viewportOverflow"], (width, layout)
        assert layout["saves"] == 6
        assert layout["hpControlsAligned"] and layout["savesRightAligned"], (width, layout)
        if width <= 390:
            assert layout["rows"] > 1, (width, layout)
        if width >= 1024:
            assert layout["desktopActionsAligned"] and layout["desktopCardsAligned"], (width, layout)
        if width == 1366:
            assert layout["rows"] == 1, (width, layout)


def check_action_controls(cards):
    geometry = [card.evaluate("""card => {
        const bounds = card.getBoundingClientRect();
        const action = card.querySelector('.v3-card-use').getBoundingClientRect();
        const favorite = card.querySelector('.v3-card-favorite').getBoundingClientRect();
        return {
            actionInset: bounds.right - action.right,
            favoriteInset: bounds.right - favorite.right,
            width: action.width,
            height: action.height,
            aligned: Math.abs(action.top - favorite.top) < 1 && Math.abs(action.height - favorite.height) < 1,
            fits: card.scrollWidth <= card.clientWidth + 1,
        };
    }""") for card in cards]
    reference = geometry[0]
    for current in geometry:
        assert current["aligned"] and current["fits"], geometry
        for key in ("actionInset", "favoriteInset", "width", "height"):
            assert abs(current[key] - reference[key]) < 1, geometry


character = api("/characters", "POST", {
    "name": "V3 console test",
    "race_id": "human",
    "level": 3,
    "max_hp": 20,
    "current_hp": 20,
    "ability_scores_json": '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":16}',
    "spell_slots_total_json": "[4,2]",
    "_classes": [{"class_id": "sorcerer", "level": 3, "spellcasting_ability": "cha"}],
    "_spells": [{"spell_id": spell, "spellcasting_source": "sorcerer", "is_prepared": 1}
                for spell in ("fire-bolt", "burning-hands", "chromatic-orb", "magic-missile")],
    "_features": [{"feature_id": "font-of-magic", "name": "Font of Magic", "source_type": "class:sorcerer"}],
    "_inventory": [{"equipment_id": "longsword", "quantity": 1, "is_equipped": 1}],
})
cid = character["id"]
route = f"/characters/{cid}"

try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1366, "height": 850})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(UI + route, wait_until="networkidle")
        board = page.get_by_test_id("combat-board")
        timeline = board.locator("aside > #combat-history")
        expect(timeline).to_be_visible()
        expect(board.get_by_test_id("attack-actions")).to_have_count(0)
        expect(board.get_by_test_id("class-effect-tools")).to_have_count(0)
        close_workspace = page.get_by_role("button", name="关闭查阅栏", exact=True)
        expect(board.get_by_test_id("open-combat-turns")).to_have_count(0)
        board.get_by_test_id("open-action-weapon:longsword").click()
        expect(board.get_by_test_id("combat-action-weapon:longsword")).to_be_visible()
        expect(board.get_by_test_id("weapon-attack-tools")).to_have_count(0)
        close_workspace.click()
        page.get_by_test_id("combat-overview").locator('a[href="#combat-effects"]').click()
        expect(board.locator("#combat-effects").get_by_test_id("class-effect-tools")).to_be_attached()
        expect(board.get_by_test_id("legacy-combat-turns")).to_have_count(0)
        close_workspace.click()
        board.get_by_role("button", name="法术", exact=True).click()
        expect(board.get_by_test_id("combat-spell-card-spell:fire-bolt")).to_be_visible()
        expect(board.get_by_test_id("combat-action-card-weapon:longsword")).to_have_count(0)
        board.get_by_role("button", name="我的收藏", exact=True).click()
        expect(board.get_by_test_id("new-dice-preset")).to_be_visible()
        board.get_by_role("button", name="推荐", exact=True).click()
        dice_mode = board.get_by_test_id("combat-dice-preference")
        expect(dice_mode).to_have_attribute("aria-pressed", "true")
        page.get_by_test_id("v3-save-dex").click()
        popup = page.get_by_test_id("v3-save-popover")
        popup.get_by_label("原始 d20（1 颗）").fill("10")
        popup.get_by_role("button", name="记录", exact=True).click()
        expect(page.get_by_test_id("saving-throw-strip").get_by_role("status")).to_contain_text("12")
        fire_bolt = board.get_by_test_id("combat-spell-card-spell:fire-bolt")
        sword = board.get_by_test_id("combat-action-card-weapon:longsword")
        levelled = board.get_by_test_id("combat-spell-card-spell:magic-missile")
        action_cards = (sword, fire_bolt, levelled)
        cast_button = fire_bolt.get_by_test_id("open-spell-spell:fire-bolt")
        center = board.get_by_test_id("combat-center")
        left_column = board.locator(".v3-combat-main")
        right_column = board.locator(".v3-combat-rail")
        expect(center).to_be_hidden()
        wide_left = left_column.bounding_box()
        fixed_right = right_column.bounding_box()
        assert fire_bolt.bounding_box()["height"] < 64
        check_action_controls(action_cards)
        slot_bounds = levelled.get_by_label("法术位", exact=True).bounding_box()
        levelled_cast = levelled.get_by_test_id("open-spell-spell:magic-missile").bounding_box()
        assert abs(slot_bounds["y"] - levelled_cast["y"]) < 1
        assert abs(slot_bounds["height"] - levelled_cast["height"]) < 1
        before = api(route)["revision"]
        cast_button.click()
        fire_bolt_form = center.get_by_test_id("combat-action-spell:fire-bolt")
        expect(fire_bolt_form).to_be_visible()
        assert left_column.bounding_box()["width"] < wide_left["width"]
        assert abs(center.bounding_box()["width"] - fixed_right["width"]) < 1
        expect(fire_bolt.get_by_role("button", name="施放", exact=True)).to_have_count(1)
        expect(page.get_by_test_id("combat-sidebar-focus")).to_be_visible()
        assert api(route)["revision"] == before
        cast_button.click()
        expect(center).to_be_hidden()
        assert abs(left_column.bounding_box()["width"] - wide_left["width"]) < 1
        expect(page.get_by_test_id("combat-sidebar-focus")).to_be_visible()
        expect(page.get_by_test_id("feature-quick-reference")).to_be_visible()
        expect(page.get_by_test_id("combat-sidebar-resources").get_by_test_id("regular-remaining-1")).to_have_text("4 / 4")
        expect(cast_button).to_have_text("施放")
        cast_button.click()
        fire_bolt_form.get_by_test_id("quick-cast-cantrip").click()
        cast_dialog = page.get_by_test_id("spell-cast-dialog")
        record = cast_dialog.get_by_test_id("exact-cast-record").filter(visible=True)
        close_cast = cast_dialog.get_by_role("button", name="关闭施法结算", exact=True)
        expect(record).to_be_visible()
        expect(center.get_by_test_id("spell-cast-dialog")).to_be_visible()
        left = left_column.bounding_box()
        middle = center.bounding_box()
        right = right_column.bounding_box()
        assert left["x"] + left["width"] < middle["x"] and middle["x"] + middle["width"] < right["x"]
        assert abs(middle["width"] - right["width"]) < 1 and abs(right["x"] - fixed_right["x"]) < 1
        expect(page.get_by_test_id("combat-sidebar-resources")).to_be_visible()
        physical_cast = record.get_attribute("data-cast-id")
        expect(record.get_by_label("命中原始骰点", exact=True)).to_be_visible()
        record.get_by_label("命中原始骰点", exact=True).fill("12")
        record.get_by_test_id("spell-roll-attack").click()
        expect(record.get_by_test_id("spell-attack-result")).to_contain_text("17")
        target_ac = record.get_by_label("本击目标 AC", exact=True)
        expect(target_ac).to_be_hidden()
        record.get_by_text("核对目标 AC", exact=True).click()
        target_ac.fill("18")
        expect(record.get_by_text("按目标 AC 建议", exact=False)).to_contain_text("未命中")
        record.get_by_test_id("spell-outcome-hit").click()
        expect(record.get_by_test_id("spell-attack-result").locator('[data-outcome="hit"]')).to_have_text("命中")
        expect(record.get_by_test_id("spell-roll-damage")).to_have_count(0)
        expect(record.get_by_text("伤害记录", exact=True)).to_have_count(0)
        close_cast.click()
        expect(center).to_be_hidden()
        assert abs(left_column.bounding_box()["width"] - wide_left["width"]) < 1
        expect(cast_button).to_be_focused()
        expect(fire_bolt.get_by_role("button")).to_have_count(3)
        for width in (320, 390, 768, 1024, 1366):
            page.set_viewport_size({"width": width, "height": 850})
            check_action_controls(action_cards)
        cast_button.click()
        fire_bolt_form.get_by_test_id("quick-cast-cantrip").click()
        expect(record).to_be_visible()
        expect(record).not_to_have_attribute("data-cast-id", physical_cast)
        expect(record.get_by_test_id("spell-attack-result")).to_have_count(0)
        page.keyboard.press("Escape")
        expect(cast_dialog).to_be_hidden()
        if timeline.get_by_test_id("toggle-combat-history").get_attribute("aria-expanded") == "false":
            timeline.get_by_test_id("toggle-combat-history").click()
        timeline.get_by_role("button", name="施法", exact=True).click()
        expect(timeline.locator('li[data-kind="roll"]')).to_have_count(0)
        older = timeline.get_by_role("button", name="施法记录 · 火焰箭", exact=True).last
        older.click()
        old_record = record
        expect(old_record).to_have_attribute("data-cast-id", physical_cast)
        expect(old_record.get_by_test_id("spell-attack-result")).to_contain_text("17")
        expect(old_record.get_by_test_id("spell-roll-damage")).to_be_visible()
        expect(old_record.get_by_text("本次法术规则", exact=True)).to_have_count(0)
        expect(old_record.locator(":scope > header strong")).to_have_count(0)
        close_cast.click()
        expect(older).to_be_focused()
        timeline.get_by_role("button", name="全部记录", exact=True).click()
        fire_bolt_roll = timeline.locator('li[data-kind="roll"]').filter(has_text="火焰箭")
        expect(fire_bolt_roll).to_contain_text("17")
        expect(fire_bolt_roll.locator("details")).to_have_count(0)
        dice_mode.click()
        expect(dice_mode).to_have_attribute("aria-pressed", "false")

        page.goto(UI + route + "#tab=spells", wait_until="networkidle")
        spell_panel = page.locator("#character-panel-spells")
        expect(spell_panel).to_be_visible()
        expect(page.locator("#character-panel-combat")).to_be_hidden()
        spell_search = page.get_by_role("searchbox", name="搜索法术")
        spell_search.fill("fire bolt")
        expect(spell_panel.get_by_test_id("spell-methods-fire-bolt")).to_be_visible()
        expect(spell_panel.get_by_test_id("spell-methods-burning-hands")).to_be_hidden()

        # The global lookup uses the rule library, even for spells the character does not know.
        before_lookup = api(route)["revision"]
        page.keyboard.press("Control+k")
        lookup = page.get_by_role("dialog", name="规则速查")
        expect(lookup).to_be_visible()
        categories = lookup.get_by_role("tablist", name="规则分类")
        expect(categories.get_by_role("tab")).to_have_count(7)
        rule_search = lookup.get_by_test_id("rule-lookup-search")
        expect(rule_search).to_be_focused()
        rule_search.fill("fireball")
        fireball = lookup.get_by_test_id("rule-entry-spell:fireball")
        expect(fireball).to_be_visible()
        categories.get_by_role("tab", name="职业特性").click()
        expect(fireball).to_be_hidden()
        categories.get_by_role("tab", name="职业特性").press("ArrowRight")
        expect(categories.get_by_role("tab", name="专长")).to_have_attribute("aria-selected", "true")
        categories.get_by_role("tab", name="法术", exact=True).click()
        expect(rule_search).to_have_value("fireball")
        fireball.get_by_role("button").click()
        fireball_rule = fireball.get_by_test_id("rule-lookup-detail")
        expect(fireball_rule).to_contain_text("射程")
        expect(fireball_rule.get_by_role("heading", name="升环施法")).to_be_visible()
        expect(fireball_rule).not_to_contain_text("飞行术")
        expect(lookup.get_by_test_id("rule-directory-spell:3").get_by_test_id("rule-entry-spell:fireball")).to_be_visible()
        rule_search.fill("")
        expect(lookup.locator('details[data-testid^="rule-directory-spell:"] > summary > strong')).to_have_text(
            ["戏法", *[f"{level}环" for level in range(1, 10)]]
        )
        cantrips = lookup.get_by_test_id("rule-directory-spell:0")
        cantrip_count = int(cantrips.locator("summary .v3-rule-directory-count").inner_text())
        cantrips.locator("summary").press("Enter")
        expect(cantrips.locator("article")).to_have_count(32)
        expect(cantrips.get_by_role("button", name="显示更多")).to_be_visible()
        cantrips.get_by_role("button", name="显示更多").click()
        expect(cantrips.locator("article")).to_have_count(min(cantrip_count, 64))
        categories.get_by_role("tab", name="职业特性").click()
        wizard = lookup.get_by_test_id("rule-directory-feature:wizard")
        wizard.locator("summary").click()
        base_class = wizard.get_by_test_id("rule-directory-feature:wizard:base")
        expect(base_class.get_by_text("基础职业特性", exact=True)).to_be_visible()
        base_class.locator("summary").click()
        expect(base_class.get_by_test_id("rule-entry-feature:arcane-recovery")).to_be_visible()
        rule_search.fill("塑能学派 sculpt spells")
        evocation = wizard.get_by_test_id("rule-directory-feature:wizard:evocation")
        sculpt_spells = evocation.get_by_test_id("rule-entry-feature:sculpt-spells")
        sculpt_spells.get_by_role("button").click()
        expect(sculpt_spells.get_by_test_id("rule-lookup-detail")).to_be_visible()
        categories.get_by_role("tab", name="装备", exact=True).click()
        rule_search.fill("简易近战 匕首")
        weapon = lookup.get_by_test_id("rule-directory-equipment:weapon")
        simple_melee = weapon.get_by_test_id("rule-directory-equipment:weapon:simple-melee")
        dagger = simple_melee.get_by_test_id("rule-entry-equipment:dagger")
        dagger.get_by_role("button").click()
        expect(dagger.get_by_test_id("rule-lookup-detail")).to_contain_text("伤害")
        rule_search.fill("水上载具")
        expect(lookup.get_by_test_id("rule-directory-equipment:mounts-and-vehicles:waterborne-vehicles")).to_be_visible()
        check_adventuring_gear(lookup)
        categories.get_by_role("tab", name="状态").click()
        rule_search.fill("unconscious")
        condition = lookup.get_by_test_id("rule-entry-condition:unconscious")
        condition.get_by_role("button").click()
        expect(condition.get_by_test_id("rule-lookup-detail")).to_be_visible()
        categories.get_by_role("tab", name="基础规则").click()
        rule_search.fill("掩护")
        cover = lookup.get_by_test_id("rule-entry-basic:cover")
        cover.get_by_role("button").click()
        expect(cover.get_by_test_id("rule-lookup-detail")).to_contain_text("+5")
        assert api(route)["revision"] == before_lookup
        page.keyboard.press("Escape")
        expect(lookup).to_be_hidden()
        expect(spell_search).to_have_value("fire bolt")

        page.route("**/api/rules/reference", serve_legacy_rule_index)
        page.keyboard.press("Control+k")
        categories.get_by_role("tab", name="职业特性").click()
        expect(wizard).to_be_visible()
        expect(lookup.get_by_test_id("rule-directory-feature:other")).to_have_count(0)
        rule_search.fill("塑能学派 sculpt spells")
        expect(sculpt_spells).to_be_visible()
        categories.get_by_role("tab", name="装备", exact=True).click()
        rule_search.fill("简易近战 匕首")
        expect(dagger).to_be_visible()
        rule_search.fill("水上载具")
        expect(lookup.get_by_test_id("rule-directory-equipment:mounts-and-vehicles:waterborne-vehicles")).to_be_visible()
        check_adventuring_gear(lookup)
        lookup.get_by_role("button", name="关闭速查").click()
        expect(lookup).to_be_hidden()
        page.unroute("**/api/rules/reference", serve_legacy_rule_index)

        page.get_by_test_id("character-tab-combat").click()
        board = page.get_by_test_id("combat-board")
        overview = page.get_by_test_id("combat-overview")
        expect(overview.locator('a[href="#combat-resources"], a[href="#combat-checks"], a[href="#combat-items"], a[href="#combat-saves"]')).to_have_count(0)
        resources = board.get_by_test_id("combat-sidebar-resources")
        manage = resources.get_by_test_id("toggle-combat-resources")
        expect(resources.get_by_test_id("regular-remaining-1")).to_have_text("4 / 4")
        slot_spend = resources.get_by_test_id("spend-regular-1")
        slot_return = resources.get_by_test_id("return-regular-1")
        expect(manage).to_have_attribute("aria-expanded", "false")
        expect(slot_spend).to_be_visible()
        expect(slot_return).to_be_visible()
        expect(slot_return).to_be_disabled()
        assert abs(slot_spend.bounding_box()["y"] - slot_return.bounding_box()["y"]) < 1
        slot_spend.click()
        expect(resources.get_by_test_id("regular-remaining-1")).to_have_text("3 / 4")
        slot_return.click()
        expect(resources.get_by_test_id("regular-remaining-1")).to_have_text("4 / 4")
        manage.click()
        resources.get_by_role("button", name="添加资源", exact=True).click()
        resources.get_by_role("textbox", name="资源名称").fill("测试次数")
        resources.get_by_role("button", name="添加资源", exact=True).click()
        custom = resources.get_by_role("listitem").filter(has_text="测试次数")
        expect(custom).to_contain_text("1 / 1")
        manage.click()
        custom.get_by_role("button", name="使用 1 次 · 测试次数", exact=True).click()
        expect(custom).to_contain_text("0 / 1")
        custom.get_by_role("button", name="返还 1 次 · 测试次数", exact=True).click()
        expect(custom).to_contain_text("1 / 1")
        manage.click()
        custom.get_by_role("button", name="移除", exact=True).click()
        expect(custom).to_have_count(0)
        manage.click()
        expect(page.get_by_test_id("combat-inspector")).to_be_hidden()
        checks = board.get_by_test_id("ability-checks")
        expect(checks.get_by_role("heading", name="属性与技能检定")).to_be_visible()
        expect(checks.get_by_label("已知 DC（可留空）")).to_have_count(0)
        checks.get_by_label("检定项目", exact=True).select_option("perception")
        preview = checks.get_by_test_id("ability-check-preview")
        base_bonus = int(preview.inner_text().split()[1])
        check_options = checks.locator(".v3-check-options details")
        check_options.locator("summary").click()
        expect(check_options.locator("input,select,textarea")).to_have_count(1)
        modifier = check_options.get_by_label("额外检定加值", exact=True)
        modifier.fill("3")
        physical_check = checks.get_by_role("checkbox", name="录入本次实体骰")
        physical_check.check()
        checks.get_by_label("原始 d20 点数（1 颗）").fill("10")
        checks.get_by_test_id("roll-ability-check").click()
        expect(checks.get_by_text("检定记录", exact=True)).to_be_visible()
        expect(modifier).to_have_value("")
        assert json.loads(api(route)["combat_state_json"])["classState"]["abilityChecks"][-1]["original"]["total"] == 13 + base_bonus
        physical_check.uncheck()
        timeline = board.get_by_test_id("combat-history")
        if timeline.get_by_test_id("toggle-combat-history").get_attribute("aria-expanded") == "true":
            timeline.get_by_test_id("toggle-combat-history").click()
        expect(timeline.get_by_role("button", name="写备注", exact=True)).to_be_hidden()
        expect(manage).to_have_attribute("aria-expanded", "false")
        action_search = board.get_by_role("textbox", name="搜索行动", exact=True)
        action_search.fill("burning hands")
        spell_card = board.get_by_test_id("combat-spell-card-spell:burning-hands")
        spell_card.get_by_test_id("open-spell-spell:burning-hands").click()
        center.get_by_test_id("combat-action-spell:burning-hands").get_by_test_id("quick-cast").click()
        expect(cast_dialog).to_be_visible()
        record.get_by_test_id("quick-target-save-failed").click()
        expect(record.get_by_test_id("spell-target-last-save")).to_contain_text("豁免失败")
        close_cast.click()
        assert json.loads(api(route)["spell_slots_used_json"])[0] == 1
        action_search.clear()
        page.get_by_test_id("v3-save-dex").click()
        save_status = page.get_by_test_id("saving-throw-strip").get_by_role("status")
        expect(save_status).to_contain_text("敏捷豁免")
        save_trigger = page.get_by_role("button", name="敏捷 豁免选项")
        save_trigger.click()
        save_popup = page.get_by_role("dialog", name="敏捷豁免 +2")
        expect(save_popup).to_be_visible()
        expect(save_popup.get_by_text("属性调整")).to_be_visible()
        expect(save_popup.get_by_text("熟练加值")).to_be_visible()
        assert abs(save_popup.bounding_box()["x"] - save_trigger.bounding_box()["x"]) < 100
        expect(page.get_by_test_id("combat-inspector")).to_be_hidden()
        save_dc = save_popup.get_by_label("DC", exact=True)
        expect(save_dc).to_be_focused()
        save_dc.fill("30")
        save_dc.press("Enter")
        expect(save_popup).to_be_hidden()
        expect(save_status).to_contain_text("/ DC 30 · 失败")
        if timeline.get_by_test_id("toggle-combat-history").get_attribute("aria-expanded") == "false":
            timeline.get_by_test_id("toggle-combat-history").click()
        timeline.get_by_role("button", name="豁免", exact=True).click()
        timeline_log = timeline.get_by_test_id("class-action-log")
        expect(timeline_log).to_contain_text("敏捷豁免")
        expect(timeline_log).to_contain_text("豁免失败")
        assert timeline_log.locator('li:not([data-save])').count() == 0
        page.get_by_test_id("saving-throw-strip").get_by_role("button", name="更多豁免选项", exact=True).click()
        expect(board.get_by_test_id("saving-throws")).to_be_visible()
        board.locator("#combat-saves > summary").click()
        timeline.get_by_role("button", name="全部记录", exact=True).click()
        check_header_widths(page)
        save_trigger.click()
        expect(save_dc).to_have_value("30")
        page.keyboard.press("Escape")
        expect(save_popup).to_be_hidden()
        expect(save_trigger).to_be_focused()
        board.get_by_role("textbox", name="搜索行动", exact=True).fill("fire bolt")
        cast_button.click()
        fire_bolt_form.get_by_test_id("quick-cast-cantrip").click()
        record.get_by_test_id("spell-roll-attack").click()
        expect(record.get_by_test_id("spell-attack-result")).to_be_visible()
        close_cast.click()
        state = json.loads(api(route)["combat_state_json"])
        assert any(row["kind"] == "attack" and row["sourceActionId"] == "spell:fire-bolt" for row in state["history"])
        assert any(row.get("purpose") == "save" for row in state["history"])

        page.get_by_test_id("long-rest").click()
        expect(page.get_by_test_id("rest-success")).to_contain_text("3/4 → 4/4")
        expect(page.get_by_test_id("rest-preview")).to_have_count(0)
        assert json.loads(api(route)["spell_slots_used_json"])[0] == 0

        board.get_by_role("textbox", name="搜索行动", exact=True).fill("magic missile")
        missile = board.get_by_test_id("combat-spell-card-spell:magic-missile")
        missile_options = missile.get_by_test_id("open-spell-spell:magic-missile")
        for width in (320, 390, 768, 1024, 1366):
            page.set_viewport_size({"width": width, "height": 850})
            quick_slot = missile.get_by_label("法术位", exact=True)
            expect(quick_slot).to_be_visible()
            original_slot = quick_slot.input_value()
            if width == 1366:
                quick_slot.select_option(index=1)
            missile_options.click()
            detailed = center.get_by_test_id("combat-action-spell:magic-missile")
            expect(detailed).to_be_visible()
            if width == 1366:
                detailed_slot = detailed.get_by_test_id("quick-slot")
                expect(detailed_slot).to_have_value(quick_slot.input_value())
                detailed_slot.select_option(original_slot)
                expect(quick_slot).to_have_value(original_slot)
            bounds = missile.bounding_box()
            assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= width
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert missile.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
            close_workspace.click()
        missile_options.click()
        detailed.get_by_test_id("quick-cast").click()
        expect(record.get_by_test_id("spell-cast-receipt")).to_contain_text("已施放")
        expect(timeline.get_by_role("button", name="施法记录 · 魔法飞弹", exact=True)).to_have_text("魔法飞弹 · 消耗 1 个 1 环法术位")
        expect(record.get_by_test_id("spell-manual-instance-0")).to_have_count(0)
        close_cast.click()
        expect(page.get_by_test_id("combat-inspector")).to_be_hidden()
        assert json.loads(api(route)["spell_slots_used_json"])[0] == 1

        board.get_by_role("textbox", name="搜索行动", exact=True).fill("burning hands")
        burning = board.get_by_test_id("combat-spell-card-spell:burning-hands")
        burning_cast = burning.get_by_test_id("open-spell-spell:burning-hands")
        burning_cast.click()
        center.get_by_test_id("combat-action-spell:burning-hands").get_by_test_id("quick-cast").click()
        save_record = record
        expect(save_record).to_contain_text("桌上目标")
        expect(save_record).to_contain_text("DC 13")
        save_record.get_by_test_id("quick-target-save-passed").click()
        expect(save_record.get_by_test_id("spell-target-last-save")).to_contain_text("豁免成功")
        expect(save_record.get_by_test_id("spell-roll-damage")).to_have_count(0)
        expect(save_record.get_by_test_id("spell-save-open-damage")).to_have_count(0)
        expect(save_record.get_by_text("目标效果与备注", exact=True)).to_be_visible()
        expect(resources.get_by_test_id("regular-remaining-1")).to_have_text("2 / 4")
        assert json.loads(api(route)["spell_slots_used_json"])[0] == 2
        page.set_viewport_size({"width": 320, "height": 850})
        burning_cast.scroll_into_view_if_needed()
        expect(save_record).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert cast_dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        page.wait_for_function('''() => {
            const rect = document.querySelector('[data-testid="spell-cast-dialog"] > div:first-child button').getBoundingClientRect();
            return rect.x >= 0 && rect.y >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
        }''', timeout=7000)
        close_cast.click()
        expect(slot_spend).to_be_visible()
        assert abs(slot_spend.bounding_box()["y"] - slot_return.bounding_box()["y"]) < 1
        page.set_viewport_size({"width": 1366, "height": 850})

        if timeline.get_by_test_id("toggle-combat-history").get_attribute("aria-expanded") == "false":
            timeline.get_by_test_id("toggle-combat-history").click()
        page.get_by_role("button", name="写备注", exact=True).click()
        log = page.get_by_role("dialog", name="战斗备注")
        log.get_by_role("textbox", name="战斗备注").fill("v3 timeline persistence")
        log.get_by_role("button", name="保存备注").click()
        expect(page.get_by_test_id("combat-history")).to_contain_text("v3 timeline persistence")
        page.reload()
        expect(timeline).not_to_contain_text("v3 timeline persistence")
        timeline.get_by_test_id("toggle-combat-history").click()
        expect(timeline).to_contain_text("v3 timeline persistence")

        page.get_by_test_id("character-tab-equipment").click()
        expect(page.locator("#character-panel-combat")).to_be_hidden()
        page.get_by_test_id("open-add-inventory").click()
        expect(page.get_by_test_id("inventory-weight")).to_be_hidden()
        page.get_by_test_id("inventory-name").fill("V3 pouch")
        page.get_by_test_id("add-inventory").click()
        expect(page.get_by_text("V3 pouch · 物品已保存")).to_be_visible()
        pouch = page.locator('[data-testid^="inventory-row-"]').filter(has_text="V3 pouch")
        pouch.get_by_role("button", name="移除", exact=True).click()
        expect(pouch).to_be_hidden()
        page.get_by_test_id("inventory-remove-toast").get_by_role("button", name="撤销", exact=True).click()
        expect(pouch).to_be_visible()

        page.get_by_test_id("character-tab-features").click()
        feature_search = page.get_by_role("searchbox", name="搜索特性")
        feature_search.fill("Font of Magic")
        expect(page.locator("#character-panel-features details:not([hidden])").first).to_be_visible()
        page.set_viewport_size({"width": 390, "height": 844})
        page.keyboard.press("/")
        expect(lookup).to_be_hidden()  # The focused search box retains its shortcut keys.
        page.get_by_role("button", name="魅力 豁免选项").click()
        floating = page.get_by_test_id("v3-save-popover")
        expect(floating).to_be_visible()
        bounds = floating.bounding_box()
        assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= 390
        page.get_by_test_id("open-rule-lookup").click()
        expect(floating).to_be_hidden()
        expect(lookup).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.keyboard.press("Escape")
        page.get_by_role("button", name="Switch to English").click()
        page.get_by_test_id("open-rule-lookup").click()
        english_lookup = page.get_by_role("dialog", name="Rules lookup")
        expect(english_lookup).to_be_visible()
        english_lookup.get_by_role("tab", name="Equipment", exact=True).click()
        english_lookup.get_by_test_id("rule-lookup-search").fill("Tack harness")
        vehicles = english_lookup.get_by_test_id("rule-directory-equipment:mounts-and-vehicles")
        expect(vehicles.get_by_text("Tack, Harness, and Drawn Vehicles", exact=True)).to_be_visible()
        assert english_lookup.get_by_test_id("rule-lookup-results").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        page.keyboard.press("Escape")
        check_header_widths(page)
        assert not errors, errors
        browser.close()
    print("PASS v3 deep links, scoped search, global lookup, real casting, save rolls, persistent notes, inventory entry and mobile layout")
finally:
    api(route, "DELETE")
