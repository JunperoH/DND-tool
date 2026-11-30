"""Focused browser contract for CharacterView runtime controls and i18n."""

from __future__ import annotations

import json
import os
import tempfile
import urllib.request
import base64
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from combat_navigation import show_turns
from tracked_fixture import action_dice, tracked_creation_body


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
    "armorClass": 18,
    "initiative": 1,
    "savingThrowProficiencies": ["str", "con"],
    "skillProficiencies": ["athletics"],
    "skillExpertise": [],
    "skillBonuses": {"athletics": 6},
    "armorProficiencies": ["heavy", "shield"],
    "weaponProficiencies": ["martial-weapons"],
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
    "totalWeight": 64,
    "carryingCapacity": 240,
    "warnings": [],
}

character = api("/characters", "POST", tracked_creation_body("/characters", "POST", {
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
    "_inventory": [
        {"equipment_id": "chain-mail", "quantity": 1, "is_equipped": 1},
        {"equipment_id": "shield", "quantity": 1, "is_equipped": 1},
        {"equipment_id": "longsword", "quantity": 1, "is_equipped": 1},
    ],
}))
character_id = character["id"]

try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=browser_executable(),
        )
        page = browser.new_page()
        page.goto(f"{UI_BASE}/characters/{character_id}", wait_until="networkidle")

        expect(page.get_by_test_id("stat-armorClass")).to_have_text("18")
        page.get_by_test_id('open-action-weapon:longsword').click()
        expect(page.get_by_test_id("weapon-attack-longsword")).to_have_text("+6")
        expect(page.get_by_test_id("weapon-damage-longsword")).to_have_text("1d8 +3")
        show_turns(page)
        attacks = page.get_by_test_id('attack-actions')
        attacks.get_by_label('确认本次动作可用', exact=True).check()
        attacks.get_by_test_id('start-attack-action').click()
        flow = attacks.get_by_test_id('attack-sequence-action')
        flow.get_by_label('本击武器或预设', exact=True).select_option('weapon:longsword')
        with action_dice(page, [12]), page.expect_response(lambda response: '/actions' in response.url and response.ok):
            flow.get_by_test_id('quick-attack').click()
        expect(flow.get_by_test_id('quick-result')).to_contain_text('18')
        flow.get_by_label('本击命中情况', exact=True).select_option('hit')
        with page.expect_response(lambda response: '/actions' in response.url and response.request.method == 'POST') as saved_damage:
            flow.get_by_test_id('quick-damage').click()
        history = json.loads(api(f'/characters/{character_id}')['combat_state_json'])['history']
        assert saved_damage.value.ok, saved_damage.value.text()
        damage_die = history[0]['rows'][0]['dice'][0]
        assert 1 <= damage_die <= 8
        assert history[0]['total'] == damage_die + 3 and history[1]['total'] == 18
        assert history[0]['weaponDamageOf'] == history[1]['id'] and history[1]['rows'][0]['dice'] == [12]
        page.get_by_test_id("character-tab-equipment").click()
        page.get_by_test_id("toggle-equipment-shield").click()
        expect(page.get_by_test_id("stat-armorClass")).to_have_text("16")
        page.get_by_test_id("toggle-equipment-shield").click()
        expect(page.get_by_test_id("stat-armorClass")).to_have_text("18")

        page.get_by_test_id("character-tab-combat").click()
        expect(page.get_by_test_id('combat-board')).to_be_visible()
        inspector = page.get_by_test_id('combat-inspector')
        if inspector.is_visible():
            inspector.get_by_role('button', name='关闭查阅栏', exact=True).click()
        expect(page.locator('#combat-health')).to_have_count(0)
        death_saves = page.get_by_test_id('death-saves')
        expect(death_saves).to_be_hidden()
        expect(inspector).to_be_hidden()
        expect(page.get_by_test_id("hp-current")).to_have_text("12")
        temp_hp = page.get_by_test_id('hp-temp')
        temp_amount = page.get_by_test_id('temp-hp-amount')
        gain_temp_hp = page.get_by_test_id('gain-temp-hp')
        clear_temp_hp = page.get_by_test_id('clear-temp-hp')
        expect(temp_hp).to_have_text("5")
        page.get_by_test_id("hp-amount").fill("")
        expect(page.get_by_test_id("take-damage")).to_be_disabled()
        expect(page.get_by_test_id("heal")).to_be_disabled()
        expect(gain_temp_hp).to_be_disabled()
        page.get_by_test_id("hp-amount").fill("8")
        page.get_by_test_id("take-damage").click()
        expect(page.get_by_test_id("hp-current")).to_have_text("9")
        expect(temp_hp).to_have_text("0")
        expect(clear_temp_hp).to_be_disabled()
        page.get_by_test_id("hp-amount").fill("2")
        page.get_by_test_id("heal").click()
        expect(page.get_by_test_id("hp-current")).to_have_text("11")
        temp_amount.fill("4")
        expect(page.get_by_test_id("hp-amount")).to_have_value("2")
        gain_temp_hp.click()
        expect(temp_hp).to_have_text("4")
        temp_amount.fill("2")
        with page.expect_response(lambda response: "/actions" in response.url and response.request.method == "POST" and response.ok):
            gain_temp_hp.click()
        expect(temp_hp).to_have_text("4")
        clear_temp_hp.click()
        expect(temp_hp).to_have_text("0")
        expect(page.get_by_test_id("hp-current")).to_have_text("11")
        expect(death_saves).to_be_hidden()
        expect(inspector).to_be_hidden()

        manage = page.get_by_test_id('toggle-combat-resources')
        manage.click()
        page.get_by_test_id("spend-regular-1").click()
        expect(page.get_by_test_id("regular-remaining-1")).to_have_text("1 / 2")
        page.get_by_test_id("spend-pact").click()
        expect(page.get_by_test_id("pact-remaining")).to_have_text("1 / 2")
        manage.click()
        page.get_by_test_id("rest-controls").locator("summary").first.click()
        page.get_by_test_id("short-rest").click()
        expect(page.get_by_test_id("rest-preview")).to_be_visible()
        expect(page.get_by_test_id("pact-remaining")).to_have_text("1 / 2")
        page.get_by_test_id("confirm-rest").click()
        expect(page.get_by_test_id("pact-remaining")).to_have_text("2 / 2")
        manage.click()
        page.get_by_test_id("return-regular-1").click()
        expect(page.get_by_test_id("regular-remaining-1")).to_have_text("2 / 2")

        page.get_by_test_id("hp-amount").fill("11")
        page.get_by_test_id("take-damage").click()
        expect(page.get_by_test_id("life-status")).to_have_text("濒死")
        expect(death_saves).to_be_visible()
        page.get_by_test_id("stabilize").click()
        expect(page.get_by_test_id("life-status")).to_have_text("稳定（昏迷）")
        page.reload(wait_until="networkidle")
        expect(page.get_by_test_id("life-status")).to_have_text("稳定（昏迷）")
        expect(death_saves).to_be_visible()
        expect(page.get_by_role("button", name="成功一次", exact=True)).to_be_disabled()
        expect(page.get_by_test_id("long-rest")).to_be_disabled()
        page.get_by_test_id("hp-amount").fill("20")
        page.get_by_test_id("take-damage").click()
        expect(page.get_by_test_id("life-status")).to_have_text("死亡")
        expect(page.get_by_test_id("heal")).to_be_disabled()
        death_saves.get_by_role("spinbutton", name="复活时的生命值").fill("1")
        page.get_by_test_id("revive").click()
        page.get_by_role("dialog").get_by_role("button", name="DM：按输入 HP 复活", exact=True).click()
        expect(page.get_by_test_id("hp-current")).to_have_text("1")
        expect(page.get_by_test_id("life-status")).to_have_text("有生命值")
        expect(death_saves).to_be_hidden()

        page.get_by_test_id("character-tab-equipment").click()
        page.get_by_test_id("currency-correction").locator(":scope > summary").click()
        page.get_by_test_id("currency-gold").fill("12")
        page.get_by_test_id("currency-silver").fill("3")
        page.get_by_test_id("currency-copper").fill("4")
        page.get_by_test_id("save-currency").click()
        expect(page.get_by_test_id("currency-summary")).to_contain_text("12 gp")

        page.get_by_test_id("open-add-inventory").click()
        page.get_by_test_id("inventory-add-advanced").click()
        page.get_by_test_id("inventory-name").fill("Lucky stone")
        page.get_by_test_id("inventory-quantity").fill("2")
        page.get_by_test_id("inventory-weight").fill("1.5")
        page.get_by_test_id("inventory-notes").fill("Session treasure")
        page.route("**/api/characters/*/actions", lambda route: route.abort())
        page.get_by_test_id("add-inventory").click()
        expect(page.get_by_test_id("inventory-name")).to_have_value("Lucky stone")
        expect(page.get_by_test_id("inventory-weight")).to_have_value("1.5")
        page.unroute("**/api/characters/*/actions")
        page.get_by_test_id("add-inventory").click()
        expect(page.locator('#character-panel-equipment').get_by_text("Lucky stone", exact=True)).to_be_visible()
        expect(page.get_by_test_id("inventory-weight-summary")).to_contain_text("67 / 240 lb")
        stone = next(item for item in api(f"/characters/{character_id}")["inventory"] if item.get('custom_name') == 'Lucky stone')
        row = page.get_by_test_id(f"inventory-row-{stone['id']}")
        row.get_by_role('button', name='修改', exact=True).click()
        row.get_by_label('单件重量 lb（留空使用规则重量）').fill('0')
        row.get_by_role('button', name='保存修改', exact=True).click()
        expect(page.get_by_test_id("inventory-weight-summary")).to_contain_text("64 / 240 lb")
        page.get_by_text('调整收支', exact=True).click()
        page.get_by_label('收支', exact=False).select_option('expense')
        page.get_by_test_id('delta-gold').fill('1')
        page.get_by_test_id('adjust-currency').click()
        expect(page.get_by_test_id('currency-summary')).to_contain_text('11 gp')
        page.get_by_test_id('delta-gold').fill('99')
        expect(page.get_by_test_id('adjust-currency')).to_be_disabled()
        expect(page.get_by_text('余额不足，无法支付。', exact=True)).to_be_visible()
        page.get_by_test_id('open-add-inventory').click()
        page.get_by_test_id('inventory-add-advanced').click()
        page.get_by_label('录入方式', exact=True).select_option('rules')
        page.get_by_label('选择规则装备', exact=True).select_option('longsword')
        expect(page.get_by_test_id('add-inventory')).to_be_enabled()
        page.get_by_test_id('inventory-search').fill('rope')
        expect(page.get_by_test_id('add-inventory')).to_be_enabled()
        page.get_by_label('选择规则装备', exact=True).select_option('')
        expect(page.get_by_test_id('add-inventory')).to_be_disabled()

        page.get_by_test_id("character-tab-abilities").click()
        page.get_by_test_id("character-overrides").locator(":scope > summary").click()
        page.get_by_test_id("override-armorClass").fill("19")
        page.get_by_test_id("save-override-armorClass").click()
        expect(page.get_by_test_id("stat-armorClass")).to_have_text("19")
        page.get_by_test_id("reset-override-armorClass").click()
        expect(page.get_by_test_id("stat-armorClass")).to_have_text("18")

        portrait_path = Path(tempfile.gettempdir()) / "dnd-sheet-portrait.png"
        portrait_path.write_bytes(base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        ))
        page.get_by_test_id('character-tab-abilities').click()
        page.get_by_test_id("portrait-input").set_input_files(str(portrait_path))
        expect(page.get_by_test_id("character-portrait")).to_be_visible()

        page.get_by_role("button", name="Switch to English", exact=True).click()
        page.get_by_test_id("character-tab-combat").click()
        expect(page.get_by_test_id('combat-board')).to_be_visible()
        try:
            expect(page.get_by_role("button", name="Take Damage", exact=True)).to_be_visible()
        except AssertionError:
            page.screenshot(path=str(Path(os.environ['TEMP']) / 'runtime-language-failure.png'), full_page=True)
            print(page.locator('body').inner_text())
            raise
        expect(page.get_by_test_id("life-status")).to_have_text("Alive")
        page.get_by_test_id("character-tab-equipment").click()
        expect(page.get_by_role("heading", name="Inventory (4)", exact=True)).to_be_visible()
        mixed = api('/characters', 'POST', {
            'name': 'Mixed Rest Browser', 'level': 5, 'max_hp': 30, 'current_hp': 10, 'hit_dice_used': 2,
            'ability_scores_json': json.dumps({'str': 10, 'dex': 10, 'con': 8, 'int': 10, 'wis': 10, 'cha': 10}),
            '_classes': [{'class_id': 'fighter', 'level': 3}, {'class_id': 'wizard', 'level': 2}],
            '_features': [{'feature_id': 'second-wind', 'name': 'Second Wind', 'source_type': 'class'}],
        })
        try:
            page.goto(f"{UI_BASE}/characters/{mixed['id']}", wait_until='networkidle')
            assignment = page.get_by_test_id('hit-dice-allocation')
            if not assignment.is_visible():
                page.get_by_test_id("rest-controls").locator("summary").first.click()
            assignment.get_by_role('spinbutton').nth(0).fill('1')
            assignment.get_by_role('spinbutton').nth(1).fill('1')
            assignment.get_by_role('button', name='Save allocation').click()
            expect(assignment).not_to_be_visible()
            wizard_dice = page.get_by_test_id('hit-dice-wizard').get_by_role('button')
            if not wizard_dice.is_visible():
                page.get_by_test_id('rest-controls').locator('summary').first.click()
            with page.expect_response(lambda reply: '/actions' in reply.url and reply.request.method == 'POST') as spent_die:
                wizard_dice.click()
            assert spent_die.value.ok, spent_die.value.text()
            spend = spent_die.value.request.post_data_json
            assert spend['classId'] == 'wizard' and 1 <= spend['roll'] <= 6
            after_hit_die = 10 + spend['roll'] - 1
            expect(page.get_by_test_id('hp-current')).to_have_text(str(after_hit_die))
            expect(page.get_by_test_id('hit-dice-wizard')).to_contain_text('0/2')
            resource = page.get_by_test_id('resource-rule:fighter:second-wind')
            page.get_by_test_id('toggle-combat-resources').click()
            resource.get_by_test_id('spend-rule:fighter:second-wind').click()
            expect(resource).to_contain_text('0 / 1')
            page.get_by_test_id('toggle-combat-resources').click()
            page.get_by_test_id('long-rest-options').click()
            page.get_by_test_id('recover-hit-dice-fighter').fill('0')
            page.get_by_test_id('recover-hit-dice-wizard').fill('2')
            page.get_by_test_id('confirm-rest').click()
            expect(page.get_by_test_id('hp-current')).to_have_text('30')
            expect(resource).to_contain_text('1 / 1')
            receipt = page.get_by_test_id('rest-success')
            expect(receipt).to_contain_text(f'{after_hit_die}/30 → 30/30')
            expect(receipt).to_contain_text('0/1 → 1/1')
            page.reload(wait_until='networkidle')
            page.get_by_test_id('rest-controls').locator('summary').first.click()
            expect(page.get_by_test_id('hit-dice-fighter')).to_contain_text('2/3')
            expect(page.get_by_test_id('hit-dice-wizard')).to_contain_text('2/2')
            page.set_viewport_size({'width': 390, 'height': 844})
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            print('PASS mixed Hit Dice allocation, resource use, rest preview and persistence in English')
        finally:
            api(f"/characters/{mixed['id']}", 'DELETE')
        # Exercise the actual edit wizard, including its equipment step. Use a
        # legacy document to catch both racial rebasing and live property loss.
        from ui_creation_matrix import CASES, run_case, go_next, current_content
        edit_page = browser.new_page()
        edit_page.on('dialog', lambda dialog: dialog.accept())
        edit_ids: list[int] = []
        try:
            run_case(edit_page, next(case for case in CASES if case.class_id == "fighter"), edit_ids)
            edit_id = edit_ids[0]
            before = api(f"/characters/{edit_id}")
            scores_before = json.loads(before["ability_scores_json"])
            api(f"/characters/{edit_id}", "PUT", {"input_json": None, "hit_dice_used": 15,
                "hit_dice_pools_json": json.dumps({"fighter": {"die": 10, "total": before["level"], "used": 0}}),
                "spell_slots_used_json": "[4,3]", "pact_slots_used": 4})
            api(f"/characters/{edit_id}/actions", "POST", {"type": "setCurrency", "gold": 137, "silver": 3, "copper": 4})
            api(f"/characters/{edit_id}/actions", "POST", {"type": "addInventory", "customName": "Session loot", "quantity": 2, "customWeight": 1.5, "notes": "Keep this"})
            api(f"/characters/{edit_id}/actions", "POST", {"type": "takeDamage", "amount": before["current_hp"]})
            api(f"/characters/{edit_id}/actions", "POST", {"type": "stabilize"})
            edit_page.goto(f"{UI_BASE}/characters/{edit_id}/edit", wait_until="networkidle")
            for step in ["种族", "职业", "背景", "属性", "技能", "特性", "专长", "法术", "装备"]:
                go_next(edit_page, step)
            expect(edit_page.get_by_test_id("edit-inventory-preserved")).to_contain_text("137 gp")
            expect(edit_page.get_by_test_id("edit-inventory-preserved")).to_contain_text("Session loot")
            go_next(edit_page, "确认")
            # Changes in another tab while the wizard is open must also survive.
            api(f"/characters/{edit_id}/actions", "POST", {"type": "setCurrency", "gold": 200, "silver": 3, "copper": 4})
            content = current_content(edit_page)
            content.get_by_role("button", name="保存角色", exact=True).click()
            edit_page.wait_for_url(f"{UI_BASE}/characters/{edit_id}", timeout=30_000)
            saved = api(f"/characters/{edit_id}")
            assert saved["gold"] == 200, saved["gold"]
            assert saved["life_status"] == "stable", saved["life_status"]
            assert saved["hit_dice_used"] == 15, saved["hit_dice_used"]
            saved_slots = json.loads(saved["spell_slots_used_json"])
            assert saved_slots[:2] == [4, 3] and not any(saved_slots[2:]), saved_slots
            assert saved["pact_slots_used"] == 4, saved["pact_slots_used"]
            assert json.loads(saved["ability_scores_json"]) == scores_before
            loot = next(item for item in saved["inventory"] if item.get("custom_name") == "Session loot")
            assert loot["quantity"] == 2 and loot["notes"] == "Keep this"
            assert loot['custom_weight'] == 1.5
            print("PASS legacy edit preserves attributes, loot, concurrent currency, stable state and historical Hit Dice/ordinary/Pact spending")
        finally:
            for edit_id in edit_ids:
                api(f"/characters/{edit_id}", "DELETE")
            edit_page.close()
        browser.close()
    print("Runtime UI results: 3 passed, 0 failed")
finally:
    api(f"/characters/{character_id}", "DELETE")
